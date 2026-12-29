"""
Deep Stock Insights - Volatility forecasts: how much a price is likely to move.

One small model is shared by every asset. It is a pooled "HExp" regression (Bollerslev,
Hood, Huss & Pedersen, "Risk Everywhere", 2018): the log of future daily variance is
explained by averages of past variance over a day, a week, a month and half a year, plus
the size and sign of recent returns. Daily variance is measured from each candle's
open, high, low and close, which says far more than the close alone.

It says nothing about direction, so its price ranges are centred on the current price.
Fitting takes about a second. The repository ships fitted coefficients, so forecasts
work on first start, and a weekly job refits them on fresh prices.
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
import os
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, Optional

import numpy as np
import pandas as pd

from app.config import settings
from app.services.asset_registry import ALL_ASSETS, canonical_symbol, get_asset, is_crypto
from app.services.candles import HORIZON_DAYS, closed_candles

logger = logging.getLogger(__name__)

MODEL_VERSION = 1
HORIZONS = ("1d", "3d", "7d")
MIN_CANDLES = 90
MIN_FIT_ASSETS = 20
REFIT_AFTER_DAYS = 7
VARIANCE_FLOOR = 1e-8
DEFAULT_MODEL = Path(__file__).resolve().parent.parent / "ml" / "volatility_model.json"

SPANS = (1, 5, 25, 125)      # centre of mass of each average, in sessions
FEATURES = [*(f"avg_{span}" for span in SPANS), "long_run", "returns", "fall_1", "fall_5", "move_1", "crypto"]
# Stop distances: past forecasts' "q" quantile of move size. The close lands beyond
# one side about (1 - q) / 2 of the time, assuming rises and falls are equally likely.
STOPS = (("tight", "Tight", 0.50), ("normal", "Normal", 0.90), ("wide", "Wide", 0.98))
QUANTILE_GRID = np.array([*np.round(np.arange(0.01, 1.0, 0.01), 2), 0.995, 0.999])

_model: Optional[dict] = None


# ─────────────────────────────────────────────────────────────
#  Inputs
# ─────────────────────────────────────────────────────────────

def daily_variance(df: pd.DataFrame) -> pd.DataFrame:
    """One row per finished session: close, log return and Garman-Klass variance with the overnight gap."""
    data = df.copy()
    data["date"] = pd.to_datetime(data["timestamp"], utc=True).dt.tz_localize(None).dt.normalize()
    data = data.sort_values("date").drop_duplicates("date", keep="last").set_index("date")
    prices = data[["open", "high", "low", "close"]].astype(float)
    logs = np.log(prices.where(prices > 0))
    previous = logs["close"].shift()
    spread = logs.max(axis=1) - logs.min(axis=1)   # tolerates candles whose high or low is off
    body = logs["close"] - logs["open"]
    intraday = (0.5 * spread**2 - (2 * np.log(2) - 1) * body**2).clip(lower=0)
    overnight = (logs["open"] - previous) ** 2
    return pd.DataFrame({
        "close": prices["close"],
        "ret": logs["close"] - previous,
        "var": (intraday + overnight).clip(lower=VARIANCE_FLOOR),
    }).dropna()


def build_features(daily: pd.DataFrame, crypto: bool) -> pd.DataFrame:
    var, ret = daily["var"], daily["ret"]
    out = pd.DataFrame(index=daily.index)
    for span in SPANS:
        out[f"avg_{span}"] = np.log(var.ewm(com=span, min_periods=60).mean())
    out["long_run"] = np.log(var.expanding(60).mean())
    out["returns"] = np.log((ret**2).ewm(alpha=0.06, min_periods=60).mean() + VARIANCE_FLOOR)
    month = np.sqrt(var.rolling(22).mean())
    out["fall_1"] = (ret.clip(upper=0) / month).clip(lower=-10)
    out["fall_5"] = (ret.rolling(5).sum().clip(upper=0) / month).clip(lower=-20)
    out["move_1"] = (ret.abs() / month).clip(upper=10)
    out["crypto"] = float(crypto)
    return out[FEATURES]


def sessions_ahead(dates: pd.DatetimeIndex, days: int, crypto: bool) -> np.ndarray:
    """
    Sessions up to the first one at least `days` calendar days ahead, the one a forecast
    is scored on. Crypto trades daily; other assets skip weekends.
    """
    if crypto:
        return np.full(len(dates), days)
    start = dates.values.astype("datetime64[D]")
    target = np.busday_offset(start + np.timedelta64(days, "D"), 0, roll="forward")
    return np.maximum(np.busday_count(start, target), 1)


def _training_rows(daily: pd.DataFrame, crypto: bool, days: int) -> pd.DataFrame:
    rows = build_features(daily, crypto)
    ahead = sessions_ahead(daily.index, days, crypto)
    here = np.arange(len(daily))
    there = here + ahead
    known = there < len(daily)
    total = np.concatenate([[0.0], daily["var"].cumsum().to_numpy()])
    log_close = np.log(daily["close"].to_numpy())
    rows["target"] = np.nan
    rows["move"] = np.nan
    rows["end"] = pd.NaT
    index = here[known]
    rows.iloc[index, rows.columns.get_loc("target")] = np.log(
        (total[there[known] + 1] - total[index + 1]) / ahead[known]
    )
    rows.iloc[index, rows.columns.get_loc("move")] = np.abs(log_close[there[known]] - log_close[index])
    rows["end"] = pd.Series(daily.index[np.minimum(there, len(daily) - 1)], index=rows.index).where(known)
    rows["sessions"] = ahead
    return rows.dropna()


# ─────────────────────────────────────────────────────────────
#  Model
# ─────────────────────────────────────────────────────────────

def fit_model(histories: Dict[str, pd.DataFrame], before: Optional[pd.Timestamp] = None) -> dict:
    """
    Fit on {symbol: OHLCV}. With `before`, only outcomes known by that date are used,
    which is how the accuracy test keeps the future out.
    """
    daily = {symbol: daily_variance(df) for symbol, df in histories.items()}
    daily = {symbol: data for symbol, data in daily.items() if len(data) >= MIN_CANDLES}
    horizons = {}
    for horizon in HORIZONS:
        rows = pd.concat(
            [_training_rows(data, is_crypto(symbol), HORIZON_DAYS[horizon]) for symbol, data in daily.items()]
        )
        if before is not None:
            rows = rows[rows["end"] < before]
        X = np.column_stack([np.ones(len(rows)), rows[FEATURES].to_numpy(float)])
        y = rows["target"].to_numpy(float)
        penalty = 1e-3 * len(rows) * np.eye(X.shape[1])
        penalty[0, 0] = 0
        beta = np.linalg.solve(X.T @ X + penalty, X.T @ y)
        fitted = X @ beta
        # exp() of an average log is below the average, so scale the level back up.
        scale = float(np.exp(y - fitted).mean())
        sigma = np.sqrt(np.exp(fitted) * scale * rows["sessions"].to_numpy())
        ratio = rows["move"].to_numpy() / sigma
        horizons[horizon] = {
            "beta": [round(float(value), 8) for value in beta],
            "scale": round(scale, 8),
            # How real moves were spread around the forecast. Used for ranges and odds in
            # place of a bell curve, which understates large moves.
            "ratio_quantiles": [round(float(value), 6) for value in np.quantile(ratio, QUANTILE_GRID)],
            "mean_ratio": round(float(ratio.mean()), 6),
        }
    return {
        "version": MODEL_VERSION,
        "features": FEATURES,
        "fitted_at": datetime.utcnow().isoformat(timespec="seconds"),
        "assets": len(daily),
        "rows": int(len(rows)),
        "horizons": horizons,
    }


def _model_path() -> Path:
    return Path(settings.MODEL_SAVE_PATH) / "volatility_model.json"


def _read_model(path: Path) -> Optional[dict]:
    try:
        model = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return model if model.get("version") == MODEL_VERSION and model.get("features") == FEATURES else None


def get_model() -> dict:
    global _model
    if _model is None:
        _model = _read_model(_model_path()) or _read_model(DEFAULT_MODEL)
        if _model is None:
            raise RuntimeError("The volatility model file is missing.")
    return _model


def save_model(model: dict):
    global _model
    path = _model_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(model), encoding="utf-8")
    os.replace(temporary, path)
    _model = model


# ─────────────────────────────────────────────────────────────
#  Forecast
# ─────────────────────────────────────────────────────────────

def _quantile(part: dict, share: float) -> float:
    return float(np.interp(share, QUANTILE_GRID, part["ratio_quantiles"]))


def _chance_beyond(part: dict, ratio: float) -> float:
    """Share of past forecasts whose move was larger than `ratio` times the forecast."""
    return float(1 - np.interp(ratio, [0.0, *part["ratio_quantiles"]], [0.0, *QUANTILE_GRID]))


def sigma_path(daily: pd.DataFrame, crypto: bool, horizon: str, model: Optional[dict] = None) -> pd.Series:
    """Forecast size (one standard deviation, as a log move) made at every past session."""
    part = (model or get_model())["horizons"][horizon]
    features = build_features(daily, crypto)
    log_variance = part["beta"][0] + features.to_numpy(float) @ np.array(part["beta"][1:])
    sessions = sessions_ahead(daily.index, HORIZON_DAYS[horizon], crypto)
    return pd.Series(np.sqrt(np.exp(log_variance) * part["scale"] * sessions), index=daily.index)


def _level(percentile: float) -> str:
    if percentile >= 90:
        return "very high"
    if percentile >= 70:
        return "high"
    if percentile <= 10:
        return "very low"
    if percentile <= 30:
        return "low"
    return "normal"


def track_record(daily: pd.DataFrame, crypto: bool, horizon: str = "1d", sessions: int = 250) -> Optional[dict]:
    """How often this asset's real moves stayed inside the 90% range over the last year."""
    rows = _training_rows(daily, crypto, HORIZON_DAYS[horizon]).tail(sessions)
    if len(rows) < 60:
        return None
    part = get_model()["horizons"][horizon]
    sigma = sigma_path(daily, crypto, horizon).reindex(rows.index)
    return {
        "horizon": horizon,
        "forecasts": int(len(rows)),
        "inside_90_range_pct": round(float((rows["move"] <= sigma * _quantile(part, 0.90)).mean() * 100), 1),
        "inside_50_range_pct": round(float((rows["move"] <= sigma * _quantile(part, 0.50)).mean() * 100), 1),
    }


