import pickle

import numpy as np
import pytest

from app.ml.preprocessing import (
    ENHANCED_FEATURES,
    SCHEMA_VERSION,
    PreprocessorSchemaError,
    StockPreprocessor,
)
from app.services.model_output_service import (
    apply_plausibility_guard,
    daily_volatility_pct,
    plausible_move_limit_pct,
)
from tests.conftest import make_ohlcv


def test_features_are_scale_free():
    """Multiplying every price by 10 must not change the model inputs."""
    df = make_ohlcv(400)
    proc = StockPreprocessor(lookback=50)
    proc.fit_transform(df)
    scaled = df.copy()
    scaled[["open", "high", "low", "close"]] *= 10
    np.testing.assert_allclose(proc.transform(df), proc.transform(scaled), atol=1e-6)


def test_targets_are_next_session_returns():
    df = make_ohlcv(400)
    proc = StockPreprocessor(lookback=50)
    _, y_train, _, _ = proc.fit_transform(df)
    returns = proc.inverse_transform_targets(y_train)[:, 0]
    assert np.abs(returns).max() < 0.2   # daily returns, not price levels
    assert len(ENHANCED_FEATURES) == proc.feature_scaler.n_features_in_


def test_predicted_close_preserves_sign():
    df = make_ohlcv(400)
    proc = StockPreprocessor(lookback=50)
    proc.fit_transform(df)
    up = proc.target_scaler.transform([[0.01, 1.0]])
    down = proc.target_scaler.transform([[-0.01, 1.0]])
    assert proc.predicted_close(up, 100.0) == pytest.approx(101.0)
    assert proc.predicted_close(down, 100.0) == pytest.approx(99.0)
    assert up[0, 0] > 0 > down[0, 0]   # sign survives scaling (no centring)


def test_save_load_round_trip_and_legacy_refusal(tmp_path):
    proc = StockPreprocessor(lookback=50)
    proc.fit_transform(make_ohlcv(400))
    path = tmp_path / "preprocessor_nhits_test.pkl"
    proc.save(str(path))
    loaded = StockPreprocessor(lookback=50)
    loaded.load(str(path))
    assert loaded.fitted and loaded.feature_names == proc.feature_names

    legacy = tmp_path / "preprocessor_test.pkl"
    with open(legacy, "wb") as handle:
        pickle.dump({"feature_scaler": None, "target_scaler": None, "lookback": 50, "fitted": True}, handle)
    with pytest.raises(PreprocessorSchemaError):
        StockPreprocessor().load(str(legacy))
    assert SCHEMA_VERSION == 3


def test_guard_holds_implausible_forecast():
    item = {"predicted_change_pct": -30.6, "prediction_horizon": "1d", "signal": "SELL",
            "signal_strength": 0.9, "confidence": 80.0, "notes": "TFT"}
    apply_plausibility_guard(item, daily_vol_pct=1.6)
    assert item["quality"] == "implausible"
    assert item["signal"] == "HOLD" and item["signal_strength"] == 0.0
    assert item["confidence"] <= 10


def test_guard_passes_normal_forecast_and_scales_with_horizon():
    item = {"predicted_change_pct": 1.2, "prediction_horizon": "1d", "signal": "BUY", "signal_strength": 0.5}
    apply_plausibility_guard(item, daily_vol_pct=1.6)
    assert item["quality"] == "ok" and item["signal"] == "BUY"
    assert plausible_move_limit_pct(1.6, "7d") > plausible_move_limit_pct(1.6, "1d")
    assert plausible_move_limit_pct(None, "1d") >= 2.0


def test_daily_volatility_pct():
    vol = daily_volatility_pct(make_ohlcv(300, vol=0.02))
    assert 1.5 < vol < 2.5
