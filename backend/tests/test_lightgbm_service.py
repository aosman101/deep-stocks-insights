import asyncio
import pickle
from datetime import datetime, timedelta

import numpy as np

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
    fresh = {"target": "return", "trained_at": datetime.utcnow()}
    old = {"target": "return", "trained_at": datetime.utcnow() - timedelta(days=10)}
    assert not lgbm.needs_retrain(fresh, 7)
    assert lgbm.needs_retrain(old, 7)
    assert not lgbm.needs_retrain(old, 0)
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