def forecast(asset: str, df: pd.DataFrame, current_price: Optional[float] = None) -> dict:
    """Expected move, price ranges and odds of a large move over 1, 3 and 7 days."""
    asset = canonical_symbol(asset)
    crypto = is_crypto(asset)
    # A session that is still trading has an unfinished range and would read as calm.
    daily = daily_variance(closed_candles(df)) if not df.empty else pd.DataFrame()
    if len(daily) < MIN_CANDLES:
        return {
            "asset": asset,
            "status": "error",
            "message": f"At least {MIN_CANDLES} days of prices are needed for {asset}; found {len(daily)}.",
        }

    model = get_model()
    price = float(current_price or df["close"].astype(float).iloc[-1])
    horizons = []
    for horizon in HORIZONS:
        part = model["horizons"][horizon]
        sigma = float(sigma_path(daily.tail(400), crypto, horizon, model).iloc[-1])
        half_90, half_50 = sigma * _quantile(part, 0.90), sigma * _quantile(part, 0.50)
        horizons.append({
            "horizon": horizon,
            "expected_move_pct": round(float(np.expm1(sigma * part["mean_ratio"]) * 100), 3),
            "expected_move": float(price * np.expm1(sigma * part["mean_ratio"])),
            "range_90": {"lower": float(price * np.exp(-half_90)), "upper": float(price * np.exp(half_90))},
            "range_50": {"lower": float(price * np.exp(-half_50)), "upper": float(price * np.exp(half_50))},
            "chance_of_move_over": {
                str(size): round(_chance_beyond(part, np.log1p(size / 100) / sigma) * 100, 1) for size in (2, 5, 10)
            },
            "stops": [
                {
                    "name": name,
                    "label": label,
                    "distance_pct": round(float(np.expm1(sigma * _quantile(part, share)) * 100), 3),
                    "long_stop": float(price * np.exp(-sigma * _quantile(part, share))),
                    "short_stop": float(price * np.exp(sigma * _quantile(part, share))),
                    "close_beyond_pct": round((1 - share) / 2 * 100, 1),
                }
                for name, label, share in STOPS
            ],
        })

    past = sigma_path(daily, crypto, "1d", model).dropna().tail(365 if crypto else 252)
    one_day = get_model()["horizons"]["1d"]["mean_ratio"]
    percentile = float((past <= past.iloc[-1]).mean() * 100)
    usual = float(np.expm1(past.median() * one_day) * 100)
    versus_usual = round(horizons[0]["expected_move_pct"] / usual, 2) if usual else None
    return {
        "asset": asset,
        "name": get_asset(asset).get("name", asset),
        "status": "ok",
        "current_price": price,
        "horizons": horizons,
        "level": _level(percentile),
        "percentile_1y": round(percentile, 1),
        "usual_daily_move_pct": round(usual, 3),
        "versus_usual": versus_usual,
        "warnings": movement_warnings(percentile, versus_usual, horizons[0]["chance_of_move_over"]["5"]),
        "track_record": track_record(daily, crypto),
        "history": [
            {"date": day.strftime("%Y-%m-%d"), "expected_move_pct": round(float(np.expm1(value * one_day) * 100), 3)}
            for day, value in past.items()
        ],
        "direction": None,
        "note": "Size of move only. It does not say whether the price will rise or fall.",
        "input_window_end": daily.index[-1].strftime("%Y-%m-%d"),
        "model": {"name": "Pooled volatility (HExp)", "fitted_at": model["fitted_at"], "test": model.get("test")},
        "generated_at": datetime.utcnow().isoformat(timespec="seconds"),
    }


