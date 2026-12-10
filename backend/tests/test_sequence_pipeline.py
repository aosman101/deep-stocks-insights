"""End-to-end: train a tiny N-HiTS on synthetic data, then predict through the service."""

import asyncio
import os
import pickle

import pytest

from app.config import settings
from app.services import prediction_service as ps
from tests.conftest import make_ohlcv


@pytest.fixture
def isolated_runtime(model_dir, monkeypatch):
    from app.ml import nhits_model

    df = make_ohlcv(520, start=100.0)

    async def fake_history(asset, period="2y", interval="1d"):
        return df.copy()

    monkeypatch.setattr(ps, "get_historical_data", fake_history)
    monkeypatch.setattr(settings, "MODEL_NHITS_HIDDEN_DIM", 16)
    monkeypatch.setattr(settings, "MODEL_NHITS_MLP_LAYERS", 1)
    ps._preprocessors.clear()
    ps._sequence_input_cache.clear()
    nhits_model._model_registry.clear()
    yield df
    ps._preprocessors.clear()
    nhits_model._model_registry.clear()


def test_legacy_artifacts_report_retrain_needed(isolated_runtime, model_dir):
    with open(os.path.join(model_dir, "preprocessor_aapl.pkl"), "wb") as handle:
        pickle.dump({"fitted": True}, handle)
    result = asyncio.run(ps.run_sequence_prediction("AAPL", model_key="nhits"))
    assert result["status"] == "untrained"
    assert "retrain" in result["message"].lower()


def test_train_then_predict_gives_sane_forecast(isolated_runtime, model_dir):
    trained = asyncio.run(ps.train_model("AAPL", epochs=2, model_key="nhits"))
    assert trained["status"] == "success", trained
    assert os.path.exists(ps.preprocessor_path("AAPL", "nhits"))

    result = asyncio.run(ps.run_sequence_prediction("AAPL", model_key="nhits"))
    assert result["status"] == "ok", result.get("message")
    prediction = result["prediction"]
    assert prediction["quality"] in {"ok", "implausible"}
    # A 2-epoch model is weak, but it predicts a return, so the move stays small.
    assert abs(prediction["predicted_change_pct"]) < 15

    multi = asyncio.run(ps.run_multi_horizon_prediction("AAPL", model_key="nhits"))
    assert [p["prediction_horizon"] for p in multi["predictions"]] == ["1d", "3d", "7d"]

    # TFT has its own scalers: training N-HiTS did not create or touch them.
    assert not os.path.exists(ps.preprocessor_path("AAPL", "tft"))
