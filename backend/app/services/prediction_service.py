"""
Deep Stock Insights - Prediction Service

Shared orchestration layer for:
  - N-HiTS
  - TFT
  - LightGBM
  - Statistical analytics
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from datetime import datetime
from typing import Dict, Optional

import numpy as np
import pandas as pd

from app.config import settings
from app.ml.preprocessing import PreprocessorSchemaError, StockPreprocessor
from app.services.asset_registry import has_nhits, has_tft
from app.services.candles import closed_candles
from app.services.indicators_service import compute_indicators, ema, line_of_best_fit, sma
from app.services.market_service import get_historical_data
from app.services.model_output_service import (
    Z_90,
    apply_plausibility_guard,
    build_model_response,
    build_prediction_item,
    build_risk_summary,
    daily_volatility_pct,
    direction_confidence,
    forecast_range,
    forecast_volatility_pct,
    get_model_label,
)
from app.services.prediction_record_service import new_prediction_run_id
from app.services.risk_service import compute_risk_levels

logger = logging.getLogger(__name__)

_preprocessors: Dict[str, StockPreprocessor] = {}
_sequence_input_cache: Dict[str, tuple[float, np.ndarray]] = {}
SEQUENCE_INPUT_CACHE_TTL_SECONDS = 900

ENSEMBLE_BASE_WEIGHTS = {
    "nhits": 1.15,
    "tft": 1.0,
    "lightgbm": 0.9,
}


def preprocessor_path(asset: str, model_key: str) -> str:
    """Each sequence model has its own scalers, so training one never disturbs the other."""
    return os.path.join(settings.MODEL_SAVE_PATH, f"preprocessor_{model_key.lower()}_{asset.lower()}.pkl")


def legacy_preprocessor_path(asset: str) -> str:
    return os.path.join(settings.MODEL_SAVE_PATH, f"preprocessor_{asset.lower()}.pkl")


def get_preprocessor(asset: str, model_key: str = "nhits") -> StockPreprocessor:
    asset = asset.upper()
    key = f"{asset}:{model_key.lower()}"
    if key not in _preprocessors:
        proc = StockPreprocessor(lookback=settings.MODEL_LOOKBACK_WINDOW)
        proc.load_error = None
        path = preprocessor_path(asset, model_key)
        if os.path.exists(path):
            try:
                proc.load(path)
            except PreprocessorSchemaError as exc:
                proc.load_error = str(exc)
        elif os.path.exists(legacy_preprocessor_path(asset)):
            proc.load_error = (
                "the saved model predates the v3 return-based pipeline and must be retrained"
            )
        _preprocessors[key] = proc
    return _preprocessors[key]


def _sequence_input_cache_key(asset: str, model_key: str, df: pd.DataFrame) -> Optional[str]:
    if df.empty or "timestamp" not in df.columns:
        return None
    latest_ts = pd.to_datetime(df["timestamp"].iloc[-1]).strftime("%Y-%m-%dT%H:%M:%S")
    return f"{asset.upper()}:{model_key}:{len(df)}:{latest_ts}"


def _get_cached_sequence_inputs(cache_key: Optional[str]) -> Optional[np.ndarray]:
    if not cache_key:
        return None
    entry = _sequence_input_cache.get(cache_key)
    if entry and entry[0] > time.monotonic():
        return entry[1]
    return None


def _set_cached_sequence_inputs(cache_key: Optional[str], X: np.ndarray):
    if not cache_key:
        return
    now = time.monotonic()
    for stale in [k for k, entry in list(_sequence_input_cache.items()) if entry[0] <= now]:
        _sequence_input_cache.pop(stale, None)
    _sequence_input_cache[cache_key] = (time.monotonic() + SEQUENCE_INPUT_CACHE_TTL_SECONDS, X)


def generate_signal(
    current_price: float,
    predicted_price: float,
    mae: float,
    threshold_multiplier: float = 1.5,
) -> tuple[str, float, float]:
    threshold = threshold_multiplier * mae
    change = predicted_price - current_price
    change_pct = (change / current_price) * 100 if current_price else 0

    if change > threshold:
        signal = "BUY"
        strength = min(change / (3 * threshold), 1.0)
    elif change < -threshold:
        signal = "SELL"
        strength = min(abs(change) / (3 * threshold), 1.0)
    else:
        signal = "HOLD"
        strength = 1.0 - (abs(change) / threshold) if threshold else 0.5

    return signal, round(strength, 4), round(change_pct, 4)


def _supports_sequence_model(asset: str, model_key: str) -> bool:
    if model_key == "nhits":
        return has_nhits(asset)
    if model_key == "tft":
        return has_tft(asset)
    return False


def _sequence_module(model_key: str):
    if model_key == "nhits":
        from app.ml import nhits_model as module
    elif model_key == "tft":
        from app.ml import tft_model as module
    else:
        raise ValueError(f"Unsupported sequence model: {model_key}")
    return module


def _get_sequence_model(asset: str, model_key: str, n_features: int):
    return _sequence_module(model_key).get_model(asset, n_features=n_features)


def _sequence_model_note(model_key: str, lower: Optional[float], upper: Optional[float]) -> str:
    label = get_model_label(model_key)
    price_range = (
        f"90% range from recent volatility and model uncertainty: [{lower:.2f}, {upper:.2f}]. "
        if lower is not None and upper is not None
        else ""
    )
    return (
        f"{label} prediction using {settings.MODEL_LOOKBACK_WINDOW}-day window. {price_range}"
        "Use predictions as one of many tools in your research."
    )


def _expected_volatility(asset: str, df: pd.DataFrame) -> Optional[float]:
    """Volatility for price ranges: the pooled model, or a simple average when history is short."""
    from app.services.volatility_service import daily_volatility_forecast_pct

    return daily_volatility_forecast_pct(asset, df) or forecast_volatility_pct(df)


def _compute_mae(df: pd.DataFrame) -> float:
    recent_close = df["close"].values[-10:]
    recent_ema = float(pd.Series(recent_close).ewm(span=3).mean().iloc[-1])
    return float(np.mean(np.abs(recent_close - recent_ema)))


def _build_risk(asset: str, current_price: float, signal: str, df: pd.DataFrame):
    indicators = compute_indicators(df)
    atr = indicators.get("atr_14")
    levels = compute_risk_levels(asset, current_price, signal, atr)
    return build_risk_summary(levels)


def _input_window_end(df: pd.DataFrame) -> Optional[datetime]:
    if df.empty or "timestamp" not in df.columns:
        return None
    value = pd.to_datetime(df["timestamp"].iloc[-1]).to_pydatetime()
    return value.replace(tzinfo=None) if value.tzinfo else value


async def _ensure_sequence_model_ready(asset: str, model_key: str, df: pd.DataFrame):
    proc = get_preprocessor(asset, model_key)
    label = get_model_label(model_key)
    retrain_hint = f"Queue /api/admin/train/{asset}?model_key={model_key}."

    if not proc.fitted:
        if getattr(proc, "load_error", None):
            return None, None, None, f"{label} for {asset} needs retraining: {proc.load_error}. {retrain_hint}"
        return None, None, None, f"{label} is not trained for {asset}. {retrain_hint}"

    model = _get_sequence_model(asset, model_key, n_features=len(proc.feature_names))
    if not model.is_trained:
        return None, None, None, f"{label} weights for {asset} are missing or do not match. {retrain_hint}"

    cache_key = _sequence_input_cache_key(asset, model_key, df)
    cached_X = _get_cached_sequence_inputs(cache_key)
    if cached_X is not None:
        return proc, model, cached_X, None

    try:
        X = proc.transform(df)
    except ValueError as exc:
        return None, None, None, str(exc)

    _set_cached_sequence_inputs(cache_key, X)
    return proc, model, X, None


def _scale_sequence_predictions(
    *,
    asset: str,
    model_key: str,
    model_version: str,
    current_price: float,
    predicted_close_1d: float,
    predicted_volume: Optional[float],
    mc_close_lower_1d: float,
    mc_close_upper_1d: float,
    mae_approx: float,
    horizons: list[str],
    daily_vol_pct: Optional[float] = None,
    forecast_vol_pct: Optional[float] = None,
) -> tuple[list[Dict], Dict[str, Dict], Dict[str, float]]:
    delta_1d = predicted_close_1d - current_price
    # MC dropout only measures how unsure the network is about its own output, which
    # is far smaller than how much the market moves. The range needs both.
    model_sd_pct = abs(mc_close_upper_1d - mc_close_lower_1d) / (2 * Z_90) / current_price * 100
    confidence = direction_confidence(delta_1d / current_price * 100, forecast_vol_pct, model_sd_pct)
    predictions: list[Dict] = []
    by_horizon: Dict[str, Dict] = {}

    for horizon, days in (("1d", 1), ("3d", 3), ("7d", 7)):
        if horizon not in horizons:
            continue

        pred_close = current_price + delta_1d * np.sqrt(days)
        mc_lower_h, mc_upper_h = forecast_range(
            pred_close, current_price, forecast_vol_pct, days=days, model_sd_pct=model_sd_pct
        )
        signal, strength, change_pct = generate_signal(current_price, pred_close, mae_approx)

        item = build_prediction_item(
            asset=asset,
            model_key=model_key,
            prediction_type="actual",
            predicted_close=pred_close,
            predicted_open=None,
            predicted_volume=predicted_volume,
            predicted_change_pct=change_pct,
            confidence=confidence,
            current_price=current_price,
            horizon=horizon,
            signal=signal,
            signal_strength=strength,
            model_version=model_version,
            mae_at_time=mae_approx,
            mc_lower=mc_lower_h,
            mc_upper=mc_upper_h,
            notes=_sequence_model_note(model_key, mc_lower_h, mc_upper_h),
            created_at=datetime.utcnow(),
        )
        apply_plausibility_guard(item, daily_vol_pct)
        predictions.append(item)
        by_horizon[horizon] = item

    primary = by_horizon.get("1d") or predictions[0]
    uncertainty = {
        "lower": primary.get("mc_lower"),
        "median": primary.get("predicted_close"),
        "upper": primary.get("mc_upper"),
    }
    return predictions, by_horizon, uncertainty


async def run_sequence_prediction(
    asset: str,
    horizon: str = "1d",
    model_key: str = "nhits",
    df: Optional[pd.DataFrame] = None,
) -> Dict:
    return await _run_sequence(asset, model_key, [horizon], df)


async def _run_sequence(
    asset: str,
    model_key: str,
    horizons: list[str],
    df: Optional[pd.DataFrame] = None,
) -> Dict:
    asset = asset.upper()
    model_key = model_key.lower()

    if not _supports_sequence_model(asset, model_key):
        return build_model_response(
            asset=asset,
            model_key=model_key,
            status="unsupported",
            message=f"{get_model_label(model_key)} is available only for featured assets.",
        )

    df = df if df is not None else await get_historical_data(asset, period="2y")
    if df.empty or len(df) < settings.MODEL_LOOKBACK_WINDOW + 10:
        return build_model_response(
            asset=asset,
            model_key=model_key,
            status="error",
            message=f"Insufficient data for {asset} {get_model_label(model_key)} prediction",
        )

    proc, model, X, error = await _ensure_sequence_model_ready(asset, model_key, df)
    if error:
        return build_model_response(
            asset=asset,
            model_key=model_key,
            status="untrained",
            current_price=float(df["close"].iloc[-1]) if not df.empty else None,
            message=error,
        )

    current_price = float(df["close"].iloc[-1])
    scaled_pred = model.predict(X)
    predicted_close_1d = proc.predicted_close(scaled_pred, current_price)
    predicted_volume = proc.predicted_volume(scaled_pred, df)

    mc_mean, mc_lower, mc_upper = model.mc_dropout_predict(X, n_samples=50)
    del mc_mean
    mc_close_lower_1d = proc.predicted_close(mc_lower, current_price)
    mc_close_upper_1d = proc.predicted_close(mc_upper, current_price)
    mae_approx = _compute_mae(df)

    predictions, _, uncertainty = _scale_sequence_predictions(
        asset=asset,
        model_key=model_key,
        model_version=model.version,
        current_price=current_price,
        predicted_close_1d=predicted_close_1d,
        predicted_volume=predicted_volume,
        mc_close_lower_1d=mc_close_lower_1d,
        mc_close_upper_1d=mc_close_upper_1d,
        mae_approx=mae_approx,
        horizons=horizons,
        daily_vol_pct=daily_volatility_pct(df),
        forecast_vol_pct=_expected_volatility(asset, df),
    )

    primary = predictions[0]
    response = build_model_response(
        asset=asset,
        model_key=model_key,
        status="ok",
        current_price=current_price,
        prediction=primary,
        predictions=predictions,
        model_version=model.version,
        prediction_type="actual",
        risk=_build_risk(asset, current_price, primary.get("signal", "HOLD"), df),
        uncertainty=uncertainty,
        notes=primary.get("notes"),
    )
    response["run_id"] = new_prediction_run_id(model_key)
    response["input_window_end"] = _input_window_end(df)
    return response


async def run_multi_horizon_prediction(
    asset: str,
    model_key: str = "nhits",
    df: Optional[pd.DataFrame] = None,
) -> Dict:
    return await _run_sequence(asset, model_key, ["1d", "3d", "7d"], df)


async def run_lightgbm_model_prediction(
    asset: str,
    auto_train: bool = False,
    df: Optional[pd.DataFrame] = None,
) -> Dict:
    asset = asset.upper()
    df = df if df is not None else await get_historical_data(asset, period="2y")
    if df.empty:
        return build_model_response(
            asset=asset,
            model_key="lightgbm",
            status="error",
            message=f"No data found for {asset}",
        )

    from app.services.lightgbm_service import ensure_fresh_lightgbm, predict_lightgbm

    await ensure_fresh_lightgbm(asset, df, train_if_missing=auto_train)
    result = await asyncio.to_thread(predict_lightgbm, asset, df, settings.MODEL_SAVE_PATH)

    current_price = float(df["close"].iloc[-1])
    if result.get("status") != "ok":
        return build_model_response(
            asset=asset,
            model_key="lightgbm",
            status=result.get("status", "error"),
            current_price=current_price,
            model_version=result.get("model_version"),
            message=result.get("message", "LightGBM prediction is unavailable."),
        )

    lower, upper = forecast_range(result["predicted_price"], current_price, _expected_volatility(asset, df))
    prediction = build_prediction_item(
        asset=asset,
        model_key="lightgbm",
        prediction_type="actual",
        predicted_close=result["predicted_price"],
        predicted_open=None,
        predicted_volume=None,
        predicted_change_pct=result.get("predicted_change_pct"),
        confidence=result.get("confidence"),
        current_price=result.get("current_price", current_price),
        horizon="1d",
        signal=result.get("signal"),
        signal_strength=min(max((result.get("confidence", 0.0) / 100), 0.0), 1.0),
        model_version=result.get("model_version"),
        mc_lower=lower,
        mc_upper=upper,
        notes="LightGBM next-close forecast with directional class probabilities and feature importance.",
        created_at=datetime.utcnow(),
    )
    apply_plausibility_guard(prediction, daily_volatility_pct(df))

    risk = _build_risk(asset, current_price, prediction.get("signal", "HOLD"), df)
    response = build_model_response(
        asset=asset,
        model_key="lightgbm",
        status="ok",
        current_price=current_price,
        prediction=prediction,
        predictions=[prediction],
        model_version=result.get("model_version"),
        prediction_type="actual",
        risk=risk,
        uncertainty={"lower": lower, "median": result["predicted_price"], "upper": upper},
        probabilities=result.get("signal_probabilities"),
        feature_importance=result.get("top_features"),
        notes=prediction.get("notes"),
    )
    response["run_id"] = new_prediction_run_id("lightgbm")
    response["input_window_end"] = _input_window_end(df)
    return response


async def run_ensemble_prediction(
    asset: str,
    df: Optional[pd.DataFrame] = None,
    components: Optional[Dict[str, Dict]] = None,
) -> Dict:
    """
    Confidence-weighted blend of the available models. Pass `components`
    ({model_key: response}) to reuse predictions that were already made in the same
    refresh; only the missing models are run.
    """
    asset = asset.upper()
    df = df if df is not None else await get_historical_data(asset, period="2y")
    if df.empty:
        return build_model_response(
            asset=asset,
            model_key="ensemble",
            status="error",
            message=f"No data found for {asset}",
        )

    done = components or {}
    candidate_payloads: list[Dict] = []
    for sequence_key, supported in (("nhits", has_nhits(asset)), ("tft", has_tft(asset))):
        if supported:
            candidate_payloads.append(
                done.get(sequence_key) or await run_sequence_prediction(asset, model_key=sequence_key, df=df)
            )
    candidate_payloads.append(
        done.get("lightgbm") or await run_lightgbm_model_prediction(asset, auto_train=False, df=df)
    )

    usable = [payload for payload in candidate_payloads if payload.get("status") == "ok" and payload.get("prediction")]
    if not usable:
        return build_model_response(
            asset=asset,
            model_key="ensemble",
            status="error",
            current_price=float(df["close"].iloc[-1]),
            message=f"No model predictions are currently available for {asset}.",
        )

    current_price = float(df["close"].iloc[-1])
    weighted_predictions = []
    components = []
    for payload in usable:
        prediction = payload["prediction"]
        model_key = payload["model_key"]
        base_weight = ENSEMBLE_BASE_WEIGHTS.get(model_key, 1.0)
        confidence_weight = max(float(prediction.get("confidence") or 50.0) / 100.0, 0.25)
        weight = base_weight * confidence_weight
        predicted_close = float(prediction["predicted_close"])
        weighted_predictions.append((predicted_close, weight))
        components.append(
            {
                "model_key": model_key,
                "predicted_close": predicted_close,
                "confidence": prediction.get("confidence"),
                "signal": prediction.get("signal"),
                "weight": round(weight, 4),
            }
        )

    total_weight = sum(weight for _, weight in weighted_predictions) or 1.0
    predicted_close = sum(price * weight for price, weight in weighted_predictions) / total_weight
    disagreement_pct = float(np.std([price for price, _ in weighted_predictions]) / max(current_price, 1e-8) * 100)
    component_conf = float(np.mean([float(component.get("confidence") or 50.0) for component in components]))
    confidence = max(15.0, min(95.0, component_conf - disagreement_pct * 4))

    mae_candidates = [payload.get("mae_at_time") for payload in usable if payload.get("mae_at_time") is not None]
    mae_approx = float(np.mean(mae_candidates)) if mae_candidates else _compute_mae(df)
    signal, strength, change_pct = generate_signal(current_price, predicted_close, mae_approx)
    lower, upper = forecast_range(
        predicted_close, current_price, _expected_volatility(asset, df), model_sd_pct=disagreement_pct
    )
    uncertainty = {"lower": lower, "median": predicted_close, "upper": upper}
    notes = (
        "Confidence-weighted ensemble of "
        + ", ".join(component["model_key"] for component in components)
        + f". Model disagreement: {disagreement_pct:.2f}%."
    )
    prediction = build_prediction_item(
        asset=asset,
        model_key="ensemble",
        prediction_type="actual",
        predicted_close=predicted_close,
        predicted_open=None,
        predicted_volume=None,
        predicted_change_pct=change_pct,
        confidence=confidence,
        current_price=current_price,
        horizon="1d",
        signal=signal,
        signal_strength=strength,
        model_version="ensemble:" + "+".join(component["model_key"] for component in components),
        mae_at_time=mae_approx,
        mc_lower=uncertainty["lower"],
        mc_upper=uncertainty["upper"],
        notes=notes,
        created_at=datetime.utcnow(),
    )
    response = build_model_response(
        asset=asset,
        model_key="ensemble",
        status="ok",
        current_price=current_price,
        prediction=prediction,
        predictions=[prediction],
        model_version=prediction["model_version"],
        prediction_type="actual",
        risk=_build_risk(asset, current_price, signal, df),
        uncertainty=uncertainty,
        notes=notes,
    )
    response["components"] = components
    response["disagreement_pct"] = round(disagreement_pct, 4)
    response["run_id"] = new_prediction_run_id("ensemble")
    response["input_window_end"] = _input_window_end(df)
    return response


async def run_analytics_prediction(asset: str) -> Dict:
    asset = asset.upper()
    df = await get_historical_data(asset, period="1y")
    if df.empty or len(df) < 30:
        return {"error": f"Insufficient data for {asset} analytics prediction"}

    close = df["close"].astype(float)
    current_price = float(close.iloc[-1])

    sma20 = sma(close, 20)
    sma50 = sma(close, min(50, len(close)))
    sma_slope = float((sma20.iloc[-1] - sma20.iloc[-5]) / 5) if len(sma20) >= 5 else 0
    sma_forecast = current_price + sma_slope

    ema12 = ema(close, 12)
    ema26 = ema(close, 26)
    ema_momentum = float(ema12.iloc[-1] - ema26.iloc[-1])
    ema_forecast = current_price + ema_momentum * 0.5

    window = min(50, len(close))
    lobf_slope, lobf_r2, lobf_next = line_of_best_fit(close, window)
    del lobf_slope, lobf_r2
    lobf_forecast = float(lobf_next) if lobf_next else current_price

    alpha, beta = 0.3, 0.1
    level = float(close.iloc[0])
    trend = 0.0
    for price in close.iloc[1:]:
        prev_level = level
        level = alpha * float(price) + (1 - alpha) * (level + trend)
        trend = beta * (level - prev_level) + (1 - beta) * trend
    ets_forecast = level + trend

    forecasts = [f for f in [sma_forecast, ema_forecast, lobf_forecast, ets_forecast] if f > 0]
    ensemble_forecast = float(np.mean(forecasts))
    ensemble_change_pct = ((ensemble_forecast - current_price) / current_price) * 100

    if ensemble_change_pct > 1.0:
        ensemble_signal = "BUY"
        confidence = min(50 + ensemble_change_pct * 5, 85)
    elif ensemble_change_pct < -1.0:
        ensemble_signal = "SELL"
        confidence = min(50 + abs(ensemble_change_pct) * 5, 85)
    else:
        ensemble_signal = "HOLD"
        confidence = 60 - abs(ensemble_change_pct) * 5

    returns = np.log(close).diff().dropna()
    mu = float(returns.mean())
    sigma = float(returns.std())
    n_sims = 1000
    n_steps = 5

    rng = np.random.default_rng(42)
    simulated = current_price * np.exp(np.cumsum(rng.normal(mu, sigma, (n_sims, n_steps)), axis=1))
    final_prices = simulated[:, -1]
    mc_mean = float(final_prices.mean())
    mc_lower_5 = float(np.percentile(final_prices, 5))
    mc_upper_95 = float(np.percentile(final_prices, 95))
    mc_prob_up = float((final_prices > current_price).mean() * 100)

    return {
        "asset": asset,
        "current_price": round(current_price, 4),
        "sma_forecast": round(sma_forecast, 4),
        "ema_forecast": round(ema_forecast, 4),
        "lobf_forecast": round(lobf_forecast, 4),
        "arima_like_forecast": round(ets_forecast, 4),
        "ensemble_forecast": round(ensemble_forecast, 4),
        "ensemble_change_pct": round(ensemble_change_pct, 4),
        "ensemble_signal": ensemble_signal,
        "ensemble_confidence": round(confidence, 2),
        "mc_mean": round(mc_mean, 4),
        "mc_lower_5": round(mc_lower_5, 4),
        "mc_upper_95": round(mc_upper_95, 4),
        "mc_probability_up": round(mc_prob_up, 2),
        "generated_at": datetime.utcnow(),
    }


async def train_model(
    asset: str,
    period: str = "2y",
    epochs: Optional[int] = None,
    model_key: str = "nhits",
) -> Dict:
    asset = asset.upper()
    model_key = model_key.lower()
    epochs = epochs or settings.MODEL_EPOCHS

    logger.info(
        f"[{asset}] Starting {get_model_label(model_key)} training pipeline "
        f"(period={period}, epochs={epochs})"
    )

    try:
        df = closed_candles(await get_historical_data(asset, period=period))
        if df.empty or len(df) < settings.MODEL_LOOKBACK_WINDOW + 50:
            return {
                "asset": asset,
                "status": "error",
                "model_key": model_key,
                "message": f"Insufficient historical data for {asset} ({len(df)} rows)",
            }

        module = _sequence_module(model_key)
        proc = StockPreprocessor(lookback=settings.MODEL_LOOKBACK_WINDOW)
        proc.load_error = None

        def fit():
            # A separate instance, so the live model keeps serving while this one trains.
            X_train, y_train, X_val, y_val = proc.fit_transform(df)
            model = module.create_model(asset, n_features=len(proc.feature_names))
            outcome = model.train(X_train, y_train, X_val, y_val, epochs=epochs)
            # Save the scalers only once the weights that match them are saved.
            proc.save(preprocessor_path(asset, model_key))
            return model, outcome

        model, result = await asyncio.to_thread(fit)
        module.set_model(asset, model)
        _preprocessors[f"{asset}:{model_key}"] = proc
        _sequence_input_cache.clear()

        return {
            "asset": asset,
            "status": "success",
            "message": f"{get_model_label(model_key)} model trained successfully for {asset}",
            "model_key": model_key,
            **result,
        }
    except Exception as exc:
        logger.error(f"[{asset}] Training failed: {exc}", exc_info=True)
        return {"asset": asset, "status": "error", "model_key": model_key, "message": str(exc)}


async def train_any_model(
    asset: str,
    period: str = "2y",
    epochs: Optional[int] = None,
    model_key: str = "nhits",
) -> Dict:
    model_key = model_key.lower()
    if model_key in {"nhits", "tft"}:
        return await train_model(asset, period=period, epochs=epochs, model_key=model_key)

    if model_key == "lightgbm":
        from app.services.lightgbm_service import train_lightgbm

        asset = asset.upper()
        df = await get_historical_data(asset, period=period)
        if df.empty or len(df) < 80:
            return {
                "asset": asset,
                "model_key": model_key,
                "status": "error",
                "message": f"Insufficient historical data for {asset} ({len(df)} rows)",
            }
        result = await asyncio.to_thread(train_lightgbm, asset, df, settings.MODEL_SAVE_PATH)
        result["asset"] = asset
        result["model_key"] = model_key
        result["model_version"] = result.get("version")
        return result

    return {
        "asset": asset.upper(),
        "model_key": model_key,
        "status": "error",
        "message": f"Unsupported model_key: {model_key}",
    }
