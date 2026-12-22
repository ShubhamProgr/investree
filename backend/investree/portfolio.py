"""Virtual portfolio simulation calculations.

Conventions (documented in the README):
- Fractional shares are allowed by default.
- The reference price for a simulated entry and for daily valuation is the
  latest available adjusted close from yfinance.
- Unused virtual cash is tracked separately and included in total value.
- All values are virtual; no real orders are placed.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass

import pandas as pd


class PortfolioError(ValueError):
    """Raised for invalid portfolio inputs."""


@dataclass
class Holding:
    ticker: str
    allocation: float
    entry_price: float
    quantity: float
    latest_price: float | None = None
    prev_close: float | None = None
    name: str | None = None
    industry: str | None = None

    @property
    def cost_basis(self) -> float:
        return round(self.allocation, 2)

    @property
    def current_value(self) -> float | None:
        if self.latest_price is None:
            return None
        return round(self.quantity * self.latest_price, 2)

    def to_dict(self) -> dict:
        value = self.current_value
        pnl = None if value is None else round(value - self.allocation, 2)
        pnl_pct = None
        if value is not None and self.allocation:
            pnl_pct = round((value - self.allocation) / self.allocation, 6)
        return {
            "ticker": self.ticker,
            "allocation": round(self.allocation, 2),
            "entry_price": round(self.entry_price, 4),
            "quantity": round(self.quantity, 6),
            "latest_price": None if self.latest_price is None else round(self.latest_price, 4),
            "current_value": value,
            "profit_loss": pnl,
            "profit_loss_pct": pnl_pct,
            "prev_close": None if self.prev_close is None else round(self.prev_close, 4),
            "day_change": None if value is None or self.prev_close is None else round((self.latest_price - self.prev_close) * self.quantity, 2),
            "day_change_pct": None if self.latest_price is None or self.prev_close in (None, 0) else round((self.latest_price - self.prev_close) / self.prev_close, 6),
            "weight": None,
            "name": self.name,
            "industry": self.industry,
        }


def compute_quantity(amount: float, price: float, fractional: bool = True) -> float:
    if price <= 0:
        raise PortfolioError("Entry price must be positive")
    if amount < 0:
        raise PortfolioError("Allocation must not be negative")
    raw = amount / price
    return raw if fractional else float(math.floor(raw))


def build_holdings(
    allocations: Sequence[Mapping[str, float]],
    entry_prices: Mapping[str, float],
    fractional: bool = True,
) -> list[Holding]:
    """Create holdings from ``[{"ticker", "amount"}]`` and entry prices."""
    holdings: list[Holding] = []
    seen = set()
    for item in allocations:
        ticker = str(item.get("ticker", "")).strip().upper()
        amount = float(item.get("amount", 0) or 0)
        if not ticker:
            raise PortfolioError("Every allocation needs a ticker")
        if ticker in seen:
            raise PortfolioError(f"Duplicate ticker in allocation: {ticker}")
        if amount <= 0:
            raise PortfolioError(f"Allocation for {ticker} must be positive")
        if ticker not in entry_prices:
            raise PortfolioError(f"Missing entry price for {ticker}")
        price = float(entry_prices[ticker])
        holdings.append(
            Holding(
                ticker=ticker,
                allocation=amount,
                entry_price=price,
                quantity=compute_quantity(amount, price, fractional),
            )
        )
        seen.add(ticker)
    return holdings


def value_holdings(holdings: Iterable[Holding], latest_prices: Mapping[str, float]) -> list[Holding]:
    for holding in holdings:
        if holding.ticker in latest_prices and latest_prices[holding.ticker] is not None:
            holding.latest_price = float(latest_prices[holding.ticker])
    return list(holdings)


def summarize(
    holdings: Iterable[Holding],
    latest_prices: Mapping[str, float],
    cash: float = 0.0,
    prev_prices: Mapping[str, float] | None = None,
) -> dict:
    prev_prices = prev_prices or {}
    for holding in holdings:
        if holding.ticker in prev_prices:
            holding.prev_close = float(prev_prices[holding.ticker])
    holdings = value_holdings(holdings, latest_prices)
    rows = [h.to_dict() for h in holdings]
    holdings_value = sum(r["current_value"] or 0.0 for r in rows)
    total_cost = sum(r["allocation"] for r in rows)
    total_value = round(holdings_value + cash, 2)
    pnl = round(holdings_value - total_cost, 2)
    pnl_pct = round(pnl / total_cost, 6) if total_cost else 0.0
    weights = {}
    weight_rows = {}
    if holdings_value > 0:
        for row in rows:
            value = row["current_value"] or 0.0
            weights[row["ticker"]] = round(value / holdings_value, 6)
    for row in rows:
        row["weight"] = round((row["current_value"] or 0.0) / total_value, 6) if total_value else 0.0
        weight_rows[row["ticker"]] = row["weight"]
    portfolio_day_change = round(sum(r["day_change"] or 0.0 for r in rows), 2)
    portfolio_prev_value = sum(
        (r["prev_close"] or r["latest_price"] or 0.0) * h.quantity
        for h, r in zip([h for h in holdings], rows)
    ) + cash
    portfolio_day_change_pct = round(portfolio_day_change / portfolio_prev_value, 6) if portfolio_prev_value else 0.0
    return {
        "holdings": rows,
        "holdings_value": round(holdings_value, 2),
        "total_cost": round(total_cost, 2),
        "cash": round(cash, 2),
        "total_value": total_value,
        "profit_loss": pnl,
        "profit_loss_pct": pnl_pct,
        "weights": weights,
        "weight": weight_rows,
        "day_change": portfolio_day_change,
        "day_change_pct": portfolio_day_change_pct,
    }


def portfolio_history(
    holdings: Iterable[Holding],
    price_history: Mapping[str, pd.Series],
    cash: float = 0.0,
) -> pd.DataFrame:
    """Daily portfolio value from aligned close-price series."""
    holdings = list(holdings)
    if not holdings:
        return pd.DataFrame(columns=["date", "holdings_value", "cash", "total_value"])

    columns = {}
    for holding in holdings:
        series = price_history.get(holding.ticker)
        if series is None:
            continue
        columns[holding.ticker] = series.astype(float) * holding.quantity

    if not columns:
        return pd.DataFrame(columns=["date", "holdings_value", "cash", "total_value"])

    frame = pd.DataFrame(columns).sort_index().ffill().dropna()
    frame["holdings_value"] = frame.sum(axis=1)
    frame["cash"] = cash
    frame["total_value"] = frame["holdings_value"] + cash
    frame.index.name = "date"
    frame = frame.reset_index()
    frame["date"] = pd.to_datetime(frame["date"]).dt.date.astype(str)
    for col in ("holdings_value", "cash", "total_value"):
        frame[col] = frame[col].round(2)
    return frame[["date", "holdings_value", "cash", "total_value"]]
