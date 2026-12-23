"""Market data download and validation using yfinance only.

The pipeline is deliberately defensive: invalid tickers, empty responses,
duplicate dates, missing values, and provider errors all produce a clear,
typed error instead of corrupting stored data.
"""

from __future__ import annotations

import io
import math
import time
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import UTC, datetime

import pandas as pd

from . import storage as storage_mod
from .storage import Storage


class MarketDataError(Exception):
    """Base error for market-data problems."""


class InvalidTickerError(MarketDataError):
    """Raised when a ticker cannot be resolved to usable price data."""


class DownloadError(MarketDataError):
    """Raised when the provider fails after retries."""


PRICE_COLUMNS = ["open", "high", "low", "close", "adj_close", "volume"]


@dataclass
class DownloadResult:
    ticker: str
    frame: pd.DataFrame
    key: str | None = None

    @property
    def latest_date(self) -> str | None:
        if self.frame.empty:
            return None
        return pd.Timestamp(self.frame.index.max()).date().isoformat()


def _flatten_columns(df: pd.DataFrame, ticker: str) -> pd.DataFrame:
    """Normalise yfinance's single/multi index column layouts."""
    if not isinstance(df.columns, pd.MultiIndex):
        return df
    level1 = df.columns.get_level_values(1)
    if ticker in level1:
        return df.xs(ticker, axis=1, level=1)
    # Fall back to the first level (price field names).
    out = df.copy()
    out.columns = df.columns.get_level_values(0)
    return out


def _normalise(df: pd.DataFrame, ticker: str) -> pd.DataFrame:
    df = _flatten_columns(df, ticker).copy()
    df.columns = [str(c).strip().lower().replace("_", " ") for c in df.columns]
    rename = {
        "adj close": "adj_close",
        "adjclose": "adj_close",
        "stock splits": "stock_splits",
        "capital gains": "capital_gains",
    }
    df = df.rename(columns=rename)

    if "adj_close" not in df.columns and "close" in df.columns:
        df["adj_close"] = df["close"]

    keep = [c for c in PRICE_COLUMNS if c in df.columns]
    if "close" not in keep:
        raise InvalidTickerError(f"No close-price column returned for {ticker}")
    df = df[keep]

    for col in keep:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    if not isinstance(df.index, pd.DatetimeIndex):
        df.index = pd.to_datetime(df.index, errors="coerce")
    df = df[~df.index.isna()]
    try:
        df.index = df.index.tz_localize(None)
    except (TypeError, AttributeError):
        pass

    # Duplicate dates: keep the last observation, then sort chronologically.
    df = df[~df.index.duplicated(keep="last")].sort_index()
    df = df.dropna(subset=["close"])
    # A close with zero/negative price is not usable.
    df = df[df["close"] > 0]
    if "volume" in df.columns:
        df["volume"] = df["volume"].fillna(0).clip(lower=0)
    df.index.name = "date"
    if df.empty:
        raise InvalidTickerError(f"No usable price rows for {ticker}")
    return df


def download_ticker(
    ticker: str,
    period: str = "5y",
    start: str | None = None,
    end: str | None = None,
    retries: int = 2,
    backoff: float = 1.5,
) -> pd.DataFrame:
    """Download OHLCV history for a single ticker from yfinance.

    Raises ``InvalidTickerError`` for an unknown/empty ticker and
    ``DownloadError`` when the provider keeps failing.
    """
    try:
        import yfinance as yf
    except Exception as exc:  # pragma: no cover - dependency issue
        raise DownloadError("yfinance is not installed") from exc

    ticker = ticker.strip().upper()
    if not ticker:
        raise InvalidTickerError("Ticker must not be empty")

    last_exc: Exception | None = None
    for attempt in range(retries + 1):
        try:
            kwargs = dict(
                auto_adjust=False,
                progress=False,
                threads=False,
                group_by="column",
            )
            if start or end:
                raw = yf.download(ticker, start=start, end=end, **kwargs)
            else:
                raw = yf.download(ticker, period=period, **kwargs)
            if raw is None or raw.empty:
                raise InvalidTickerError(f"No data returned for {ticker}")
            return _normalise(raw, ticker)
        except InvalidTickerError:
            raise
        except Exception as exc:  # provider/network error
            last_exc = exc
            if attempt < retries:
                time.sleep(backoff * (attempt + 1))
    raise DownloadError(f"Failed to download {ticker}: {last_exc}") from last_exc


