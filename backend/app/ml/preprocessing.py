"""
Deep Stock Insights - Data Preprocessing Pipeline (v3)

Preprocessing for the N-HiTS and TFT sequence models:
  - Scale-free features only (returns, ratios, oscillators): no raw price or
    volume levels, so a model keeps working when the price moves outside the
    range it was trained on.
  - Targets are the next session's return and its volume ratio. Callers turn
    the predicted return into a price with ``current_price * (1 + return)``.
  - Standard scaling (targets are scaled without centring, so the sign of a
    scaled return is the sign of the real return).
  - Sliding-window sequences, 80/20 time-ordered train / validation split.

Schema v2 (and earlier) scaled absolute price levels with a MinMax scaler.
Those artifacts produced forecasts pinned to old price ranges (for example
a -30% "next day" move), so they are refused on load and need retraining.
"""

import logging
import os
import pickle
from typing import Optional, Sequence, Tuple

import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

logger = logging.getLogger(__name__)

SCHEMA_VERSION = 3

FEATURES = ["close", "open", "high", "low", "volume"]

ENHANCED_FEATURES = [
    # Returns
    "returns_1d", "returns_5d", "returns_10d",
    # Candle shape
    "oc_return", "hl_range",
    # Momentum
    "rsi_14", "stoch_k",
    # Trend
    "macd_hist", "sma_cross", "price_vs_sma20", "price_vs_sma50",
    # Volatility
    "bb_pct", "atr_norm", "realized_vol_20",
    # Volume
    "vol_ratio",
]

# Next-session return and volume ratio (volume / 20-day average volume).
TARGETS = ["target_return", "target_vol_ratio"]

# Rows needed before the slowest indicator (SMA50) is defined. They are left out
# of training so the model never learns from placeholder values.
WARMUP_ROWS = 50


def _add_technical_features(df: pd.DataFrame) -> pd.DataFrame:
    """Add scale-free technical features and the next-step targets."""
    df = df.copy()
    c = df["close"].astype(float)
    o = df["open"].astype(float) if "open" in df.columns else c
    h = df["high"].astype(float) if "high" in df.columns else c
    lo = df["low"].astype(float) if "low" in df.columns else c
    v = df["volume"].astype(float) if "volume" in df.columns else pd.Series(1.0, index=df.index)
    safe_c = c.replace(0, np.nan)

    df["returns_1d"] = c.pct_change(1)
    df["returns_5d"] = c.pct_change(5)
    df["returns_10d"] = c.pct_change(10)

    df["oc_return"] = (c - o) / o.replace(0, np.nan)
    df["hl_range"] = (h - lo) / safe_c

    delta = c.diff()
    gain = delta.clip(lower=0).ewm(com=13, min_periods=14).mean()
    loss = (-delta.clip(upper=0)).ewm(com=13, min_periods=14).mean()
    rs = gain / loss.replace(0, np.nan)
    df["rsi_14"] = (100 - (100 / (1 + rs))) / 100

    low14 = lo.rolling(14).min()
    high14 = h.rolling(14).max()
    df["stoch_k"] = (c - low14) / (high14 - low14).replace(0, np.nan)

    ema12 = c.ewm(span=12, adjust=False).mean()
    ema26 = c.ewm(span=26, adjust=False).mean()
    macd = ema12 - ema26
    df["macd_hist"] = (macd - macd.ewm(span=9, adjust=False).mean()) / safe_c

    sma20 = c.rolling(20).mean()
    sma50 = c.rolling(50).mean()
    df["sma_cross"] = (sma20 - sma50) / safe_c
    df["price_vs_sma20"] = (c - sma20) / safe_c
    df["price_vs_sma50"] = (c - sma50) / safe_c

    std20 = c.rolling(20).std()
    df["bb_pct"] = (c - (sma20 - 2 * std20)) / (4 * std20).replace(0, np.nan)

    tr = pd.concat([h - lo, (h - c.shift()).abs(), (lo - c.shift()).abs()], axis=1).max(axis=1)
    df["atr_norm"] = tr.ewm(com=13, min_periods=14).mean() / safe_c
    df["realized_vol_20"] = df["returns_1d"].rolling(20).std()

    vol_avg = v.rolling(20).mean().replace(0, np.nan)
    df["vol_ratio"] = (v / vol_avg).clip(0, 10)

    # Targets at row i describe session i relative to session i-1, which is the
    # last row of the window that ends just before i (see _make_sequences).
    df["target_return"] = df["returns_1d"]
    df["target_vol_ratio"] = df["vol_ratio"]

    defaults = {"rsi_14": 0.5, "stoch_k": 0.5, "bb_pct": 0.5, "vol_ratio": 1.0, "target_vol_ratio": 1.0}
    for column in [*ENHANCED_FEATURES, *TARGETS]:
        df[column] = (
            df[column].replace([np.inf, -np.inf], np.nan).fillna(defaults.get(column, 0.0))
        )
    return df


