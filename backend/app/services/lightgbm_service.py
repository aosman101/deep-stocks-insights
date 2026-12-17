"""
Deep Stock Insights - LightGBM Universal Model Service

Trains and serves LightGBM classifier + regressor models for any supported
stock, crypto, or commodity symbol.
"""

import asyncio
import os
import pickle
import logging
import threading
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Dict, Optional, Tuple

import numpy as np
import pandas as pd

from app.config import settings
from app.services.candles import closed_candles

logger = logging.getLogger(__name__)

try:
    from lightgbm import LGBMClassifier, LGBMRegressor, early_stopping
    LIGHTGBM_AVAILABLE = True
except ImportError:
    logger.warning("lightgbm not installed — install with: pip install lightgbm")
    LIGHTGBM_AVAILABLE = False
    LGBMClassifier = None
    LGBMRegressor = None
    early_stopping = None

_model_cache: Dict[str, dict] = {}

SIGNAL_MAP = {0: "SELL", 1: "HOLD", 2: "BUY"}
SIGNAL_TO_INT = {"SELL": 0, "HOLD": 1, "BUY": 2}

# The regressor predicts the next-session *return*. Models saved before this
# (no "target" key) predicted the absolute next close, which a tree model cannot
# extrapolate: once price leaves the training range the forecast is pinned to an
# old price level. Those models are treated as legacy and retrained.
REG_TARGET_RETURN = "return"

# Bump when _build_features changes meaning. A model saved with another version is
# retrained before its next use, because its inputs no longer match its training data.
FEATURE_VERSION = 2


def _build_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy().sort_values("timestamp").reset_index(drop=True)
    c = df["close"].astype(float)
    h = df["high"].astype(float) if "high" in df.columns else c
    lo = df["low"].astype(float) if "low" in df.columns else c
    v = df["volume"].astype(float) if "volume" in df.columns else pd.Series(np.ones(len(c)))

    feat = pd.DataFrame(index=df.index)

    for d in [1, 3, 5, 10, 20]:
        feat[f"ret_{d}d"] = c.pct_change(d)

    for p in [20, 50, 200]:
        sma = c.rolling(p).mean()
        feat[f"sma{p}_ratio"] = (c - sma) / sma.replace(0, np.nan)

    ema12 = c.ewm(span=12, adjust=False).mean()
    ema26 = c.ewm(span=26, adjust=False).mean()
    feat["ema_cross"] = (ema12 - ema26) / ema26.replace(0, np.nan)

    macd = ema12 - ema26
    macd_sig = macd.ewm(span=9, adjust=False).mean()
    feat["macd_hist"] = (macd - macd_sig) / c.replace(0, np.nan)

    delta = c.diff()
    gain = delta.clip(lower=0).ewm(com=13, min_periods=14).mean()
    loss = (-delta.clip(upper=0)).ewm(com=13, min_periods=14).mean()
    feat["rsi"] = 100 - (100 / (1 + gain / loss.replace(0, np.nan)))

    low14 = lo.rolling(14).min()
    high14 = h.rolling(14).max()
    feat["stoch_k"] = 100 * (c - low14) / (high14 - low14).replace(0, np.nan)
    feat["williams_r"] = -100 * (high14 - c) / (high14 - low14).replace(0, np.nan)

    tp = (h + lo + c) / 3
    sma20 = tp.rolling(20).mean()
    mad = tp.rolling(20).apply(lambda x: np.mean(np.abs(x - x.mean())), raw=True)
    feat["cci"] = (tp - sma20) / (0.015 * mad.replace(0, np.nan))

    feat["roc10"] = c.pct_change(10) * 100

    sma20c = c.rolling(20).mean()
    std20 = c.rolling(20).std()
    bb_up = sma20c + 2 * std20
    bb_lo = sma20c - 2 * std20
    feat["bb_pct"] = (c - bb_lo) / (bb_up - bb_lo).replace(0, np.nan)

    tr = pd.concat([h - lo, (h - c.shift()).abs(), (lo - c.shift()).abs()], axis=1).max(axis=1)
    atr14 = tr.ewm(com=13, min_periods=14).mean()
    feat["atr_norm"] = atr14 / c.replace(0, np.nan)

    feat["range_pct"] = (h - lo) / c.replace(0, np.nan)
    feat["vol_chg_1d"] = v.pct_change(1)
    feat["vol_chg_5d"] = v.pct_change(5)
    # Share of the last 20 sessions' volume that traded on up days minus down days.
    # Unlike a running OBV total, it does not depend on where the history starts.
    signed_volume = np.sign(c.diff()).fillna(0) * v
    feat["obv_norm"] = signed_volume.rolling(20).sum() / v.rolling(20).sum().replace(0, np.nan)

    return feat.replace([np.inf, -np.inf], np.nan)


