"""
Predictions Router — /api/predictions
  GET  /{asset}             — model prediction payload
  GET  /{asset}/multi       — 1d / 3d / 7d sequence-model predictions
  GET  /{asset}/workspace   — all available ML models in one schema
  GET  /{asset}/history     — past predictions stored in DB
  GET  /performance/{asset} — model accuracy metrics
"""

import asyncio
import logging
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.prediction import Prediction
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.schemas.prediction import GeneratePredictionsRequest

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/predictions", tags=["N-HiTS Predictions"])

from app.services.asset_registry import NHITS_FEATURED, TFT_FEATURED


def _validate_sequence_asset(asset: str, model_key: str) -> str:
    asset = asset.upper()
    supported = NHITS_FEATURED if model_key == "nhits" else TFT_FEATURED
    label = "N-HiTS" if model_key == "nhits" else "TFT"
    if asset not in supported:
        raise HTTPException(status_code=400, detail=f"{label} supported assets: {sorted(supported)}")
    return asset


def _validate_asset(asset: str) -> str:
    """Accept any asset symbol (for history/performance which store all prediction types)."""
    asset = asset.upper()
    if not asset:
        raise HTTPException(status_code=400, detail="Asset symbol is required")
    return asset


def _prediction_item_from_row(row: Prediction) -> dict:
    return {
        "id": row.id,
        "asset": row.asset,
        "model_key": row.model_key,
        "prediction_type": row.prediction_type,
        "predicted_close": row.predicted_close,
        "predicted_open": row.predicted_open,
        "predicted_volume": row.predicted_volume,
        "predicted_change_pct": row.predicted_change_pct,
        "confidence": row.confidence,
        "mc_lower": row.range_lower,
        "mc_upper": row.range_upper,
        "current_price": row.current_price,
        "prediction_horizon": row.prediction_horizon,
        "signal": row.signal,
        "signal_strength": row.signal_strength,
        "stop_loss": row.stop_loss,
        "take_profit": row.take_profit,
        "risk_reward_ratio": row.risk_reward_ratio,
        "model_version": row.model_version,
        "mae_at_time": row.mae_at_time,
        "notes": row.notes,
        "created_at": row.created_at,
        "run_id": row.run_id,
        "trigger_source": row.trigger_source,
        "input_window_end": row.input_window_end,
    }


def _risk_from_stored(item: dict) -> dict:
    """
    All three risk tiers. Only the standard one is stored, with its stop two ATRs from
    the price, so that distance gives the other tiers back.
    """
    from app.services.model_output_service import build_risk_summary
    from app.services.risk_service import compute_risk_levels

    price, stop = item.get("current_price"), item.get("stop_loss")
    atr = abs(price - stop) / 2 if price and stop else None
    signal = (item.get("signal") or "HOLD") if atr else "HOLD"
    return build_risk_summary(compute_risk_levels(item["asset"], price or 0.0, signal, atr))


def _cached_response_from_rows(rows: list[Prediction]) -> dict:
    if not rows:
        raise ValueError("rows must not be empty")

    from app.services.model_output_service import get_model_label, get_supported_horizons

    horizon_rank = {"1d": 0, "3d": 1, "5d": 2, "7d": 3}
    items = [_prediction_item_from_row(row) for row in rows]
    items.sort(key=lambda item: horizon_rank.get(item.get("prediction_horizon"), 99))
    primary = next((item for item in items if item.get("prediction_horizon") == "1d"), items[0])
    source_row = rows[0]
    payload = {
        "asset": source_row.asset,
        "model_key": source_row.model_key,
        "model_label": get_model_label(source_row.model_key),
        "model_type": get_model_label(source_row.model_key),
        "model_version": source_row.model_version,
        "prediction_type": source_row.prediction_type,
        "status": "ok",
        "current_price": primary.get("current_price"),
        "supported_horizons": get_supported_horizons(source_row.model_key),
        "prediction": primary,
        "predictions": items,
        "predicted_close": primary.get("predicted_close"),
        "predicted_change_pct": primary.get("predicted_change_pct"),
        "signal": primary.get("signal"),
        "confidence": primary.get("confidence"),
        "prediction_horizon": primary.get("prediction_horizon"),
        "risk": _risk_from_stored(primary),
        "uncertainty": {
            "lower": primary.get("mc_lower"),
            "median": primary.get("predicted_close"),
            "upper": primary.get("mc_upper"),
        } if primary.get("mc_lower") is not None else None,
        "run_id": primary.get("run_id"),
        "trigger_source": primary.get("trigger_source"),
        "input_window_end": primary.get("input_window_end"),
        "cache": {
            "source": "stored_prediction",
            "fresh": True,
            "record_ids": [item["id"] for item in items],
        },
        "generated_at": source_row.created_at,
    }
    for horizon in ("1d", "3d", "7d"):
        payload_key = f"prediction_{horizon}"
        payload[payload_key] = next((item for item in items if item.get("prediction_horizon") == horizon), None)
    return payload

