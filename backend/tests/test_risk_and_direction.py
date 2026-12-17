"""Risk tools from the expected move, and the tests that direction models must pass."""

from datetime import datetime, timedelta

import numpy as np
import pytest

from app.services import direction_service as direction
from app.services import volatility_service as vol
from app.services.risk_service import position_plan
from tests.conftest import make_ohlcv
from tests.test_api import auth, client, history  # noqa: F401  (shared fixtures)


# ── Step 1: risk tools ────────────────────────────────────────

def test_stops_widen_with_safety_and_with_wilder_markets():
    calm, wild = vol.forecast("AAPL", make_ohlcv(900, vol=0.01, seed=1)), vol.forecast("AAPL", make_ohlcv(900, vol=0.04, seed=2))
    for result in (calm, wild):
        for row in result["horizons"]:
            stops = row["stops"]
            assert [stop["name"] for stop in stops] == ["tight", "normal", "wide"]
            assert [stop["close_beyond_pct"] for stop in stops] == [25.0, 5.0, 1.0]
            distances = [stop["distance_pct"] for stop in stops]
            assert distances == sorted(distances)
            price = result["current_price"]
            assert all(stop["long_stop"] < price < stop["short_stop"] for stop in stops)
    assert wild["horizons"][0]["stops"][1]["distance_pct"] > 2.5 * calm["horizons"][0]["stops"][1]["distance_pct"]


def test_normal_stop_matches_the_90_range():
    result = vol.forecast("BTC", make_ohlcv(600))
    row = result["horizons"][0]
    assert row["stops"][1]["long_stop"] == pytest.approx(row["range_90"]["lower"])
    assert row["stops"][1]["short_stop"] == pytest.approx(row["range_90"]["upper"])


def test_position_size_loses_the_chosen_share_at_the_stop():
    plan = position_plan(price=100, stop_price=95, account=10_000, risk_pct=1)
    assert plan["units"] == pytest.approx(20)                 # 100 at risk / 5 a unit
    assert plan["position_value"] == pytest.approx(2_000)
    assert not plan["needs_borrowing"]
    wider = position_plan(price=100, stop_price=90, account=10_000, risk_pct=1)
    assert wider["units"] == pytest.approx(plan["units"] / 2)
    short = position_plan(price=100, stop_price=104, account=1_000, risk_pct=10, side="short")
    assert short["needs_borrowing"] and short["units"] == pytest.approx(25)
    with pytest.raises(ValueError):
        position_plan(price=100, stop_price=101, account=1_000, risk_pct=1, side="long")


def test_warnings_only_when_moves_are_unusual():
    assert vol.movement_warnings(50, 1.0, 1.0) == []
    kinds = {w["kind"] for w in vol.movement_warnings(95, 2.1, 30)}
    assert kinds == {"above_usual", "top_of_year", "big_move_odds"}


def test_earnings_warning_only_for_stocks_within_a_week(monkeypatch):
    today = datetime(2027, 1, 25)
    monkeypatch.setattr(vol, "_next_earnings", lambda asset: "2027-01-28")
    assert vol.earnings_warning("AAPL", today)["kind"] == "earnings"
    assert vol.earnings_warning("BTC", today) is None
    assert vol.earnings_warning("AAPL", today - timedelta(days=10)) is None


def test_plan_api(client, auth):  # noqa: F811
    body = client.get("/api/volatility/AAPL/plan?account=10000&risk_pct=1&horizon=3d&stop=wide&side=short", headers=auth)
    assert body.status_code == 200, body.text
    plan = body.json()
    assert plan["stop"]["name"] == "wide" and plan["side"] == "short"
    assert plan["stop_price"] > plan["price"] and plan["risk_amount"] == 100
    assert client.get("/api/volatility/AAPL/plan?account=-5", headers=auth).status_code == 422
    assert client.get("/api/volatility/AAPL/plan?account=100&stop=huge", headers=auth).status_code == 422


# ── Step 2: the test a direction model must pass ──────────────