def _build_labels(
    df: pd.DataFrame,
    forward_days: int = 1,
    buy_threshold: float = 0.01,
    sell_threshold: float = -0.01,
) -> Tuple[pd.Series, pd.Series]:
    c = df["close"].astype(float)
    fwd_ret = c.shift(-forward_days) / c - 1
    clf = fwd_ret.apply(
        lambda r: 2 if r > buy_threshold else (0 if r < sell_threshold else 1)
        if pd.notna(r) else np.nan
    )
    # Regress the forward return, not the price level, so the model keeps working
    # when the price moves outside the range it was trained on.
    reg = fwd_ret
    return clf, reg


def is_legacy_model(model: Optional[dict]) -> bool:
    return bool(model) and model.get("target") != REG_TARGET_RETURN


def model_trained_at(model: Optional[dict]) -> Optional[datetime]:
    if not model:
        return None
    trained_at = model.get("trained_at")
    if isinstance(trained_at, datetime):
        return trained_at
    # Older pickles only carry the version string, e.g. "lgbm_AAPL_20260404_1521".
    parts = str(model.get("version") or "").split("_")
    try:
        return datetime.strptime("".join(parts[-2:]), "%Y%m%d%H%M")
    except ValueError:
        return None


def needs_retrain(model: Optional[dict], max_age_days: int) -> bool:
    """True when a saved model is legacy, uses old features, or is older than max_age_days."""
    if not model:
        return False
    if is_legacy_model(model) or model.get("feature_version", 1) != FEATURE_VERSION:
        return True
    if max_age_days <= 0:
        return False
    trained_at = model_trained_at(model)
    return trained_at is None or datetime.utcnow() - trained_at > timedelta(days=max_age_days)


def predicted_close_from_model(model: dict, features: np.ndarray, current_price: float) -> Optional[float]:
    """Next close implied by the regressor. None for legacy price-level models."""
    if is_legacy_model(model):
        return None
    predicted_return = float(model["reg"].predict(features)[0])
    return current_price * (1.0 + predicted_return)


