"""
Scheduled upkeep: scoring past forecasts, trimming duplicate ones and retraining
stale sequence models.
"""

from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timedelta
from typing import Dict, Optional

from sqlalchemy import func

from app.config import settings
from app.database import SessionLocal
from app.models.agent import AgentDecisionLog, AgentTrade
from app.models.prediction import Prediction
from app.services.candles import HORIZON_DAYS, resolve_target_close, utc_naive

logger = logging.getLogger(__name__)

# Forecasts older than this are left unscored: the price history fetched for
# scoring (3 months) no longer covers them.
VERIFY_MAX_AGE_DAYS = 80
VERIFY_BATCH = 5000
AUTOMATIC_SOURCES = ("scheduled_refresh", "startup_warm")


# ─────────────────────────────────────────────────────────────
#  Scoring
# ─────────────────────────────────────────────────────────────

def _unscored(db, now: datetime):
    return db.query(Prediction).filter(
        Prediction.actual_close.is_(None),
        Prediction.created_at < now - timedelta(hours=24),
        Prediction.created_at >= now - timedelta(days=VERIFY_MAX_AGE_DAYS),
    )


def _assets_to_score(now: datetime) -> list[str]:
    with SessionLocal() as db:
        return [asset for (asset,) in _unscored(db, now).with_entities(Prediction.asset).distinct()]


def _score_asset(asset: str, history, now: datetime) -> int:
    """Score every due forecast of one asset. Returns how many were filled in."""
    scored = 0
    targets: Dict[tuple, Optional[tuple]] = {}
    with SessionLocal() as db:
        rows = _unscored(db, now).filter(Prediction.asset == asset).order_by(Prediction.created_at).limit(VERIFY_BATCH)
        for row in rows:
            made = utc_naive(row.created_at)
            horizon = row.prediction_horizon or "1d"
            if made + timedelta(days=HORIZON_DAYS.get(horizon, 1)) > now:
                continue
            session = (utc_naive(row.input_window_end) or made).date()
            key = (session, horizon)
            if key not in targets:
                start = datetime.combine(session, datetime.min.time())
                targets[key] = resolve_target_close(history, start, horizon, now)
            if targets[key] is None:
                continue
            actual = targets[key][1]
            row.actual_close = actual
            row.verified_at = now
            row.abs_error = abs(row.predicted_close - actual)
            if row.current_price:
                row.was_correct_direction = (row.predicted_close > row.current_price) == (actual > row.current_price)
            scored += 1
        db.commit()
    return scored


async def verify_predictions(now: Optional[datetime] = None) -> int:
    """Fill in the real close for every forecast whose target session has finished."""
    from app.services.market_service import get_historical_data
    from app.services.model_health_service import refresh_prediction_history_metrics

    now = now or datetime.utcnow()
    total = 0
    for asset in await asyncio.to_thread(_assets_to_score, now):
        try:
            history = await get_historical_data(asset, period="3mo", interval="1d")
            if not history.empty:
                total += await asyncio.to_thread(_score_asset, asset, history, now)
        except Exception as exc:
            logger.warning(f"Scoring failed for {asset}: {exc}")

    if total:
        def refresh_metrics():
            with SessionLocal() as db:
                refresh_prediction_history_metrics(db, days=30)

        await asyncio.to_thread(refresh_metrics)
        logger.info(f"Scored {total} predictions")
    return total


# ─────────────────────────────────────────────────────────────
#  Trimming
# ─────────────────────────────────────────────────────────────

def prune_duplicate_predictions(now: Optional[datetime] = None) -> int:
    """
    Keep one automatic forecast per asset, model, horizon and day (the last one) for
    days that are over. The models see daily candles, so the dozens made during a day
    are near copies: they slow the site down and make accuracy look better tested than
    it is. Forecasts requested by people, or used by the paper-trading agent, stay.
    """
    if not settings.PREDICTION_PRUNE_DUPLICATES:
        return 0
    today = datetime.combine((now or datetime.utcnow()).date(), datetime.min.time())
    day = func.date(Prediction.created_at)
    with SessionLocal() as db:
        automatic = (Prediction.trigger_source.in_(AUTOMATIC_SOURCES), Prediction.created_at < today)
        keep = (
            db.query(func.max(Prediction.id))
            .filter(*automatic)
            .group_by(Prediction.asset, Prediction.model_key, Prediction.prediction_horizon, day)
        )
        used_in_trades = db.query(AgentTrade.prediction_id).filter(AgentTrade.prediction_id.isnot(None))
        used_in_logs = db.query(AgentDecisionLog.prediction_id).filter(AgentDecisionLog.prediction_id.isnot(None))
        removed = (
            db.query(Prediction)
            .filter(
                *automatic,
                Prediction.id.notin_(keep.scalar_subquery()),
                Prediction.id.notin_(used_in_trades.scalar_subquery()),
                Prediction.id.notin_(used_in_logs.scalar_subquery()),
            )
            .delete(synchronize_session=False)
        )
        db.commit()
    if removed:
        logger.info(f"Removed {removed} duplicate automatic predictions")
    return removed


async def score_and_trim():
    """Trim first, so duplicates are never scored."""
    try:
        await asyncio.to_thread(prune_duplicate_predictions)
        await verify_predictions()
    except Exception as exc:
        logger.error(f"Prediction upkeep failed: {exc}", exc_info=True)


# ─────────────────────────────────────────────────────────────
#  Retraining
# ─────────────────────────────────────────────────────────────

def _trained_at(version: str) -> Optional[datetime]:
    """Version strings look like nhits_BTC_20261217_1911."""
    try:
        return datetime.strptime("".join(version.split("_")[-2:]), "%Y%m%d%H%M")
    except ValueError:
        return None


def stale_sequence_models(now: Optional[datetime] = None) -> list[tuple[str, str]]:
    """(asset, model_key) of trained N-HiTS/TFT models due a retrain, most overdue first."""
    from app.services.asset_registry import NHITS_FEATURED, TFT_FEATURED
    from app.services.model_output_service import get_model_disk_status
    from app.services.prediction_service import preprocessor_path

    now = now or datetime.utcnow()
    max_age = settings.SEQUENCE_MAX_MODEL_AGE_DAYS
    due = []
    for model_key, assets in (("nhits", NHITS_FEATURED), ("tft", TFT_FEATURED)):
        for asset in sorted(assets):
            status = get_model_disk_status(asset, model_key)
            if not status["trained"]:
                continue   # never trained: that stays an admin decision
            trained_at = _trained_at(status["version"])
            if trained_at is None or not os.path.exists(preprocessor_path(asset, model_key)):
                due.append((datetime.min, asset, model_key))   # legacy artifacts, unusable as they are
            elif max_age > 0 and now - trained_at > timedelta(days=max_age):
                due.append((trained_at, asset, model_key))
    return [(asset, model_key) for _, asset, model_key in sorted(due)]


async def retrain_stale_sequence_models():
    from app.services.training_job_service import create_training_job

    if settings.SEQUENCE_RETRAIN_PER_RUN <= 0:
        return
    due = await asyncio.to_thread(stale_sequence_models)
    for asset, model_key in due[: settings.SEQUENCE_RETRAIN_PER_RUN]:
        logger.info(f"[{asset}] {model_key} model is stale; queueing a retrain ({len(due)} due)")
        create_training_job(asset=asset, model_key=model_key)
