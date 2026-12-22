from __future__ import annotations

import pandas as pd
import pytest

from investree import analysis, portfolio


def test_compute_quantity_fractional_and_whole():
    assert portfolio.compute_quantity(100, 40) == pytest.approx(2.5)
    assert portfolio.compute_quantity(100, 40, fractional=False) == 2


def test_build_holdings_rejects_duplicates_and_missing_prices():
    with pytest.raises(portfolio.PortfolioError):
        portfolio.build_holdings(
            [{"ticker": "AAA", "amount": 10}, {"ticker": "AAA", "amount": 10}],
            {"AAA": 5},
        )
    with pytest.raises(portfolio.PortfolioError):
        portfolio.build_holdings([{"ticker": "AAA", "amount": 10}], {})


def test_summarize_known_prices():
    holdings = portfolio.build_holdings(
        [{"ticker": "AAA", "amount": 400}, {"ticker": "BBB", "amount": 600}],
        {"AAA": 100, "BBB": 50},
    )
    summary = portfolio.summarize(holdings, {"AAA": 110, "BBB": 40}, cash=100)
    assert summary["holdings_value"] == pytest.approx(440 + 480)
    assert summary["total_cost"] == pytest.approx(1000)
    assert summary["total_value"] == pytest.approx(1020)
    assert summary["profit_loss"] == pytest.approx(-80)
    assert summary["cash"] == pytest.approx(100)
    assert summary["weights"]["AAA"] == pytest.approx(440 / 920, rel=1e-4)


def test_summarize_day_change_and_weight():
    holdings = portfolio.build_holdings([{"ticker": "AAA", "amount": 400}], {"AAA": 100})
    summary = portfolio.summarize(
        holdings,
        {"AAA": 110},
        cash=100,
        prev_prices={"AAA": 100},
    )
    holding = summary["holdings"][0]
    assert holding["day_change"] == pytest.approx(40)
    assert holding["day_change_pct"] == pytest.approx(0.1)
    assert holding["weight"] == pytest.approx(440 / 540)
    assert summary["day_change"] == pytest.approx(40)


def test_portfolio_history_values():
    holdings = portfolio.build_holdings([{"ticker": "AAA", "amount": 100}], {"AAA": 10})
    prices = pd.Series([10.0, 11.0, 12.0], index=pd.to_datetime(["2024-01-01", "2024-01-02", "2024-01-03"]))
    history = portfolio.portfolio_history(holdings, {"AAA": prices}, cash=50)
    assert list(history["total_value"]) == [150.0, 160.0, 170.0]
    assert list(history["date"]) == ["2024-01-01", "2024-01-02", "2024-01-03"]


def test_concentration_and_correlation():
    weights = analysis.equal_weight(["AAA", "BBB", "CCC", "DDD"])
    result = analysis.concentration(weights)
    assert result["effective_holdings"] == pytest.approx(4.0)

    index = pd.bdate_range("2024-01-01", periods=50)
    prices = pd.DataFrame(
        {
            "AAA": [10 + i for i in range(50)],
            "BBB": [20 + 2 * i for i in range(50)],
        },
        index=index,
    )
    corr = analysis.correlation_matrix(prices)
    assert corr.loc["AAA", "AAA"] == pytest.approx(1.0)
    assert corr.loc["AAA", "BBB"] > 0.99
