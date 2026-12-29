"""The running application: security, compression, website and main endpoints."""

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.config import Settings, settings
from tests.conftest import make_ohlcv


@pytest.fixture(scope="module")
def client():
    import main
    from app.core.rate_limit import limiter
    from init_db import init

    init()   # no lifespan: background jobs and workers stay off
    limiter.reset()
    yield TestClient(main.app)
    limiter.reset()


@pytest.fixture(autouse=True)
def history(monkeypatch):
    from app.core.rate_limit import limiter
    from app.services import market_service

    df = make_ohlcv(700)
    df["timestamp"] = pd.date_range(end=pd.Timestamp.now(tz="UTC").normalize(), periods=700, freq="D")

    async def fake(asset, period="1y", interval="1d"):
        return df.copy()

    monkeypatch.setattr(market_service, "get_historical_data", fake)
    limiter.reset()


@pytest.fixture
def auth(client):
    account = {"email": "api@example.com", "username": "apitester", "password": "Str0ng-Passw0rd!"}
    client.post("/api/auth/register", json=account)
    response = client.post("/api/auth/login", data={"username": account["email"], "password": account["password"]})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_production_refuses_published_secrets():
    with pytest.raises(Exception):
        Settings(ENVIRONMENT="production", DEBUG=False, SECRET_KEY="replace-with-a-random-secret", _env_file=None)
    with pytest.raises(Exception):
        Settings(ENVIRONMENT="production", DEBUG=False, SECRET_KEY="short", _env_file=None)


def test_history_is_complete_and_compressed(client, auth):
    response = client.get("/api/market/history/AAPL?period=2y", headers=auth)
    assert response.status_code == 200, response.text
    assert response.headers["content-encoding"] == "gzip"
    body = response.json()
    assert body["count"] == len(body["data"]) > 400
    assert set(body["data"][0]) == {"timestamp", "open", "high", "low", "close", "volume", "change_pct"}


@pytest.mark.parametrize("path", [
    "/api/market/indicators/AAPL",
    "/api/analytics/AAPL/mc?n_simulations=200&horizon_days=7",
    "/api/analytics/AAPL/compare",
    "/api/analytics/AAPL/backtest?period=1y",
    "/api/predictions/performance/AAPL",
    "/api/predictions/AAPL/history",
])
def test_endpoint_works(client, auth, path):
    response = client.get(path, headers=auth)
    assert response.status_code == 200, f"{path}: {response.text[:400]}"


def test_backtest_uses_real_dates(client, auth):
    curve = client.get("/api/analytics/AAPL/backtest?period=1y", headers=auth).json()["equity_curve"]
    assert curve[-1]["date"] > "2020"


def test_benchmark_stays_complete_after_a_restart(client, auth):
    from app.services import runtime_snapshot_service

    for _ in range(2):
        body = client.get("/api/analytics/PLTR/accuracy?period=1y", headers=auth).json()
        assert body["baseline"]["total_predictions"] > 0
        assert body["methods"]["lightgbm"]["comparison"]
        runtime_snapshot_service._evaluation_snapshots.clear()   # what a restart does


def test_saved_forecast_keeps_its_range_and_risk_levels(client):
    from app.database import SessionLocal
    from app.routers.predictions import _cached_response_from_rows
    from app.services import model_output_service as output
    from app.services.prediction_record_service import latest_prediction_run, persist_model_response
    from app.services.risk_service import compute_risk_levels

    risk = output.build_risk_summary(compute_risk_levels("PLTR", 100.0, "BUY", 2.0))
    item = output.build_prediction_item(
        asset="PLTR", model_key="lightgbm", prediction_type="actual", predicted_close=103.0, current_price=100.0,
        horizon="1d", signal="BUY", signal_strength=0.6, confidence=60.0, mc_lower=97.0, mc_upper=109.0,
    )
    fresh = output.build_model_response(
        asset="PLTR", model_key="lightgbm", status="ok", current_price=100.0, prediction=item, predictions=[item],
        model_version="v", prediction_type="actual", risk=risk,
    )
    with SessionLocal() as db:
        persist_model_response(db, fresh, trigger_source="manual")
        rows = latest_prediction_run(db, "PLTR", model_key="lightgbm", prediction_type="actual", max_age_minutes=5)
        saved = _cached_response_from_rows(rows)
    assert saved["uncertainty"] == {"lower": 97.0, "median": 103.0, "upper": 109.0}
    for tier in ("conservative", "standard", "aggressive"):
        assert saved["risk"][tier] == risk[tier], tier


def test_workspace_lists_models_that_need_training(client, auth, monkeypatch, model_dir):
    from app.services import inference_worker_service

    async def nothing_trained(**kwargs):
        return {"runs": []}

    monkeypatch.setattr(inference_worker_service, "request_prediction_refresh", nothing_trained)
    models = client.get("/api/predictions/SPY/workspace", headers=auth).json()["models"]
    assert {model["model_key"]: model["status"] for model in models} == {
        "nhits": "untrained", "tft": "untrained", "lightgbm": "untrained",
    }
    assert "has not been trained" in models[0]["message"]


def test_model_status_needs_admin(client, auth):
    assert client.get("/api/admin/model-status", headers=auth).status_code == 403


def test_unknown_api_path_is_json_404(client):
    response = client.get("/api/nope")
    assert response.status_code == 404
    assert response.json()


def test_default_rate_limit_applies(client):
    limit = int(settings.RATE_LIMIT_DEFAULT.split("/")[0])
    codes = [client.get("/api/auth/me").status_code for _ in range(limit + 5)]
    assert codes[0] == 401
    assert codes[-1] == 429
    assert client.get("/health").status_code == 200   # health checks are never limited


def test_deleting_a_session_removes_only_its_own_records(client, auth):
    from app.database import SessionLocal
    from app.models.agent import AgentDecisionLog, AgentPortfolioSnapshot, AgentTrade

    def create(name):
        response = client.post("/api/agent/sessions", json={"name": name, "assets": "BTC"}, headers=auth)
        assert response.status_code in (200, 201), response.text
        return response.json()["id"]

    removed, kept = create("Removed"), create("Kept")
    models = (AgentDecisionLog, AgentPortfolioSnapshot, AgentTrade)
    with SessionLocal() as db:
        for session_id in (removed, kept):
            trade = AgentTrade(session_id=session_id, asset="BTC", side="long", entry_price=100.0, quantity=1.0)
            db.add(trade)
            db.flush()
            db.add(AgentDecisionLog(session_id=session_id, trade_id=trade.id, asset="BTC", action="open"))
            db.add(AgentPortfolioSnapshot(session_id=session_id, total_value=100.0, cash=100.0))
        db.commit()

    assert client.delete(f"/api/agent/sessions/{removed}", headers=auth).status_code == 204
    assert client.get(f"/api/agent/sessions/{removed}", headers=auth).status_code == 404
    with SessionLocal() as db:
        for model in models:
            assert db.query(model).filter(model.session_id == removed).count() == 0
            assert db.query(model).filter(model.session_id == kept).count() == 1