def movement_warnings(percentile: float, versus_usual: Optional[float], chance_over_5_pct: float) -> list:
    """Plain warnings when a large move is more likely than usual."""
    warnings = []
    if versus_usual and versus_usual >= 1.5:
        warnings.append({"kind": "above_usual", "severity": "high" if versus_usual >= 2 else "caution",
                         "message": f"The next day's expected move is {versus_usual:g}× this asset's usual day."})
    if percentile >= 90:
        warnings.append({"kind": "top_of_year", "severity": "caution",
                         "message": "Expected movement is in the top 10% of the past year."})
    if chance_over_5_pct >= 10:
        warnings.append({"kind": "big_move_odds", "severity": "high" if chance_over_5_pct >= 25 else "caution",
                         "message": f"About a {chance_over_5_pct:g}% chance of a move over 5% by the next close."})
    return warnings


# Next results date per stock, kept for 12 hours: {symbol: (fetched_at, date or None)}
_earnings_cache: Dict[str, tuple] = {}
EARNINGS_CACHE_SECONDS = 12 * 3600


def _next_earnings(asset: str) -> Optional[str]:
    """Next scheduled results date from Yahoo Finance, for stocks only. None when unknown."""
    import time

    import yfinance as yf

    from app.services.asset_registry import get_yfinance_ticker

    hit = _earnings_cache.get(asset)
    if hit and time.time() - hit[0] < EARNINGS_CACHE_SECONDS:
        return hit[1]
    found = None
    try:
        dates = (yf.Ticker(get_yfinance_ticker(asset)).calendar or {}).get("Earnings Date") or []
        today = datetime.utcnow().date()
        upcoming = sorted(day for day in dates if hasattr(day, "isoformat") and day >= today)
        found = upcoming[0].isoformat() if upcoming else None
    except Exception as exc:
        logger.info(f"[{asset}] No earnings date: {exc}")
    _earnings_cache[asset] = (time.time(), found)
    return found