def train_lightgbm(symbol: str, df: pd.DataFrame, save_dir: str = "./models") -> Dict:
    if not LIGHTGBM_AVAILABLE:
        return {"status": "error", "message": "lightgbm not installed"}

    symbol = symbol.upper()
    df = closed_candles(df)
    logger.info(f"[LGBM] Training {symbol} on {len(df)} rows")

    feat_df = _build_features(df)
    clf_labels, reg_labels = _build_labels(df)

    combined = pd.concat([feat_df, clf_labels.rename("clf"), reg_labels.rename("reg")], axis=1)
    combined = combined.replace([np.inf, -np.inf], np.nan).dropna()

    if len(combined) < 60:
        return {"status": "error", "message": f"Insufficient data: {len(combined)} rows after cleaning"}

    X = combined[feat_df.columns].values
    y_clf = combined["clf"].astype(int).values
    y_reg = combined["reg"].values

    split = int(len(X) * 0.8)
    X_tr, X_val = X[:split], X[split:]
    y_clf_tr, y_clf_val = y_clf[:split], y_clf[split:]
    y_reg_tr, y_reg_val = y_reg[:split], y_reg[split:]

    clf = LGBMClassifier(
        objective="multiclass",
        num_class=3,
        n_estimators=400,
        learning_rate=0.05,
        num_leaves=31,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_lambda=0.5,
        importance_type="gain",
        random_state=42,
        n_jobs=settings.ml_threads,
        verbose=-1,
    )
    clf.fit(
        X_tr,
        y_clf_tr,
        eval_set=[(X_val, y_clf_val)],
        eval_metric="multi_logloss",
        callbacks=[early_stopping(30, verbose=False)],
    )

    reg = LGBMRegressor(
        objective="regression",
        n_estimators=400,
        learning_rate=0.05,
        num_leaves=31,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_lambda=0.5,
        importance_type="gain",
        random_state=42,
        n_jobs=settings.ml_threads,
        verbose=-1,
    )
    reg.fit(
        X_tr,
        y_reg_tr,
        eval_set=[(X_val, y_reg_val)],
        eval_metric="l2",
        callbacks=[early_stopping(30, verbose=False)],
    )

    signal_acc = float((clf.predict(X_val) == y_clf_val).mean() * 100)
    reg_val = reg.predict(X_val)
    directional_acc = float(((reg_val > 0) == (y_reg_val > 0)).mean() * 100)
    # MAE in price units on the validation window, so it stays comparable with older runs.
    sorted_close = df.sort_values("timestamp").reset_index(drop=True)["close"].astype(float)
    base_close = sorted_close.loc[combined.index[split:]].values
    reg_mae = float(np.mean(np.abs(reg_val - y_reg_val) * base_close))

    trained_at = datetime.utcnow()
    version = f"lgbm_{symbol}_{trained_at.strftime('%Y%m%d_%H%M')}"
    entry = {
        "clf": clf,
        "reg": reg,
        "features": list(feat_df.columns),
        "version": version,
        "target": REG_TARGET_RETURN,
        "feature_version": FEATURE_VERSION,
        "trained_at": trained_at,
    }

    os.makedirs(save_dir, exist_ok=True)
    tmp_path = os.path.join(save_dir, f"lgbm_{symbol.lower()}.pkl.tmp")
    with open(tmp_path, "wb") as f:
        pickle.dump(entry, f)
    os.replace(tmp_path, os.path.join(save_dir, f"lgbm_{symbol.lower()}.pkl"))

    _model_cache[symbol] = entry

    logger.info(f"[LGBM] {symbol} trained — direction={directional_acc:.1f}%, signal={signal_acc:.1f}%, mae={reg_mae:.2f}")
    return {
        "status": "success",
        "symbol": symbol,
        # Up/down hit rate of the price forecast, and BUY/HOLD/SELL hit rate.
        "directional_accuracy": round(directional_acc, 2),
        "signal_accuracy": round(signal_acc, 2),
        "mae": round(reg_mae, 4),
        "training_samples": split,
        "version": version,
    }


def load_lightgbm(symbol: str, save_dir: str = "./models") -> bool:
    symbol = symbol.upper()
    path = os.path.join(save_dir, f"lgbm_{symbol.lower()}.pkl")
    if not os.path.exists(path):
        return False
    with open(path, "rb") as f:
        entry = pickle.load(f)
    _model_cache[symbol] = entry
    logger.info(f"[LGBM] Loaded {symbol} ({entry['version']})")
    return True


def get_lightgbm_model(symbol: str, save_dir: str = "./models") -> Optional[dict]:
    symbol = symbol.upper()
    if symbol not in _model_cache:
        load_lightgbm(symbol, save_dir)
    return _model_cache.get(symbol)


