"""Test configuration: an isolated database and model directory per session."""

import os
import tempfile

import numpy as np
import pandas as pd
import pytest

_TMP = tempfile.mkdtemp(prefix="dsi-tests-")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_TMP}/test.db")
os.environ.setdefault("MODEL_SAVE_PATH", os.path.join(_TMP, "models"))
os.environ.setdefault("SECRET_KEY", "test-secret-key-that-is-long-enough-for-hs256")
os.environ.setdefault("DEBUG", "true")
os.environ.setdefault("DEEP_MODELS_ENABLED", "true")
os.environ.setdefault("ADMIN_PASSWORD", "")
os.environ.setdefault("AGENT_API_KEYS", "test-agent-key-0123456789abcdef")


def make_ohlcv(n: int = 600, start: float = 100.0, drift: float = 0.0008, vol: float = 0.015, seed: int = 7) -> pd.DataFrame:
    """Geometric random walk OHLCV with daily timestamps."""
    rng = np.random.default_rng(seed)
    returns = rng.normal(drift, vol, n)
    close = start * np.exp(np.cumsum(returns))
    open_ = np.concatenate([[start], close[:-1]]) * (1 + rng.normal(0, vol / 4, n))
    high = np.maximum(open_, close) * (1 + np.abs(rng.normal(0, vol / 2, n)))
    low = np.minimum(open_, close) * (1 - np.abs(rng.normal(0, vol / 2, n)))
    volume = rng.lognormal(15, 0.3, n)
    return pd.DataFrame({
        "timestamp": pd.date_range("2024-01-01", periods=n, freq="D"),
        "open": open_, "high": high, "low": low, "close": close, "volume": volume,
    })


@pytest.fixture
def ohlcv():
    return make_ohlcv()


@pytest.fixture
def model_dir(tmp_path, monkeypatch):
    from app.config import settings

    path = tmp_path / "models"
    path.mkdir()
    monkeypatch.setattr(settings, "MODEL_SAVE_PATH", str(path))
    return str(path)


@pytest.fixture(autouse=True)
def no_earnings_lookup(monkeypatch):
    """Tests never ask Yahoo Finance for results dates."""
    from app.services import volatility_service

    monkeypatch.setattr(volatility_service, "_next_earnings", lambda asset: None)