def earnings_warning(asset: str, today: Optional[datetime] = None) -> Optional[dict]:
    if is_crypto(asset) or get_asset(asset).get("type") not in (None, "stock"):
        return None
    day = _next_earnings(asset)
    if not day:
        return None
    days_away = (datetime.fromisoformat(day).date() - (today or datetime.utcnow()).date()).days
    if days_away > 7:
        return None
    return {
        "kind": "earnings", "severity": "high", "date": day,
        "message": f"Results are due on {day}. These ranges do not allow for it, and prices often jump on results day.",
    }


def daily_volatility_forecast_pct(asset: str, df: pd.DataFrame) -> Optional[float]:
    """Next-session volatility in percent, scaled so that 1.645 of it spans the 90% range."""
    try:
        daily = daily_variance(closed_candles(df))
        if len(daily) < MIN_CANDLES:
            return None
        sigma = float(sigma_path(daily.tail(400), is_crypto(asset), "1d").iloc[-1])
        value = sigma * _quantile(get_model()["horizons"]["1d"], 0.90) / 1.645 * 100
    except (KeyError, ValueError, RuntimeError) as exc:
        logger.warning(f"[{asset}] Volatility forecast unavailable: {exc}")
        return None
    return value if np.isfinite(value) and value > 0 else None


