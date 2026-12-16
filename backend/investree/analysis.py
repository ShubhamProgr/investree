"""Portfolio analysis: correlation, concentration, and volatility."""

from __future__ import annotations

from collections.abc import Iterable

import numpy as np
import pandas as pd


def returns_from_prices(prices: pd.DataFrame) -> pd.DataFrame:
    return prices.sort_index().pct_change().dropna(how="all")


def correlation_matrix(prices: pd.DataFrame) -> pd.DataFrame:
    returns = returns_from_prices(prices)
    if returns.empty:
        return pd.DataFrame()
    return returns.corr().round(4)


def covariance_matrix(prices: pd.DataFrame) -> pd.DataFrame:
    returns = returns_from_prices(prices)
    if returns.empty:
        return pd.DataFrame()
    return returns.cov().round(6)


def portfolio_performance(
    prices: pd.DataFrame,
    weights: dict[str, float],
    risk_free: float = 0.0,
    periods: int = 252,
) -> dict:
    """Historical, annualised performance metrics for a weighted basket."""
    returns = returns_from_prices(prices)
    if returns.empty:
        return {}
    tickers = [ticker for ticker in weights if ticker in returns.columns]
    if not tickers:
        return {}
    raw = np.array([abs(float(weights[ticker])) for ticker in tickers], dtype=float)
    total = raw.sum()
    if total <= 0:
        return {}
    weight_vec = raw / total

    portfolio_returns = returns[tickers].mul(weight_vec, axis=1).sum(axis=1)
    mean_daily = float(portfolio_returns.mean())
    vol_daily = float(portfolio_returns.std())
    annual_return = mean_daily * periods
    annual_vol = vol_daily * np.sqrt(periods)
    sharpe = (annual_return - risk_free) / annual_vol if annual_vol else None
    cumulative = float((1.0 + portfolio_returns).prod() - 1.0)
    return {
        "tickers": tickers,
        "weights": {ticker: round(float(weight_vec[i]), 6) for i, ticker in enumerate(tickers)},
        "observations": int(portfolio_returns.count()),
        "annualised_return": round(annual_return, 6),
        "annualised_volatility": round(annual_vol, 6),
        "sharpe_ratio": None if sharpe is None else round(float(sharpe), 4),
        "cumulative_return": round(cumulative, 6),
    }


def volatility_summary(prices: pd.DataFrame, annualise: bool = True) -> dict[str, float]:
    returns = returns_from_prices(prices)
    if returns.empty:
        return {}
    vol = returns.std()
    if annualise:
        vol = vol * np.sqrt(252)
    return {ticker: round(float(value), 6) for ticker, value in vol.items()}


def concentration(weights: dict[str, float]) -> dict[str, float]:
    """Herfindahl-Hirschman index and top-weight concentration."""
    total = sum(abs(v) for v in weights.values())
    if total <= 0:
        return {"hhi": 0.0, "top_weight": 0.0, "effective_holdings": 0.0}
    normalised = {k: abs(v) / total for k, v in weights.items()}
    hhi = sum(w * w for w in normalised.values())
    top = max(normalised.values()) if normalised else 0.0
    return {
        "hhi": round(hhi, 6),
        "top_weight": round(top, 6),
        "effective_holdings": round(1 / hhi, 3) if hhi else 0.0,
    }


def diversification_insights(prices: pd.DataFrame, weights: dict[str, float] | None = None) -> dict:
    corr = correlation_matrix(prices)
    vols = volatility_summary(prices)
    result = {
        "correlation": {
            "tickers": list(corr.columns),
            "matrix": corr.values.tolist(),
        },
        "annualised_volatility": vols,
    }
    if weights:
        result["concentration"] = concentration(weights)
        available = [t for t in weights if t in corr.columns]
        if len(available) > 1:
            pairs: list[float] = []
            for i, a in enumerate(available):
                for b in available[i + 1:]:
                    value = corr.loc[a, b]
                    if not pd.isna(value):
                        pairs.append(float(value))
            result["average_pairwise_correlation"] = round(float(np.mean(pairs)), 4) if pairs else None
    return result


def equal_weight(tickers: Iterable[str]) -> dict[str, float]:
    tickers = list(tickers)
    if not tickers:
        return {}
    weight = 1.0 / len(tickers)
    return {ticker: weight for ticker in tickers}