def _pick_requested_prediction(payload: dict, horizon: str) -> dict:
    predictions = payload.get("predictions") or []
    if not predictions:
        return payload
    chosen = next((item for item in predictions if item.get("prediction_horizon") == horizon), predictions[0])
    payload = dict(payload)
    payload["prediction"] = chosen
    payload["predicted_close"] = chosen.get("predicted_close")
    payload["predicted_change_pct"] = chosen.get("predicted_change_pct")
    payload["signal"] = chosen.get("signal")
    payload["confidence"] = chosen.get("confidence")
    payload["prediction_horizon"] = chosen.get("prediction_horizon")
    return payload


@router.get("/{asset}", response_model=dict)
async def predict_asset(
    asset: str,
    horizon: str = Query(default="1d", description="1d | 3d | 7d"),
    model_key: str = Query(default="nhits", description="nhits | tft | lightgbm | ensemble"),
    force_refresh: bool = Query(default=False),
    max_age_minutes: int = Query(default=settings.PREDICTION_MAX_AGE_MINUTES, ge=1, le=1440),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Run one prediction model and return the shared model payload.
    Only the default N-HiTS route persists to the historical predictions table.
    """
    model_key = model_key.lower()
    if model_key not in ("nhits", "tft", "lightgbm", "ensemble"):
        raise HTTPException(status_code=400, detail="model_key must be nhits, tft, lightgbm, or ensemble")
    if horizon not in ("1d", "3d", "7d"):
        raise HTTPException(status_code=400, detail="Horizon must be 1d, 3d, or 7d")

    try:
        from app.services.inference_worker_service import request_prediction_refresh
        from app.services.prediction_record_service import latest_prediction_row, latest_prediction_run

        if model_key == "ensemble":
            asset = _validate_asset(asset)
            if horizon != "1d":
                raise HTTPException(status_code=400, detail="Ensemble predictions currently support only horizon=1d")
        elif model_key == "lightgbm":
            asset = _validate_asset(asset)
        else:
            asset = _validate_sequence_asset(asset, model_key)

        if not force_refresh:
            if model_key in {"nhits", "tft"}:
                cached_rows = latest_prediction_run(
                    db,
                    asset,
                    model_key=model_key,
                    prediction_type="actual",
                    max_age_minutes=max_age_minutes,
                )
                if cached_rows:
                    return _pick_requested_prediction(_cached_response_from_rows(cached_rows), horizon)
            else:
                cached_row = latest_prediction_row(
                    db,
                    asset,
                    model_key=model_key,
                    prediction_type="actual",
                    horizon=horizon,
                    max_age_minutes=max_age_minutes,
                )
                if cached_row:
                    return _cached_response_from_rows([cached_row])

        job_result = await request_prediction_refresh(
            asset=asset,
            model_keys=[model_key],
            include_analytics=False,
            user_id=current_user.id,
            trigger_source="manual",
            persist=True,
            timeout_seconds=settings.INFERENCE_REQUEST_TIMEOUT_SECONDS,
        )
        runs = job_result.get("runs") or []
        result = next((run for run in runs if run.get("model_key") == model_key), None)
        if not result:
            raise HTTPException(status_code=503, detail=f"No {model_key} prediction was generated for {asset}")
        if result.get("status") != "ok":
            raise HTTPException(status_code=503, detail=result.get("error") or result.get("message"))
        if model_key in {"nhits", "tft"}:
            result = _pick_requested_prediction(result, horizon)
        result["job_id"] = job_result.get("job_id")
        result["cache"] = {"source": "inference_worker", "fresh": True}
        return result
    except HTTPException:
        raise
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Prediction refresh timed out. Retry shortly.")
    except Exception as e:
        logger.error(f"Prediction failed for {asset}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{asset}/multi", response_model=dict)
async def multi_horizon_prediction(
    asset: str,
    model_key: str = Query(default="nhits", description="nhits | tft"),
    force_refresh: bool = Query(default=False),
    max_age_minutes: int = Query(default=settings.PREDICTION_MAX_AGE_MINUTES, ge=1, le=1440),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Return 1d, 3d, and 7d sequence-model predictions simultaneously."""
    model_key = model_key.lower()
    if model_key not in ("nhits", "tft"):
        raise HTTPException(status_code=400, detail="model_key must be nhits or tft")
    asset = _validate_sequence_asset(asset, model_key)
    try:
        from app.services.inference_worker_service import request_prediction_refresh
        from app.services.prediction_record_service import latest_prediction_run

        if not force_refresh:
            cached_rows = latest_prediction_run(
                db,
                asset,
                model_key=model_key,
                prediction_type="actual",
                max_age_minutes=max_age_minutes,
            )
            if cached_rows:
                return _cached_response_from_rows(cached_rows)

        job_result = await request_prediction_refresh(
            asset=asset,
            model_keys=[model_key],
            include_analytics=False,
            user_id=current_user.id,
            trigger_source="manual",
            persist=True,
            timeout_seconds=settings.INFERENCE_REQUEST_TIMEOUT_SECONDS,
        )
        result = next((run for run in (job_result.get("runs") or []) if run.get("model_key") == model_key), None)
        if not result:
            raise HTTPException(status_code=503, detail=f"No {model_key} prediction was generated for {asset}")
        if result.get("status") != "ok":
            raise HTTPException(status_code=503, detail=result.get("error") or result.get("message"))
        result["job_id"] = job_result.get("job_id")
        result["cache"] = {"source": "inference_worker", "fresh": True}
        return result
    except HTTPException:
        raise
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Prediction refresh timed out. Retry shortly.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


def _without_single_model_ensemble(models: list[dict]) -> list[dict]:
    """An ensemble of one model only repeats that model, so the page leaves it out."""
    return [
        model for model in models
        if model.get("model_key") != "ensemble" or "+" in (model.get("model_version") or "")
    ]


def _add_untrained_models(asset: str, models: list[dict]) -> list[dict]:
    """List supported models that still need training, so the page can say so."""
    from app.services.asset_registry import has_nhits, has_tft
    from app.services.model_output_service import build_model_response, get_model_disk_status, get_model_label

    supported = {"nhits": has_nhits(asset), "tft": has_tft(asset), "lightgbm": True}
    present = {model.get("model_key") for model in models}
    missing = [
        build_model_response(
            asset=asset,
            model_key=key,
            status="untrained",
            message=f"{get_model_label(key)} has not been trained for {asset} yet. An admin can train it from this page.",
        )
        for key, available in supported.items()
        if available and key not in present and not get_model_disk_status(asset, key)["trained"]
    ]
    return models + missing


@router.get("/{asset}/workspace", response_model=dict)
async def prediction_workspace(
    asset: str,
    force_refresh: bool = Query(default=False),
    max_age_minutes: int = Query(default=settings.PREDICTION_MAX_AGE_MINUTES, ge=1, le=1440),
    _: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    """Return all available ML models for an asset in the shared schema."""
    asset = _validate_asset(asset)
    try:
        from app.services.asset_registry import has_nhits, has_tft
        from app.services.inference_worker_service import request_prediction_refresh
        from app.services.model_output_service import build_workspace_response
        from app.services.prediction_record_service import latest_prediction_row, latest_prediction_run

        if not force_refresh:
            rows = []
            for model_key in ("nhits", "tft", "lightgbm", "ensemble"):
                if model_key == "nhits" and not has_nhits(asset):
                    continue
                if model_key == "tft" and not has_tft(asset):
                    continue
                if model_key in {"nhits", "tft"}:
                    rows.extend(
                        latest_prediction_run(
                            db,
                            asset,
                            model_key=model_key,
                            prediction_type="actual",
                            max_age_minutes=max_age_minutes,
                        )
                    )
                else:
                    row = latest_prediction_row(
                        db,
                        asset,
                        model_key=model_key,
                        prediction_type="actual",
                        max_age_minutes=max_age_minutes,
                    )
                    if row:
                        rows.append(row)
            if rows:
                grouped = {}
                for row in rows:
                    grouped.setdefault(row.model_key, []).append(row)
                models = [_cached_response_from_rows(grouped[key]) for key in grouped]
                current_price = next((model.get("current_price") for model in models if model.get("current_price") is not None), None)
                models = _add_untrained_models(asset, _without_single_model_ensemble(models))
                return build_workspace_response(asset=asset, models=models, current_price=current_price)

        job_result = await request_prediction_refresh(
            asset=asset,
            model_keys=["nhits", "tft", "lightgbm", "ensemble"],
            include_analytics=False,
            trigger_source="workspace_refresh",
            persist=True,
            timeout_seconds=settings.INFERENCE_REQUEST_TIMEOUT_SECONDS,
        )
        models = [run for run in (job_result.get("runs") or []) if run.get("status") == "ok"]
        current_price = next((model.get("current_price") for model in models if model.get("current_price") is not None), None)
        models = _add_untrained_models(asset, _without_single_model_ensemble(models))
        return build_workspace_response(asset=asset, models=models, current_price=current_price)
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Workspace refresh timed out. Retry shortly.")
    except Exception as e:
        logger.error(f"Workspace prediction failed for {asset}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/generate", response_model=dict)
async def generate_predictions(
    payload: GeneratePredictionsRequest,
    current_user: User = Depends(get_current_active_user),
):
    """
    Generate and optionally persist a prediction snapshot across multiple assets/models.
    This gives the website a single action to refresh the model ledger before the agent runs.
    """
    from app.services.inference_worker_service import request_prediction_refresh

    supported_model_keys = {"ensemble", "nhits", "tft", "lightgbm"}
    requested_models = [model_key.lower() for model_key in payload.model_keys]
    invalid = [model for model in requested_models if model not in supported_model_keys]
    if invalid:
        raise HTTPException(status_code=400, detail=f"Unsupported model_keys: {invalid}")

    results = []
    for raw_asset in payload.assets:
        asset = _validate_asset(raw_asset)
        job_result = await request_prediction_refresh(
            asset=asset,
            model_keys=requested_models,
            include_analytics=payload.include_analytics,
            user_id=current_user.id,
            trigger_source="refresh",
            persist=payload.persist,
            timeout_seconds=settings.INFERENCE_REQUEST_TIMEOUT_SECONDS,
        )
        results.append({"asset": asset, "job_id": job_result.get("job_id"), "runs": job_result.get("runs", [])})

    return {
        "generated_at": datetime.utcnow(),
        "persisted": payload.persist,
        "assets": results,
    }


@router.get("/{asset}/history", response_model=list[dict])
def prediction_history(
    asset: str,
    limit: int = Query(default=50, ge=1, le=500),
    prediction_type: str = Query(default="actual"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_active_user),
):
    """Return past predictions for the given asset, newest first."""
    asset = _validate_asset(asset)
    rows = (
        db.query(Prediction)
        .filter(
            Prediction.asset == asset,
            Prediction.prediction_type == prediction_type,
        )
        .order_by(Prediction.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "asset": r.asset,
            "model_key": r.model_key,
            "run_id": r.run_id,
            "trigger_source": r.trigger_source,
            "input_window_end": r.input_window_end,
            "predicted_close": r.predicted_close,
            "predicted_change_pct": r.predicted_change_pct,
            "confidence": r.confidence,
            "current_price": r.current_price,
            "prediction_horizon": r.prediction_horizon,
            "signal": r.signal,
            "signal_strength": r.signal_strength,
            "stop_loss": r.stop_loss,
            "take_profit": r.take_profit,
            "was_correct_direction": r.was_correct_direction,
            "abs_error": r.abs_error,
            "actual_close": r.actual_close,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/performance/{asset}", response_model=dict)
def model_performance(
    asset: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_active_user),
):
    """
    Compute live accuracy metrics from stored predictions that have been verified
    (i.e. where actual_close has been filled in by the background job).
    """
    asset = _validate_asset(asset)

    # Only the columns needed: loading full rows gets slow as the history grows.
    verified = (
        db.query(
            Prediction.model_key,
            Prediction.predicted_close,
            Prediction.actual_close,
            Prediction.was_correct_direction,
        )
        .filter(Prediction.asset == asset, Prediction.actual_close.isnot(None))
        .all()
    )

    if not verified:
        return {
            "asset": asset,
            "message": "No verified predictions yet. Run predictions and wait for the next day's price to be filled in.",
            "total_predictions": 0,
        }

    import numpy as np

    def score(rows) -> dict:
        predicted = np.array([row.predicted_close for row in rows], dtype=float)
        actual = np.array([row.actual_close for row in rows], dtype=float)
        errors = np.abs(predicted - actual)
        correct = sum(1 for row in rows if row.was_correct_direction)
        return {
            "total_predictions": len(rows),
            "mae": round(float(errors.mean()), 4),
            "rmse": round(float(np.sqrt((errors ** 2).mean())), 4),
            "mape": round(float((errors / actual).mean() * 100), 4),
            "directional_accuracy": round(correct / len(rows) * 100, 2),
        }

    grouped: dict = {}
    for row in verified:
        grouped.setdefault(row.model_key or "nhits", []).append(row)

    return {
        "asset": asset,
        **score(verified),
        "correct_directions": sum(1 for row in verified if row.was_correct_direction),
        "by_model": {model_key: score(rows) for model_key, rows in sorted(grouped.items())},
        "computed_at": datetime.utcnow(),
    }