def save_raw(storage: Storage, ticker: str, frame: pd.DataFrame) -> str:
    latest = pd.Timestamp(frame.index.max())
    key = storage_mod.raw_key(ticker, latest.year, latest.month)
    buf = io.StringIO()
    frame.to_csv(buf, index=True)
    storage.put_text(key, buf.getvalue(), "text/csv")
    return key


def save_processed(storage: Storage, ticker: str, frame: pd.DataFrame) -> str:
    latest = pd.Timestamp(frame.index.max())
    key = storage_mod.processed_key(ticker, latest.year, latest.month)
    buf = io.StringIO()
    frame.to_csv(buf, index=True)
    storage.put_text(key, buf.getvalue(), "text/csv")
    return key


def _raw_prefix(ticker: str) -> str:
    return f"{storage_mod.RAW}/ticker={ticker}/"


def find_latest_key(storage: Storage, prefix: str) -> str | None:
    keys = [k for k in storage.list_keys(prefix) if k.endswith(".csv")]
    if not keys:
        return None
    # Year/month keys are zero-padded, so lexical sorting is chronological.
    return sorted(keys)[-1]


def load_raw(storage: Storage, ticker: str) -> pd.DataFrame | None:
    key = find_latest_key(storage, _raw_prefix(ticker))
    if not key:
        return None
    return storage_mod.read_csv(storage, key)


def fetch_and_store(
    storage: Storage,
    ticker: str,
    period: str = "5y",
    start: str | None = None,
    end: str | None = None,
) -> DownloadResult:
    frame = download_ticker(ticker, period=period, start=start, end=end)
    key = save_raw(storage, ticker, frame)
    return DownloadResult(ticker=ticker, frame=frame, key=key)


def load_or_download(
    storage: Storage,
    ticker: str,
    period: str = "5y",
    allow_download: bool = True,
) -> pd.DataFrame:
    frame = load_raw(storage, ticker)
    if frame is not None and not frame.empty:
        return frame
    if not allow_download:
        raise InvalidTickerError(f"No stored data for {ticker}")
    return fetch_and_store(storage, ticker, period=period).frame


def refresh_tickers(
    storage: Storage,
    tickers: Iterable[str],
    period: str = "5y",
) -> dict:
    """Download and store each ticker, collecting per-ticker failures."""
    stored, failures = [], []
    for ticker in tickers:
        try:
            result = fetch_and_store(storage, ticker, period=period)
            stored.append({"ticker": ticker, "key": result.key, "latest_date": result.latest_date})
        except MarketDataError as exc:
            failures.append({"ticker": ticker, "error": str(exc)})
    return {"stored": stored, "failures": failures}


def latest_close(frame: pd.DataFrame) -> float:
    if frame.empty:
        raise MarketDataError("Cannot read latest close from an empty frame")
    return float(frame["close"].iloc[-1])


def latest_close_for(storage: Storage, ticker: str, allow_download: bool = True) -> float:
    frame = load_or_download(storage, ticker, allow_download=allow_download)
    return latest_close(frame)


def price_history(
    storage: Storage,
    tickers: list[str],
    field: str = "close",
    allow_download: bool = True,
) -> pd.DataFrame:
    """Aligned close-price history for several tickers."""
    series = {}
    for ticker in tickers:
        frame = load_or_download(storage, ticker, allow_download=allow_download)
        series[ticker] = frame[field]
    return pd.DataFrame(series).sort_index()


# ---------------------------------------------------------------------------
# Cached fundamentals (yfinance)
# ---------------------------------------------------------------------------

FUNDAMENTAL_FIELDS = (
    "market_cap",
    "pe_ratio",
    "week_52_high",
    "week_52_low",
    "beta",
    "dividend_yield",
    "currency",
)


def _coerce_float(value) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number):
        return None
    return number


def _coerce_dividend_yield(value) -> float | None:
    number = _coerce_float(value)
    if number is None or number < 0:
        return None
    # yfinance has historically returned either a decimal (0.0034) or a
    # percentage (0.34 / 3.4) depending on the ticker/API version.
    if number > 0.25:
        number = number / 100.0
    return round(number, 6)


