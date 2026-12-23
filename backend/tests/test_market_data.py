from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from investree import market_data
from investree import storage as storage_mod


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


def test_fundamentals_fetch_cache_and_coercion(monkeypatch, storage):
    calls = {"count": 0}

    class FakeTicker:
        def __init__(self, ticker):
            calls["count"] += 1
            self.info = {
                "marketCap": 19920000000000,
                "trailingPE": 28.4,
                "fiftyTwoWeekHigh": 3217.6,
                "fiftyTwoWeekLow": 2450.0,
                "beta": 1.08,
                "dividendYield": 0.34,
                "currency": "INR",
            }

    monkeypatch.setattr("yfinance.Ticker", FakeTicker)
    first = market_data.load_fundamentals(storage, "RELIANCE.NS")
    assert first is not None
    assert first["market_cap"] == pytest.approx(19920000000000)
    assert first["pe_ratio"] == pytest.approx(28.4)
    assert first["dividend_yield"] == pytest.approx(0.0034)
    assert first["currency"] == "INR"
    assert storage.exists(storage_mod.fundamentals_key("RELIANCE.NS"))
    assert calls["count"] == 1

    cached = market_data.load_fundamentals(storage, "RELIANCE.NS")
    assert cached is not None
    assert calls["count"] == 1


def test_fundamentals_provider_failure_degrades(monkeypatch, storage):
    def _boom(_ticker):
        raise RuntimeError("rate limited")

    monkeypatch.setattr("yfinance.Ticker", _boom)
    assert market_data.load_fundamentals(storage, "FAIL.NS") is None
    payload = market_data.fetch_fundamentals("FAIL.NS")
    assert payload["market_cap"] is None
    assert payload["fetched_at"]