def predict_lightgbm(symbol: str, df: pd.DataFrame, save_dir: str = "./models") -> Dict:
    symbol = symbol.upper()
    model = get_lightgbm_model(symbol, save_dir)

    if model is None:
        return {
            "symbol": symbol,
            "status": "untrained",
            "message": "Model not trained. Trigger training first.",
        }

    clf = model["clf"]
    feature_names = model["features"]

    feat_df = _build_features(df)
    latest_frame = feat_df[feature_names].replace([np.inf, -np.inf], np.nan)
    latest = latest_frame.iloc[-1:].values

    if np.any(np.isnan(latest)):
        feat_all = latest_frame.dropna()
        medians = feat_all.median().values if not feat_all.empty else np.zeros(len(feature_names))
        latest = np.where(np.isnan(latest), medians, latest)
        latest = np.nan_to_num(latest, nan=0.0, posinf=0.0, neginf=0.0)

    signal_int = int(clf.predict(latest)[0])
    raw_proba = clf.predict_proba(latest)[0]
    probability_map = {int(cls): float(prob) for cls, prob in zip(clf.classes_, raw_proba)}

    signal_probabilities = {
        "SELL": round(probability_map.get(0, 0.0) * 100, 2),
        "HOLD": round(probability_map.get(1, 0.0) * 100, 2),
        "BUY": round(probability_map.get(2, 0.0) * 100, 2),
    }

    signal = SIGNAL_MAP[signal_int]
    confidence = signal_probabilities[signal]

    current_price = float(df["close"].iloc[-1])
    predicted_price = predicted_close_from_model(model, latest, current_price)
    legacy = predicted_price is None
    if legacy:
        # A legacy price-level regressor cannot be trusted; report no move and let
        # the caller retrain. The classifier still works on scale-free features.
        predicted_price = current_price
    change_pct = (predicted_price - current_price) / current_price * 100 if current_price else 0.0

    imp = clf.feature_importances_
    top5 = sorted(zip(feature_names, imp), key=lambda item: -item[1])[:5]

    return {
        "symbol": symbol,
        "status": "ok",
        "signal": signal,
        "confidence": round(confidence, 2),
        "predicted_price": round(predicted_price, 4),
        "current_price": round(current_price, 4),
        "predicted_change_pct": round(change_pct, 4),
        "signal_probabilities": signal_probabilities,
        "probabilities": {
            "sell": signal_probabilities["SELL"],
            "hold": signal_probabilities["HOLD"],
            "buy": signal_probabilities["BUY"],
        },
        "top_features": [{"feature": k, "importance": round(float(v), 4)} for k, v in top5],
        "model_version": model["version"],
        "legacy_model": legacy,
    }


# ─── Freshness ────────────────────────────────────────────────

# Plain thread locks: callers run on several event loops (the server's and the workers').
_train_locks: Dict[str, threading.Lock] = defaultdict(threading.Lock)
MIN_TRAIN_ROWS = 300  # SMA200 warm-up plus enough rows to fit and validate


async def ensure_fresh_lightgbm(
    symbol: str,
    df: Optional[pd.DataFrame] = None,
    *,
    train_if_missing: bool = False,
) -> Dict:
    """
    Retrain the symbol's LightGBM model when it is legacy (price-level target) or
    older than LIGHTGBM_MAX_MODEL_AGE_DAYS. Training runs in a worker thread and
    takes a few seconds; one symbol never trains twice at the same time.

    Returns {"status": "fresh" | "retrained" | "untrained" | "error", ...}. Never raises.
    """
    symbol = symbol.upper()
    max_age = settings.LIGHTGBM_MAX_MODEL_AGE_DAYS
    model = get_lightgbm_model(symbol, settings.MODEL_SAVE_PATH)
    if model is None and not train_if_missing:
        return {"status": "untrained"}
    if model is not None and not needs_retrain(model, max_age):
        return {"status": "fresh", "version": model.get("version")}

    try:
        if df is None or len(df) < MIN_TRAIN_ROWS:
            from app.services.market_service import get_historical_data

            df = await get_historical_data(symbol, period="2y")
        if df is None or len(df) < MIN_TRAIN_ROWS:
            return {"status": "error", "message": f"Not enough history to train {symbol}"}
        return await asyncio.to_thread(_retrain_once, symbol, df, max_age)
    except Exception as exc:  # a failed refresh must not break the prediction
        logger.warning(f"[LGBM] Refresh failed for {symbol}: {exc}")
        return {"status": "error", "message": str(exc)}


def _retrain_once(symbol: str, df: pd.DataFrame, max_age: int) -> Dict:
    with _train_locks[symbol]:
        # Another caller may have finished the same retrain while this one waited.
        model = get_lightgbm_model(symbol, settings.MODEL_SAVE_PATH)
        if model is not None and not needs_retrain(model, max_age):
            return {"status": "fresh", "version": model.get("version")}
        reason = "legacy" if is_legacy_model(model) else ("stale" if model else "missing")
        result = train_lightgbm(symbol, df, settings.MODEL_SAVE_PATH)
    if result.get("status") != "success":
        return {"status": "error", "message": result.get("message")}
    logger.info(f"[LGBM] {symbol} retrained ({reason}) → {result.get('version')}")
    return {"status": "retrained", "reason": reason, "version": result.get("version")}