def fetch_fundamentals(ticker: str) -> dict:
    """Fetch a small snapshot of yfinance fundamentals for one ticker.

    Never raises: any provider/network error yields a payload with ``None``
    fields so callers can degrade gracefully.
    """
    ticker = (ticker or "").strip().upper()
    fetched_at = datetime.now(UTC).isoformat()
    empty = {
        "market_cap": None,
        "pe_ratio": None,
        "week_52_high": None,
        "week_52_low": None,
        "beta": None,
        "dividend_yield": None,
        "currency": None,
        "fetched_at": fetched_at,
    }
    if not ticker:
        return empty

    try:
        import yfinance as yf

        info = yf.Ticker(ticker).info or {}
    except Exception:
        return empty
    if not isinstance(info, dict):
        return empty

    pe = _coerce_float(info.get("trailingPE"))
    if pe is None:
        pe = _coerce_float(info.get("forwardPE"))

    market_cap = _coerce_float(info.get("marketCap"))
    week_52_high = _coerce_float(info.get("fiftyTwoWeekHigh"))
    week_52_low = _coerce_float(info.get("fiftyTwoWeekLow"))
    beta = _coerce_float(info.get("beta"))
    dividend_yield = _coerce_dividend_yield(info.get("dividendYield"))
    currency = info.get("currency")
    currency = str(currency).strip().upper() if isinstance(currency, str) and currency.strip() else None

    return {
        "market_cap": market_cap,
        "pe_ratio": None if pe is None else round(pe, 4),
        "week_52_high": None if week_52_high is None else round(week_52_high, 4),
        "week_52_low": None if week_52_low is None else round(week_52_low, 4),
        "beta": None if beta is None else round(beta, 4),
        "dividend_yield": dividend_yield,
        "currency": currency,
        "fetched_at": fetched_at,
    }


def _cached_fundamentals(storage: Storage, ticker: str) -> dict | None:
    key = storage_mod.fundamentals_key(ticker)
    if not storage.exists(key):
        return None
    try:
        data = storage.get_json(key)
    except Exception:
        return None
    return data if isinstance(data, dict) else None


def _fundamentals_fresh(data: dict, max_age_hours: float) -> bool:
    fetched_at = data.get("fetched_at")
    if not fetched_at:
        return False
    try:
        stamp = datetime.fromisoformat(str(fetched_at).replace("Z", "+00:00"))
    except ValueError:
        return False
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=UTC)
    age = (datetime.now(UTC) - stamp).total_seconds()
    return age < float(max_age_hours) * 3600.0


def load_fundamentals(
    storage: Storage,
    ticker: str,
    max_age_hours: int = 24,
    allow_fetch: bool = True,
    force: bool = False,
) -> dict | None:
    """Load cached fundamentals, fetching and persisting them when stale."""
    ticker = (ticker or "").strip().upper()
    if not ticker:
        return None
    key = storage_mod.fundamentals_key(ticker)
    cached = _cached_fundamentals(storage, ticker)
    if cached is not None and not force and _fundamentals_fresh(cached, max_age_hours):
        return cached
    if not allow_fetch:
        return cached

    fetched = fetch_fundamentals(ticker)
    has_data = any(fetched.get(field) is not None for field in FUNDAMENTAL_FIELDS)
    if has_data:
        try:
            storage.put_json(key, fetched)
        except Exception:
            pass
        return fetched
    return cached


def bulk_load_fundamentals(
    storage: Storage,
    tickers: list[str],
    max_workers: int = 6,
    allow_fetch: bool = True,
) -> dict[str, dict]:
    """Thread-pooled fundamentals loader keyed by ticker (missing omitted)."""
    unique: list[str] = []
    for ticker in tickers:
        normalised = (ticker or "").strip().upper()
        if normalised and normalised not in unique:
            unique.append(normalised)
    if not unique:
        return {}

    results: dict[str, dict] = {}
    workers = max(1, min(max_workers, len(unique)))
    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = {
            executor.submit(load_fundamentals, storage, ticker, 24, allow_fetch): ticker
            for ticker in unique
        }
        for future in as_completed(futures):
            ticker = futures[future]
            try:
                payload = future.result()
            except Exception:
                payload = None
            if payload is not None:
                results[ticker] = payload
    return results
