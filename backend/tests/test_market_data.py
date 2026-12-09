from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from investree import market_data


def _raw_yfinance_frame(periods: int = 30) -> pd.DataFrame:
    index = pd.bdate_range("2024-01-01", periods=periods, name="Date")
    values = np.linspace(100, 130, periods)
    return pd.DataFrame(
        {
            "Open": values,
            "High": values + 1,
            "Low": values - 1,
            "Close": values,
            "Adj Close": values,
            "Volume": np.full(periods, 1_000_000),
        },
        index=index,
    )


def test_download_normalises_and_cleans(monkeypatch):
    raw = _raw_yfinance_frame()
    raw.loc[raw.index[5], "Close"] = np.nan
    raw = pd.concat([raw, raw.iloc[[10]]])  # duplicate date

    monkeypatch.setattr("yfinance.download", lambda *a, **k: raw)
    frame = market_data.download_ticker("TEST", period="1mo")
    assert list(frame.columns) == market_data.PRICE_COLUMNS
    assert frame.index.is_monotonic_increasing
    assert not frame.index.duplicated().any()
    assert frame["close"].notna().all()


def test_invalid_empty_download_raises(monkeypatch):
    monkeypatch.setattr("yfinance.download", lambda *a, **k: pd.DataFrame())
    with pytest.raises(market_data.InvalidTickerError):
        market_data.download_ticker("NOPE")


def test_save_and_load_latest(storage):
    first = _raw_yfinance_frame()
    first.index = pd.bdate_range("2024-01-01", periods=len(first), name="date")
    key = market_data.save_raw(storage, "AAA", first)
    assert key.endswith("month=02/ohlcv.csv")
    loaded = market_data.load_raw(storage, "AAA")
    assert loaded is not None
    assert len(loaded) == len(first)

    later = _raw_yfinance_frame()
    later.index = pd.bdate_range("2024-03-01", periods=len(later), name="date")
    later.columns = [c.lower() for c in later.columns]
    later = later.rename(columns={"adj close": "adj_close"})
    market_data.save_raw(storage, "AAA", later)
    loaded = market_data.load_raw(storage, "AAA")
    assert loaded.index.max() > first.index.max()


def test_price_history_alignment(seeded_storage):
    history = market_data.price_history(seeded_storage, ["AAA", "BBB"])
    assert list(history.columns) == ["AAA", "BBB"]
    assert not history.empty
