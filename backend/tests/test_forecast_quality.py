"""Ranges, confidence sampling and reuse of model runs."""

import asyncio

import numpy as np
import pytest

from app.ml import nhits_model
from app.ml.preprocessing import StockPreprocessor
from app.services import prediction_service as ps
from app.services.model_output_service import (
    direction_confidence, forecast_range, forecast_volatility_pct,
)
from tests.conftest import make_ohlcv


def test_range_holds_about_ninety_percent_of_moves():
    df = make_ohlcv(900, vol=0.02)
    close = df["close"].to_numpy()
    held = []
    for end in range(100, 899):
        low, high = forecast_range(close[end - 1], close[end - 1], forecast_volatility_pct(df.iloc[end - 60: end]))
        held.append(low <= close[end] <= high)
    assert 0.84 <= np.mean(held) <= 0.94


def test_confidence_is_a_probability():
    assert direction_confidence(0.0, 2.0) == pytest.approx(50)
    assert direction_confidence(2.0, 2.0) == pytest.approx(84.13, abs=0.01)
    assert direction_confidence(1.0, None) is None


def test_batched_dropout_matches_separate_passes(model_dir):
    import tensorflow as tf

    tf.keras.utils.set_random_seed(3)
    model = nhits_model.create_model("AAPL", n_features=6)
    model.build()
    model.is_trained = True
    X = np.random.default_rng(1).normal(size=(1, model.lookback, 6)).astype("float32")

    separate = np.concatenate([model.model(X, training=True).numpy() for _ in range(300)])
    mean, lower, upper = model.mc_dropout_predict(X, n_samples=2000)
    spread = separate.std(axis=0)
    assert (spread > 0).all()
    np.testing.assert_array_less(np.abs(mean.ravel() - separate.mean(axis=0)), spread * 0.3)
    np.testing.assert_allclose((upper - lower).ravel(), 3.29 * spread, rtol=0.3)


def test_batched_windows_equal_single_windows():
    df = make_ohlcv(400)
    proc = StockPreprocessor(lookback=60)
    proc.fit_transform(df)
    ends = [300, 350, 399]
    singles = np.concatenate([proc.transform(df.iloc[:end]) for end in ends])
    np.testing.assert_allclose(proc.transform_windows(df, ends), singles, atol=1e-5)


def test_ensemble_reuses_finished_runs(monkeypatch):
    df = make_ohlcv(400)

    async def history(asset, period="2y", interval="1d"):
        return df.copy()

    async def must_not_run(*args, **kwargs):
        raise AssertionError("the model was run a second time")

    monkeypatch.setattr(ps, "get_historical_data", history)
    price = float(df["close"].iloc[-1])

    def payload(key):
        item = ps.build_prediction_item(
            asset="AAPL", model_key=key, prediction_type="actual", predicted_close=price * 1.01,
            current_price=price, horizon="1d", signal="BUY", signal_strength=0.5, confidence=60.0,
        )
        return ps.build_model_response(
            asset="AAPL", model_key=key, status="ok", current_price=price, prediction=item,
            predictions=[item], model_version="v", prediction_type="actual",
        )

    monkeypatch.setattr(ps, "run_sequence_prediction", must_not_run)
    monkeypatch.setattr(ps, "run_lightgbm_model_prediction", must_not_run)
    done = {key: payload(key) for key in ("nhits", "tft", "lightgbm")}
    result = asyncio.run(ps.run_ensemble_prediction("AAPL", components=done))
    assert result["status"] == "ok", result
    assert len(result["components"]) == 3
    assert result["uncertainty"]["lower"] < result["uncertainty"]["median"] < result["uncertainty"]["upper"]


def test_benchmark_has_baseline_and_ignores_saved_lightgbm(model_dir):
    from app.services.model_evaluation_service import evaluate_model_stack

    result = evaluate_model_stack(make_ohlcv(500), "PLTR")
    assert result["methods"]["lightgbm"]["status"] == "ok", result["methods"]["lightgbm"]
    assert 0 <= result["baseline"]["always_up_accuracy"] <= 100
    assert result["baseline"]["no_change_mae"] > 0