class PreprocessorSchemaError(RuntimeError):
    """Raised when a saved preprocessor predates the current schema."""


class StockPreprocessor:
    """
    Data preprocessing for one (asset, model) pair. The scalers are fitted on
    that model's training window and saved next to its weights.
    """

    def __init__(self, lookback: int = 50, use_enhanced: bool = True):
        self.lookback = lookback
        self.feature_scaler = StandardScaler()
        self.target_scaler = StandardScaler(with_mean=False)
        self.fitted = False
        self.use_enhanced = True
        self.feature_names = list(ENHANCED_FEATURES)
        self.target_names = list(TARGETS)
        self.schema_version = SCHEMA_VERSION

    # ─────────────────────────────────────────────────────────
    #  Fit + Transform
    # ─────────────────────────────────────────────────────────

    def fit_transform(
        self,
        df: pd.DataFrame,
        val_split: float = 0.2,
    ) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        """
        Fit scalers on the training rows and return (X_train, y_train, X_val, y_val).
        Sequences are shaped [samples, lookback, n_features]; targets [samples, n_targets].
        """
        df = self._prepare_df(df)
        if len(df) > WARMUP_ROWS + 2 * self.lookback:
            df = df.iloc[WARMUP_ROWS:].reset_index(drop=True)
        split_idx = int(len(df) * (1 - val_split))
        train_df = df.iloc[:split_idx]
        val_df = df.iloc[split_idx - self.lookback:]   # include lookback overlap for sequences

        features_train = self.feature_scaler.fit_transform(train_df[self.feature_names])
        targets_train = self.target_scaler.fit_transform(train_df[self.target_names])
        self.fitted = True

        features_val = self.feature_scaler.transform(val_df[self.feature_names])
        targets_val = self.target_scaler.transform(val_df[self.target_names])

        X_train, y_train = self._make_sequences(features_train, targets_train)
        X_val, y_val = self._make_sequences(features_val, targets_val)

        logger.info(
            f"Preprocessed: X_train={X_train.shape}, X_val={X_val.shape}, features={len(self.feature_names)}"
        )
        return X_train, y_train, X_val, y_val

    def transform(self, df: pd.DataFrame) -> np.ndarray:
        """Return the most recent inference window, shape [1, lookback, n_features]."""
        if not self.fitted:
            raise RuntimeError("Preprocessor must be fit before transform. Call fit_transform first.")

        df = self._prepare_df(df)
        if len(df) < self.lookback:
            raise ValueError(f"Need at least {self.lookback} rows for inference, got {len(df)}")

        recent = df[self.feature_names].iloc[-self.lookback:]
        scaled = self.feature_scaler.transform(recent)
        return scaled.reshape(1, self.lookback, len(self.feature_names))

    def transform_windows(self, df: pd.DataFrame, ends: Sequence[int]) -> np.ndarray:
        """
        Windows for several past points at once, shape [len(ends), lookback, n_features].
        The window for `end` covers rows before it, so it equals transform(df.iloc[:end]):
        every feature only looks backwards.
        """
        if not self.fitted:
            raise RuntimeError("Preprocessor must be fit before transform. Call fit_transform first.")
        if min(ends) < self.lookback:
            raise ValueError(f"Need at least {self.lookback} rows before each window")
        scaled = self.feature_scaler.transform(self._prepare_df(df)[self.feature_names])
        return np.stack([scaled[end - self.lookback: end] for end in ends])

    def inverse_transform_targets(self, scaled: np.ndarray) -> np.ndarray:
        """Model outputs → [next return, next volume ratio], shape [n, n_targets]."""
        return self.target_scaler.inverse_transform(scaled)

    def predicted_close(self, scaled: np.ndarray, current_price: float) -> float:
        """Next close implied by the first row of scaled model output."""
        predicted_return = float(self.inverse_transform_targets(scaled)[0, 0])
        return float(current_price) * (1.0 + predicted_return)

    def predicted_volume(self, scaled: np.ndarray, df: pd.DataFrame) -> Optional[float]:
        """Next volume implied by the predicted volume ratio and the 20-day average."""
        if "volume" not in df.columns or len(self.target_names) < 2:
            return None
        avg_volume = float(pd.to_numeric(df["volume"], errors="coerce").tail(20).mean() or 0.0)
        if not avg_volume or np.isnan(avg_volume):
            return None
        ratio = float(self.inverse_transform_targets(scaled)[0, 1])
        return max(ratio, 0.0) * avg_volume

    # ─────────────────────────────────────────────────────────
    #  Helpers
    # ─────────────────────────────────────────────────────────

    def _prepare_df(self, df: pd.DataFrame) -> pd.DataFrame:
        """Validate, fill missing OHLCV values and add the derived columns."""
        df = df.copy()
        for col in FEATURES:
            if col not in df.columns:
                df[col] = df["close"] if col != "volume" else 1.0
            df[col] = df[col].ffill().bfill().fillna(0)
        df = _add_technical_features(df)
        return df.sort_index().reset_index(drop=True)

    def _make_sequences(
        self,
        features: np.ndarray,
        targets: np.ndarray,
    ) -> Tuple[np.ndarray, np.ndarray]:
        """Window [i - lookback, i) predicts the targets of session i."""
        X, y = [], []
        for i in range(self.lookback, len(features)):
            X.append(features[i - self.lookback: i])
            y.append(targets[i])
        return np.array(X), np.array(y)

    # ─────────────────────────────────────────────────────────
    #  Persistence
    # ─────────────────────────────────────────────────────────

    def save(self, path: str):
        """Pickle the scaler pair to disk, atomically."""
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        tmp_path = f"{path}.tmp"
        with open(tmp_path, "wb") as f:
            pickle.dump({
                "schema_version": SCHEMA_VERSION,
                "feature_scaler": self.feature_scaler,
                "target_scaler": self.target_scaler,
                "lookback": self.lookback,
                "fitted": self.fitted,
                "feature_names": self.feature_names,
                "target_names": self.target_names,
            }, f)
        os.replace(tmp_path, path)
        logger.info(f"Preprocessor saved → {path}")

    def load(self, path: str):
        """Restore the scaler pair. Refuses artifacts from an older schema."""
        with open(path, "rb") as f:
            state = pickle.load(f)
        if state.get("schema_version") != SCHEMA_VERSION:
            raise PreprocessorSchemaError(
                f"{os.path.basename(path)} uses preprocessing schema "
                f"{state.get('schema_version', 'v2 or older')}; retraining is required."
            )
        self.feature_scaler = state["feature_scaler"]
        self.target_scaler = state["target_scaler"]
        self.lookback = state["lookback"]
        self.fitted = state["fitted"]
        self.feature_names = state["feature_names"]
        self.target_names = state["target_names"]
        logger.info(f"Preprocessor loaded ← {path} (features={len(self.feature_names)})")