def _calls(n, right_share, up_share=0.5, seed=0):
    rng = np.random.default_rng(seed)
    outcomes = np.where(rng.random(n) < up_share, 1, -1)
    calls = np.where(rng.random(n) < right_share, outcomes, -outcomes)
    return calls, outcomes


def test_skilled_model_passes_and_coin_flip_does_not():
    assert direction.score_calls(*_calls(500, 0.60), "next_day")["passed"]
    flip = direction.score_calls(*_calls(500, 0.50), "next_day")
    assert not flip["passed"] and flip["status"] == "no_edge"


def test_baseline_is_the_better_constant_guess():
    # In a market that rose 70% of days, saying "up" every day is not skill.
    outcomes = np.where(np.random.default_rng(1).random(500) < 0.7, 1, -1)
    result = direction.score_calls(np.ones(500), outcomes, "next_day")
    assert result["baseline"] == "always up" and result["edge_pts"] == 0 and not result["passed"]


def test_model_that_stopped_working_fails():
    early_calls, early_outcomes = _calls(250, 0.75, seed=2)
    late_calls, late_outcomes = _calls(250, 0.45, seed=3)
    result = direction.score_calls(np.r_[early_calls, late_calls], np.r_[early_outcomes, late_outcomes], "next_day")
    assert result["accuracy_pct"] > 55 and not result["passed"]


def test_too_few_tests_is_not_a_pass():
    result = direction.score_calls(*_calls(20, 0.9), "trend")
    assert result["status"] == "not_enough_data" and not result["passed"]


def test_next_day_check_runs_on_unseen_data():
    result = direction.check_next_day(make_ohlcv(900, seed=4))
    assert result["tests"] >= 480 and not result["passed"]   # a random walk has no edge


# ── Step 3: trend model ───────────────────────────────────────

def test_trend_follows_the_recent_year():
    rising = make_ohlcv(700, drift=0.004, vol=0.01, seed=5)
    falling = make_ohlcv(700, drift=-0.004, vol=0.01, seed=5)
    assert direction.trend_now(rising, crypto=False)["direction"] == "up"
    assert direction.trend_now(falling, crypto=False)["direction"] == "down"
    assert direction.trend_now(rising.tail(200), crypto=False) is None


def test_trend_signal_uses_only_the_past():
    close = make_ohlcv(800)["close"]
    full = direction.trend_strength(close, False)
    cut = direction.trend_strength(close.iloc[:600], False)
    np.testing.assert_allclose(full.iloc[:600].dropna(), cut.dropna())


def test_trend_check_uses_non_overlapping_months():
    result = direction.check_trend(make_ohlcv(1300, seed=6), crypto=False)
    assert 35 <= result["tests"] <= 50


# ── Saved results and API ─────────────────────────────────────

def test_direction_hidden_until_passed_and_shown_after(client, auth, model_dir, monkeypatch):  # noqa: F811
    monkeypatch.setattr(direction, "ALL_ASSETS", {"AAPL": {}, "BTC": {}})
    assert client.get("/api/direction/AAPL", headers=auth).json()["trend"]["check"]["status"] == "not_tested"

    import asyncio
    assert asyncio.run(direction.run_checks(force=True))
    saved = client.get("/api/direction/checks", headers=auth).json()
    assert set(saved["assets"]) == {"AAPL", "BTC"} and set(saved["assets"]["AAPL"]) == {"next_day", "trend"}
    assert not asyncio.run(direction.run_checks())          # less than a week old: skipped

    body = client.get("/api/direction/AAPL", headers=auth).json()
    assert body["trend"]["direction"] is None and body["trend"]["hidden_reason"]

    saved["assets"]["AAPL"]["trend"] = {"status": "passed", "passed": True}
    direction.save_checks(saved)
    shown = client.get("/api/direction/AAPL", headers=auth).json()["trend"]
    assert shown["direction"] in ("up", "down") and shown["check"]["passed"]


def test_only_admins_can_start_a_run(client, auth):  # noqa: F811
    assert client.post("/api/direction/checks/run", headers=auth).status_code == 403
    assert client.get("/api/direction/checks").status_code == 401