# The last forecast per asset with the prices and model behind it: {symbol: (made_at, inputs, forecast)}
FORECAST_REUSE_SECONDS = 300   # not longer: a session can close without any price changing
_forecasts: Dict[str, tuple] = {}


def _forecast_once(asset: str, df: pd.DataFrame) -> dict:
    """forecast(), worked out again only when the prices or the model have changed."""
    if df.empty:
        return forecast(asset, df)
    inputs = (get_model()["fitted_at"], int(pd.util.hash_pandas_object(df).sum()))
    hit = _forecasts.get(asset)
    if not hit or hit[1] != inputs or time.monotonic() - hit[0] >= FORECAST_REUSE_SECONDS:
        hit = (time.monotonic(), inputs, forecast(asset, df))
        _forecasts[asset] = hit
    return copy.deepcopy(hit[2])   # callers add to and trim what they get


async def get_forecast(asset: str, include_events: bool = True) -> dict:
    """`include_events` adds an earnings warning for stocks (one cached Yahoo lookup)."""
    from app.services.market_service import get_historical_data

    df = await get_historical_data(asset, period="2y", interval="1d")
    result = await asyncio.to_thread(_forecast_once, asset, df)
    if include_events and result.get("status") == "ok":
        warning = await asyncio.to_thread(earnings_warning, result["asset"])
        if warning:
            result["warnings"].insert(0, warning)
    return result


# ─────────────────────────────────────────────────────────────
#  Weekly refit
# ─────────────────────────────────────────────────────────────

async def refit_if_stale(now: Optional[datetime] = None) -> bool:
    """Refit on five years of every registry asset. Keeps the old model if too little data arrives."""
    from app.services.market_service import get_historical_data

    now = now or datetime.utcnow()
    current = get_model()
    if now - datetime.fromisoformat(current["fitted_at"]) < timedelta(days=REFIT_AFTER_DAYS):
        return False
    histories = {}
    for symbol in ALL_ASSETS:
        try:
            df = closed_candles(await get_historical_data(symbol, period="5y", interval="1d"))
            if len(df) >= MIN_CANDLES:
                histories[symbol] = df
        except Exception as exc:
            logger.warning(f"Volatility refit: no history for {symbol}: {exc}")
    if len(histories) < MIN_FIT_ASSETS:
        logger.warning(f"Volatility refit skipped: prices for only {len(histories)} assets")
        return False
    model = await asyncio.to_thread(fit_model, histories)
    model["test"] = current.get("test")
    await asyncio.to_thread(save_model, model)
    logger.info(f"Volatility model refitted on {model['assets']} assets")
    return True
