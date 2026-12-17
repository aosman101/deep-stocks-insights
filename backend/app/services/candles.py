"""
Daily-candle helpers.

A daily candle is stamped with the time its session *opens*, and the data
providers include the session that is still trading as the last row. These
helpers keep that unfinished row out of training and accuracy scoring.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Optional, Tuple

import pandas as pd

# A daily candle is final once a full day has passed since its opening stamp.
CANDLE_SPAN = timedelta(hours=24)

# Forecast horizons are calendar days: "7d" made on a Friday targets next Friday.
HORIZON_DAYS = {"1d": 1, "3d": 3, "5d": 5, "7d": 7}


def utc_naive(value) -> Optional[datetime]:
    """Any timestamp as a naive UTC datetime, the convention used in the database."""
    if value is None or pd.isna(value):
        return None
    stamp = pd.Timestamp(value)
    if stamp.tzinfo is not None:
        stamp = stamp.tz_convert("UTC").tz_localize(None)
    return stamp.to_pydatetime()


def _naive_utc_series(timestamps: pd.Series) -> pd.Series:
    return pd.to_datetime(timestamps, utc=True).dt.tz_localize(None)


def closed_candles(df: pd.DataFrame, now: Optional[datetime] = None) -> pd.DataFrame:
    """Drop rows whose session has not finished yet."""
    if df.empty or "timestamp" not in df.columns:
        return df
    now = now or datetime.utcnow()
    closed = (_naive_utc_series(df["timestamp"]) + CANDLE_SPAN <= now).to_numpy()
    return df if closed.all() else df.loc[closed].reset_index(drop=True)


def resolve_target_close(
    df: pd.DataFrame,
    input_window_end: datetime,
    horizon: str,
    now: Optional[datetime] = None,
) -> Optional[Tuple[datetime, float]]:
    """
    The (session date, close) a forecast should be scored against, or None if that
    session has not finished.

    The target is the first session at least `horizon` calendar days after the last
    session the model saw. A 1-day forecast from Friday's candle is therefore scored
    on Monday for stocks and on Saturday for crypto.
    """
    start = utc_naive(input_window_end)
    if df.empty or start is None:
        return None
    candles = closed_candles(df, now)
    if candles.empty:
        return None

    days = _naive_utc_series(candles["timestamp"]).dt.normalize()
    earliest = pd.Timestamp(start).normalize() + timedelta(days=HORIZON_DAYS.get(horizon, 1))
    # The history must reach back to the forecast, otherwise the first row would be
    # mistaken for the target.
    if days.iloc[0] > earliest:
        return None
    matches = (days >= earliest).to_numpy().nonzero()[0]
    if not len(matches):
        return None
    row = int(matches[0])
    close = float(candles["close"].iloc[row])
    if not close > 0:
        return None
    return days.iloc[row].to_pydatetime(), close
