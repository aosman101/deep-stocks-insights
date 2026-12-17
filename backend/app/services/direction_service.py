"""
Deep Stock Insights - Direction checks: a direction call is shown only after it has
beaten plain guessing on prices it never saw.

Two direction models are checked for every built-in asset each week:

  next_day  LightGBM's next-session return. In the test it is refitted every quarter
            on earlier sessions only, as the live model would have been.
  trend     Which way the price has been trending, as a volatility-scaled blend of
            1, 3, 6 and 12-month returns ("time-series momentum", Moskowitz, Ooi &
            Pedersen 2012), called for the next month. It has no fitted parameters,
            so it cannot be tuned to the test.

A model passes for an asset when, on unseen sessions:
  * it was right more often than the better of "always up" and "always down",
  * a one-sided binomial test puts the chance of doing that well by luck below 1%
    (strict, because 100 checks are run and a few would pass at 5% by luck alone),
  * it still beat that baseline over the most recent half of the test.
Monthly calls overlap from one day to the next, so the trend model is tested on
months that do not overlap. Until an asset has passed, its direction stays hidden.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np
import pandas as pd
from scipy.stats import binomtest

from app.config import settings
from app.services.asset_registry import ALL_ASSETS, canonical_symbol, is_crypto
from app.services.candles import closed_candles

logger = logging.getLogger(__name__)

MODELS = {
    "next_day": {"label": "Next-day guess (LightGBM)", "horizon": "next session"},
    "trend": {"label": "Trend (next month)", "horizon": "next month"},
}
RECHECK_AFTER_DAYS = 7
MAX_P_VALUE = 0.01
MIN_EDGE_PTS = 1.0
NEXT_DAY_TEST_SESSIONS = 500
NEXT_DAY_REFIT_EVERY = 63
NEXT_DAY_MIN_TRAIN = 300
MIN_TESTS = {"next_day": 200, "trend": 24}

# A month is 21 trading sessions for markets and 30 days for crypto, which trades daily.
def _month(crypto: bool) -> int:
    return 30 if crypto else 21


def _lookbacks(crypto: bool) -> tuple:
    month = _month(crypto)
    return (month, 3 * month, 6 * month, 12 * month)


# ─────────────────────────────────────────────────────────────
#  Scoring
# ─────────────────────────────────────────────────────────────

def score_calls(calls: np.ndarray, outcomes: np.ndarray, label: str) -> dict:
    """
    `calls` and `outcomes` are +1 (up) or -1 (down) for each test, oldest first.
    Sessions where the price did not move are left out by the caller.
    """
    n = int(len(calls))
    if n < MIN_TESTS[label]:
        return {"status": "not_enough_data", "passed": False, "tests": n,
                "reason": f"Only {n} unseen tests; at least {MIN_TESTS[label]} are needed."}

    hits = calls == outcomes
    up_share = float(np.mean(outcomes > 0))
    baseline = max(up_share, 1 - up_share)
    accuracy = float(hits.mean())
    p_value = float(binomtest(int(hits.sum()), n, baseline, alternative="greater").pvalue)

    recent = slice(n // 2, n)
    recent_up = float(np.mean(outcomes[recent] > 0))
    recent_baseline = max(recent_up, 1 - recent_up)
    recent_accuracy = float(hits[recent].mean())

    edge = (accuracy - baseline) * 100
    passed = edge >= MIN_EDGE_PTS and p_value < MAX_P_VALUE and recent_accuracy > recent_baseline
    if passed:
        reason = "Beat guessing on unseen prices, by more than luck would explain, and still does."
    elif edge < MIN_EDGE_PTS:
        reason = "Not better than always guessing the most common direction."
    elif p_value >= MAX_P_VALUE:
        reason = "A little better than guessing, but too little to rule out luck."
    else:
        reason = "Did well earlier in the test but not over its most recent half."
    return {
        "status": "passed" if passed else "no_edge",
        "passed": bool(passed),
        "tests": n,
        "accuracy_pct": round(accuracy * 100, 1),
        "baseline_pct": round(baseline * 100, 1),
        "baseline": "always up" if up_share >= 0.5 else "always down",
        "edge_pts": round(edge, 1),
        "p_value": round(p_value, 4),
        "recent_accuracy_pct": round(recent_accuracy * 100, 1),
        "recent_baseline_pct": round(recent_baseline * 100, 1),
        "reason": reason,
    }


# ─────────────────────────────────────────────────────────────
#  Trend model
# ─────────────────────────────────────────────────────────────

def trend_strength(close: pd.Series, crypto: bool) -> pd.Series:
    """
    Average, over 1, 3, 6 and 12 months, of the log return divided by what that
    period's volatility would make normal. Positive means up-trend; about 1 is strong.
    """
    logs = np.log(close.astype(float).where(close > 0))
    daily_vol = logs.diff().ewm(span=60, min_periods=40).std()
    parts = [(logs - logs.shift(days)) / (daily_vol * np.sqrt(days)) for days in _lookbacks(crypto)]
    return pd.concat(parts, axis=1).mean(axis=1, skipna=False)


def check_trend(df: pd.DataFrame, crypto: bool) -> dict:
    close = df["close"].astype(float).reset_index(drop=True)
    strength = trend_strength(close, crypto).to_numpy()
    month = _month(crypto)
    # Non-overlapping months, ending with the last finished month.
    ends = np.arange(len(close) - 1, _lookbacks(crypto)[-1] + month, -month)[::-1]
    starts = ends - month
    calls = np.sign(strength[starts])
    outcomes = np.sign(close.to_numpy()[ends] - close.to_numpy()[starts])
    keep = np.isfinite(calls) & (calls != 0) & (outcomes != 0)
    return score_calls(calls[keep], outcomes[keep], "trend")


def trend_now(df: pd.DataFrame, crypto: bool) -> Optional[dict]:
    close = df["close"].astype(float).reset_index(drop=True)
    if len(close) <= _lookbacks(crypto)[-1] + 40:
        return None
    value = float(trend_strength(close, crypto).iloc[-1])
    if not np.isfinite(value):
        return None
    size = abs(value)
    return {
        "direction": "up" if value > 0 else "down",
        "strength": round(value, 2),
        "strength_label": "strong" if size >= 1 else "moderate" if size >= 0.4 else "weak",
    }


# ─────────────────────────────────────────────────────────────
#  Next-day model (LightGBM)
# ─────────────────────────────────────────────────────────────

def check_next_day(df: pd.DataFrame) -> dict:
    from app.services.lightgbm_service import _build_features
    from app.services.model_evaluation_service import _fit_lightgbm

    df = df.reset_index(drop=True)
    start = max(NEXT_DAY_MIN_TRAIN, len(df) - NEXT_DAY_TEST_SESSIONS)
    if len(df) - start < MIN_TESTS["next_day"]:
        return score_calls(np.array([]), np.array([]), "next_day")

    close = df["close"].astype(float).to_numpy()
    features = _build_features(df)
    calls, outcomes = [], []
    for block in range(start, len(df), NEXT_DAY_REFIT_EVERY):
        end = min(block + NEXT_DAY_REFIT_EVERY, len(df))
        # Rows up to block-1 have labels that end at `block`, so nothing from the test leaks in.
        _, reg, names, medians = _fit_lightgbm(df.iloc[:block])
        known = features[names].iloc[block - 1:end - 1].to_numpy()
        known = np.where(np.isnan(known), medians, known)
        calls.extend(np.sign(reg.predict(known)))
        outcomes.extend(np.sign(close[block:end] - close[block - 1:end - 1]))
    calls, outcomes = np.array(calls), np.array(outcomes)
    keep = (calls != 0) & (outcomes != 0)
    return score_calls(calls[keep], outcomes[keep], "next_day")


# ─────────────────────────────────────────────────────────────
#  Weekly run and saved results
# ─────────────────────────────────────────────────────────────

def check_asset(asset: str, df: pd.DataFrame) -> Dict[str, dict]:
    df = closed_candles(df).sort_values("timestamp").reset_index(drop=True)
    results = {}
    for key, check in (("next_day", lambda: check_next_day(df)), ("trend", lambda: check_trend(df, is_crypto(asset)))):
        try:
            results[key] = check()
        except Exception as exc:
            logger.warning(f"[{asset}] {key} direction check failed: {exc}")
            results[key] = {"status": "error", "passed": False, "reason": "The check could not run."}
    return results


def _path() -> Path:
    return Path(settings.MODEL_SAVE_PATH) / "direction_checks.json"


def load_checks() -> Optional[dict]:
    try:
        return json.loads(_path().read_text(encoding="utf8"))
    except (OSError, ValueError):
        return None


def save_checks(results: dict):
    path = _path()
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(results, indent=1), encoding="utf8")
    os.replace(temporary, path)


def verdict(asset: str, model: str, checks: Optional[dict] = None) -> dict:
    checks = checks if checks is not None else load_checks()
    found = ((checks or {}).get("assets") or {}).get(canonical_symbol(asset), {}).get(model)
    if not found:
        return {"status": "not_tested", "passed": False,
                "reason": "Not tested yet. Built-in assets are tested weekly; others are not tested."}
    return {**found, "checked_at": checks["checked_at"]}


_running = asyncio.Lock()


async def run_checks(force: bool = False, now: Optional[datetime] = None) -> bool:
    """Test every built-in asset. Skipped when the saved results are less than a week old."""
    from app.services.market_service import get_historical_data

    now = now or datetime.utcnow()
    saved = load_checks()
    if not force and saved and now - datetime.fromisoformat(saved["checked_at"]) < timedelta(days=RECHECK_AFTER_DAYS):
        return False
    if _running.locked():
        return False
    async with _running:
        began = time.perf_counter()
        assets = {}
        for symbol in ALL_ASSETS:
            try:
                df = await get_historical_data(symbol, period="5y", interval="1d")
            except Exception as exc:
                logger.warning(f"Direction check: no history for {symbol}: {exc}")
                continue
            if df is None or df.empty:
                continue
            # One asset at a time in a worker thread, so the site stays responsive.
            assets[symbol] = await asyncio.to_thread(check_asset, symbol, df)
        if not assets:
            logger.warning("Direction checks skipped: no price history arrived")
            return False
        results = {
            "checked_at": now.isoformat(timespec="seconds"),
            "seconds": round(time.perf_counter() - began, 1),
            "rules": {
                "max_p_value": MAX_P_VALUE,
                "min_edge_pts": MIN_EDGE_PTS,
                "baseline": "the better of always up and always down, over the same sessions",
            },
            "models": MODELS,
            "assets": assets,
        }
        await asyncio.to_thread(save_checks, results)
        passed = sum(entry[key]["passed"] for entry in assets.values() for key in entry)
        logger.info(f"Direction checks: {len(assets)} assets in {results['seconds']} s, {passed} model passes")
        return True


async def asset_direction(asset: str) -> dict:
    """Both direction models for one asset. A direction is included only where its model passed."""
    from app.services.market_service import get_historical_data

    asset = canonical_symbol(asset)
    checks = load_checks()
    df = closed_candles(await get_historical_data(asset, period="2y", interval="1d"))
    trend = trend_now(df, is_crypto(asset)) if not df.empty else None
    trend_check = verdict(asset, "trend", checks)
    next_check = verdict(asset, "next_day", checks)

    result = {
        "asset": asset,
        "trend": {
            **MODELS["trend"],
            "check": trend_check,
            "direction": trend["direction"] if trend and trend_check["passed"] else None,
            "strength": trend["strength"] if trend and trend_check["passed"] else None,
            "strength_label": trend["strength_label"] if trend and trend_check["passed"] else None,
        },
        "next_day": {**MODELS["next_day"], "check": next_check},
        "note": "A direction is shown only where that model beat plain guessing for this asset on unseen prices.",
    }
    if trend and not trend_check["passed"]:
        result["trend"]["hidden_reason"] = (
            "No proven edge for this asset, so the direction is hidden." if trend_check["status"] == "no_edge"
            else f"{trend_check['reason']} The direction stays hidden until it passes."
        )
    return result
