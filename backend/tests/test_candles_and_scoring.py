"""Scoring past forecasts against the right, finished session."""

import asyncio
from datetime import datetime, timedelta

import pandas as pd
import pytest

from app.database import SessionLocal, create_all_tables
from app.models.agent import AgentDecisionLog
from app.models.prediction import Prediction
from app.services import maintenance_service as upkeep
from app.services.candles import closed_candles, resolve_target_close

# Thu 4, Fri 5, Mon 8, Tue 9 and Wed 10 June 2026, stamped like Yahoo's US sessions.
SESSIONS = pd.DataFrame({
    "timestamp": pd.to_datetime(["2026-06-04", "2026-06-05", "2026-06-08", "2026-06-09", "2026-06-10"], utc=True)
    + pd.Timedelta(hours=4),
    "close": [100.0, 101.0, 105.0, 103.0, 999.0],
})
NOW = datetime(2026, 6, 10, 15, 0)   # Wednesday's session is still trading


def test_unfinished_session_is_dropped():
    assert list(closed_candles(SESSIONS, NOW)["close"]) == [100.0, 101.0, 105.0, 103.0]


def test_friday_forecast_is_scored_on_monday():
    target = resolve_target_close(SESSIONS, datetime(2026, 6, 5), "1d", NOW)
    assert target == (datetime(2026, 6, 8), 105.0)


def test_open_session_is_never_a_target():
    assert resolve_target_close(SESSIONS, datetime(2026, 6, 9), "1d", NOW) is None


def test_history_must_reach_back_to_the_forecast():
    assert resolve_target_close(SESSIONS, datetime(2026, 5, 1), "1d", NOW) is None


@pytest.fixture
def db():
    create_all_tables()
    with SessionLocal() as session:
        session.query(AgentDecisionLog).delete()
        session.query(Prediction).delete()
        session.commit()
        yield session


def _forecast(created_at, **values):
    return Prediction(**{
        "asset": "AAPL", "model_key": "lightgbm", "prediction_type": "actual", "prediction_horizon": "1d",
        "predicted_close": 104.0, "current_price": 101.0, "trigger_source": "scheduled_refresh",
        "created_at": created_at, "input_window_end": datetime(2026, 6, 5, 4), **values,
    })


def test_every_due_forecast_is_scored(db, monkeypatch):
    async def history(asset, period="3mo", interval="1d"):
        return SESSIONS.copy()

    monkeypatch.setattr("app.services.market_service.get_historical_data", history)
    friday = datetime(2026, 6, 5, 21)
    db.add_all([_forecast(friday + timedelta(minutes=i)) for i in range(120)])   # more than the old cap of 50
    db.add(_forecast(friday, prediction_horizon="7d"))                            # not due yet
    db.commit()

    assert asyncio.run(upkeep.verify_predictions(now=NOW)) == 120
    db.expire_all()
    row = db.query(Prediction).filter_by(prediction_horizon="1d").first()
    assert (row.actual_close, row.abs_error, row.was_correct_direction) == (105.0, 1.0, True)
    assert db.query(Prediction).filter_by(prediction_horizon="7d").one().actual_close is None


def test_prune_keeps_last_of_day_manual_and_used(db):
    day = datetime(2026, 6, 8, 9)
    rows = [_forecast(day + timedelta(hours=i)) for i in range(5)]
    manual = _forecast(day, trigger_source="manual")
    today = [_forecast(NOW - timedelta(hours=i)) for i in (1, 2)]
    db.add_all([*rows, manual, *today])
    db.commit()
    from app.models.agent import AgentSession
    from app.models.user import User

    user = User(email="p@example.com", username="prune", hashed_password="x")
    db.add(user)
    db.flush()
    session = AgentSession(user_id=user.id, name="t", assets="AAPL")
    db.add(session)
    db.flush()
    db.add(AgentDecisionLog(session_id=session.id, asset="AAPL", action="hold", prediction_id=rows[1].id))
    db.commit()
    expected = {rows[1].id, rows[4].id, manual.id, *(r.id for r in today)}

    assert upkeep.prune_duplicate_predictions(now=NOW) == 3
    assert {row_id for (row_id,) in db.query(Prediction.id)} == expected
    db.query(AgentDecisionLog).delete()
    db.delete(session)
    db.delete(user)
    db.commit()
