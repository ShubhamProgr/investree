"""Technical feature engineering and target construction.

Only information available up to each row's date is used. Features are always
computed per ticker before any cross-sectional concatenation to avoid leakage
between instruments.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

FEATURE_COLUMNS: list[str] = [
    "return_1d",
    "return_lag_1",
    "return_lag_2",
    "return_lag_3",
    "return_lag_4",
    "return_lag_5",
    "sma_5",
    "sma_10",
    "sma_20",
    "sma_50",
    "close_to_sma_5",
    "close_to_sma_10",
    "close_to_sma_20",
    "close_to_sma_50",
    "volatility_5",
    "volatility_10",
    "volatility_20",
    "volume_change",
    "volume_sma_ratio",
    "rsi_14",
    "macd",
    "macd_signal",
    "macd_hist",
    "high_low_range",
]


def rsi(close: pd.Series, window: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1 / window, min_periods=window, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / window, min_periods=window, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    value = 100 - (100 / (1 + rs))
    return value.fillna(50.0)


def macd(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9):
    ema_fast = close.ewm(span=fast, adjust=False).mean()
    ema_slow = close.ewm(span=slow, adjust=False).mean()
    macd_line = ema_fast - ema_slow
    signal_line = macd_line.ewm(span=signal, adjust=False).mean()
    hist = macd_line - signal_line
    return macd_line, signal_line, hist


def add_features(frame: pd.DataFrame) -> pd.DataFrame:
    """Return a copy of an OHLCV frame with technical indicator columns."""
    if frame.empty:
        return frame.copy()
    out = frame.copy().sort_index()
    close = out["close"].astype(float)
    volume = out["volume"].astype(float) if "volume" in out.columns else pd.Series(0.0, index=out.index)

    out["return_1d"] = close.pct_change()
    for lag in range(1, 6):
        out[f"return_lag_{lag}"] = out["return_1d"].shift(lag)

    for window in (5, 10, 20, 50):
        out[f"sma_{window}"] = close.rolling(window).mean()
        out[f"close_to_sma_{window}"] = close / out[f"sma_{window}"] - 1

    for window in (5, 10, 20):
        out[f"volatility_{window}"] = out["return_1d"].rolling(window).std()

    out["volume_change"] = volume.pct_change().replace([np.inf, -np.inf], np.nan)
    volume_sma = volume.rolling(20).mean()
    out["volume_sma_ratio"] = (volume / volume_sma.replace(0, np.nan)).replace([np.inf, -np.inf], np.nan)

    out["rsi_14"] = rsi(close, 14)
    macd_line, signal_line, hist = macd(close)
    out["macd"] = macd_line
    out["macd_signal"] = signal_line
    out["macd_hist"] = hist

    if {"high", "low"}.issubset(out.columns):
        out["high_low_range"] = (out["high"] - out["low"]) / close
    else:
        out["high_low_range"] = np.nan

    out = out.replace([np.inf, -np.inf], np.nan)
    return out


def add_target(frame: pd.DataFrame, horizon: int = 5) -> pd.DataFrame:
    """Binary target: 1 if close rises after ``horizon`` sessions, else 0.

    Unchanged prices are labelled 0 (not up). This choice is documented in the
    README and stored in the model metadata.
    """
    if horizon < 1:
        raise ValueError("horizon must be >= 1")
    out = frame.copy()
    out["future_close"] = out["close"].shift(-horizon)
    target = (out["future_close"] > out["close"]).astype("Int64")
    target[out["future_close"].isna()] = pd.NA
    out["target"] = target
    return out


def build_dataset(frame: pd.DataFrame, horizon: int = 5) -> pd.DataFrame:
    """Features + target, dropping rows without a complete feature vector."""
    out = add_target(add_features(frame), horizon=horizon)
    out = out.dropna(subset=[*FEATURE_COLUMNS, "target"])
    return out


def latest_feature_frame(frame: pd.DataFrame) -> pd.DataFrame:
    """Feature rows suitable for inference (target not required)."""
    out = add_features(frame)
    out = out.dropna(subset=FEATURE_COLUMNS)
    return out
