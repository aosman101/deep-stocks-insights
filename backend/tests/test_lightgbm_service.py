import asyncio
import pickle
from datetime import datetime, timedelta

import numpy as np
import pytest

from app.services import lightgbm_service as lgbm
from tests.conftest import make_ohlcv


def _clear_cache():
    lgbm._model_cache.clear()


def test_forecast_stays_sane_after_price_leaves_training_range(model_dir):
    """The old price-level regressor pinned forecasts to the training range."""
    _clear_cache()
    train = make_ohlcv(500, start=100.0)
    assert lgbm.train_lightgbm("TEST", train, model_dir)["status"] == "success"

    # Same dynamics, but the price is now ~4x anything seen in training.
    later = make_ohlcv(500, start=100.0, seed=11)
    later[["open", "high", "low", "close"]] *= 4 * train["close"].max() / later["close"].iloc[-1]
    result = lgbm.predict_lightgbm("TEST", later, model_dir)

    assert result["status"] == "ok"
    assert result["legacy_model"] is False
    assert abs(result["predicted_change_pct"]) < 10


def test_saved_model_records_return_target(model_dir):
    _clear_cache()
    lgbm.train_lightgbm("TEST", make_ohlcv(400), model_dir)
    with open(f"{model_dir}/lgbm_test.pkl", "rb") as handle:
        saved = pickle.load(handle)
    assert saved["target"] == lgbm.REG_TARGET_RETURN
    assert isinstance(saved["trained_at"], datetime)


def test_legacy_model_is_detected_and_not_trusted_for_price(model_dir):
    _clear_cache()
    lgbm.train_lightgbm("TEST", make_ohlcv(400), model_dir)
    legacy = dict(lgbm._model_cache["TEST"])
    legacy.pop("target")
    legacy.pop("trained_at")
    legacy["version"] = "lgbm_TEST_20260404_1521"
    lgbm._model_cache["TEST"] = legacy

    assert lgbm.is_legacy_model(legacy)
    assert lgbm.needs_retrain(legacy, max_age_days=7)
    result = lgbm.predict_lightgbm("TEST", make_ohlcv(400), model_dir)
    assert result["legacy_model"] is True
    assert result["predicted_change_pct"] == 0


def test_needs_retrain_by_age():
    current = {"target": "return", "feature_version": lgbm.FEATURE_VERSION}
    fresh = {**current, "trained_at": datetime.utcnow()}
    old = {**current, "trained_at": datetime.utcnow() - timedelta(days=10)}
    assert not lgbm.needs_retrain(fresh, 7)
    assert lgbm.needs_retrain(old, 7)
    assert not lgbm.needs_retrain(old, 0)
    # A model whose features were computed differently is retrained whatever its age.
    assert lgbm.needs_retrain({"target": "return", "trained_at": datetime.utcnow()}, 7)


def test_features_do_not_depend_on_history_length_or_price_scale():
    df = make_ohlcv(700)
    full = lgbm._build_features(df).iloc[-1]
    recent = lgbm._build_features(df.iloc[-400:]).iloc[-1]
    scaled = df.copy()
    scaled[["open", "high", "low", "close"]] *= 1000
    rescaled = lgbm._build_features(scaled).iloc[-1]
    for name in ("obv_norm", "macd_hist"):
        assert full[name] == pytest.approx(recent[name], rel=1e-3, abs=1e-6)
        assert full[name] == pytest.approx(rescaled[name], rel=1e-6)
    assert lgbm.model_trained_at({"version": "lgbm_AAPL_20260404_1521"}) == datetime(2026, 4, 4, 15, 21)


def test_ensure_fresh_retrains_legacy_model(model_dir):
    _clear_cache()
    df = make_ohlcv(500)
    lgbm.train_lightgbm("TEST", df, model_dir)
    lgbm._model_cache["TEST"].pop("target")

    outcome = asyncio.run(lgbm.ensure_fresh_lightgbm("TEST", df))
    assert outcome["status"] == "retrained"
    assert outcome["reason"] == "legacy"
    assert not lgbm.is_legacy_model(lgbm._model_cache["TEST"])
    assert asyncio.run(lgbm.ensure_fresh_lightgbm("TEST", df))["status"] == "fresh"


def test_ensure_fresh_leaves_missing_models_alone_unless_asked(model_dir):
    _clear_cache()
    assert asyncio.run(lgbm.ensure_fresh_lightgbm("NOPE", make_ohlcv(400)))["status"] == "untrained"
