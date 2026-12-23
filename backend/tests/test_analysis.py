from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from investree import analysis
from investree import storage as storage_mod
from investree.jobs.refresh import _write_analysis


def _prices_from_returns(returns: pd.DataFrame, start: float = 100.0) -> pd.DataFrame:
    index = pd.bdate_range("2024-01-01", periods=len(returns) + 1, name="date")
    baseline = pd.DataFrame(
        np.ones((1, returns.shape[1])), columns=returns.columns
    )
    frame = pd.concat([baseline, (1.0 + returns.reset_index(drop=True)).cumprod()], ignore_index=True)
    frame.index = index
    return start * frame


def _return_frame(seed: int = 7, periods: int = 120) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    return pd.DataFrame(
        {
            "AAA": rng.normal(0.0005, 0.012, periods),
            "BBB": rng.normal(0.0003, 0.010, periods),
        }
    )


def test_max_drawdown_known_path():
    assert analysis.max_drawdown(pd.Series([100, 120, 90, 110])) == pytest.approx(-0.25)


def test_resolve_horizon_and_invalid():
    assert analysis.resolve_horizon(None) == ("5d", 5)
    assert analysis.resolve_horizon("1M") == ("1m", 21)
    assert analysis.resolve_horizon("1y") == ("1y", 252)
    with pytest.raises(ValueError):
        analysis.resolve_horizon("3d")


def test_stock_risk_metrics_hybrid_and_statistical(frame):
    hybrid = analysis.stock_risk_metrics(frame, horizon="5d", ml_probability_down=0.4)
    assert hybrid["method"] == "hybrid"
    assert hybrid["ml_weight"] == pytest.approx(0.5)
    assert 0.0 <= hybrid["risk_probability"] <= 1.0
    assert hybrid["risk_tier"] in {"Low", "Moderate", "High"}

    monthly = analysis.stock_risk_metrics(frame, horizon="1m", ml_probability_down=0.4)
    assert monthly["method"] == "hybrid"
    assert monthly["ml_weight"] == pytest.approx(0.25)

    yearly = analysis.stock_risk_metrics(frame, horizon="1y", ml_probability_down=0.4)
    assert yearly["method"] == "statistical_only"
    assert yearly["ml_weight"] == 0.0

    statistical = analysis.stock_risk_metrics(frame, horizon="5d", ml_probability_down=None)
    assert statistical["method"] == "statistical_only"
    assert statistical["ml_probability_down"] is None
    assert statistical["risk_probability"] == pytest.approx(
        statistical["statistical_loss_prob"]
    )


def test_portfolio_matches_hand_computed_volatility():
    returns = _return_frame()
    prices = _prices_from_returns(returns)
    allocations = [
        {"ticker": "AAA", "amount": 5000},
        {"ticker": "BBB", "amount": 5000},
    ]
    preview = analysis.portfolio_risk_preview(
        prices, allocations, starting_cash=10000, horizon="5d", n_sims=2000
    )
    weights = np.array([0.5, 0.5])
    mu = returns.mean().to_numpy()
    cov = np.atleast_2d(np.cov(returns.to_numpy(), rowvar=False, ddof=1))
    expected_daily_vol = np.sqrt(float(weights @ cov @ weights))
    expected_annual = expected_daily_vol * np.sqrt(252)
    assert preview["volatility"]["daily"] == pytest.approx(expected_daily_vol, rel=1e-4)
    assert preview["volatility"]["annualised"] == pytest.approx(expected_annual, rel=1e-4)
    assert preview["risk_tier"] == analysis.risk_tier(expected_annual)
    assert preview["concentration"]["hhi"] == pytest.approx(0.5, abs=1e-4)
    assert preview["total_allocated"] == pytest.approx(10000)
    assert preview["unused_cash"] == pytest.approx(0)
    assert preview["cvar_95"]["horizon_pct"] >= preview["var_95"]["horizon_pct"] >= 0.0


def test_portfolio_diversification_and_correlation_warnings():
    returns = _return_frame()
    returns["BBB"] = -0.4 * returns["AAA"] + np.random.default_rng(3).normal(0, 0.004, len(returns))
    prices = _prices_from_returns(returns)
    allocations = [
        {"ticker": "AAA", "amount": 5000},
        {"ticker": "BBB", "amount": 5000},
    ]
    diversified = analysis.portfolio_risk_preview(
        prices, allocations, starting_cash=10000, horizon="5d", n_sims=1000
    )
    assert diversified["diversification"]["ratio"] > 1.0
    assert diversified["diversification"]["benefit_abs"] > 0.0
    assert diversified["diversification"]["high_correlation_pairs"] == []

    correlated_returns = _return_frame()
    correlated_returns["BBB"] = correlated_returns["AAA"] + np.random.default_rng(5).normal(
        0, 0.0005, len(correlated_returns)
    )
    correlated_prices = _prices_from_returns(correlated_returns)
    correlated = analysis.portfolio_risk_preview(
        correlated_prices, allocations, starting_cash=10000, horizon="5d", n_sims=1000
    )
    pairs = correlated["diversification"]["high_correlation_pairs"]
    assert len(pairs) == 1
    assert {pairs[0]["a"], pairs[0]["b"]} == {"AAA", "BBB"}
    assert pairs[0]["correlation"] >= 0.70


def test_portfolio_monte_carlo_deterministic():
    prices = _prices_from_returns(_return_frame())
    allocations = [
        {"ticker": "AAA", "amount": 6000},
        {"ticker": "BBB", "amount": 4000},
    ]
    first = analysis.portfolio_risk_preview(
        prices, allocations, starting_cash=10000, horizon="1m", seed=42
    )
    second = analysis.portfolio_risk_preview(
        prices, allocations, starting_cash=10000, horizon="1m", seed=42
    )
    assert first["var_95"] == second["var_95"]
    assert first["cvar_95"] == second["cvar_95"]
    assert first["loss_probability"] == second["loss_probability"]


def test_portfolio_single_stock_and_singular_covariance():
    returns = _return_frame()
    prices = _prices_from_returns(returns)
    single = analysis.portfolio_risk_preview(
        prices, [{"ticker": "AAA", "amount": 10000}], starting_cash=10000, horizon="5d"
    )
    assert single["diversification"]["average_pairwise_correlation"] is None
    assert single["diversification"]["high_correlation_pairs"] == []
    assert single["diversification"]["benefit_pct"] == pytest.approx(0.0)
    assert single["concentration"]["hhi"] == pytest.approx(1.0, abs=1e-4)

    identical = pd.DataFrame(
        {"AAA": returns["AAA"], "BBB": returns["AAA"]}
    )
    singular_prices = _prices_from_returns(identical)
    singular = analysis.portfolio_risk_preview(
        singular_prices,
        [{"ticker": "AAA", "amount": 5000}, {"ticker": "BBB", "amount": 5000}],
        starting_cash=10000,
        horizon="5d",
        n_sims=500,
    )
    assert singular["volatility"]["annualised"] >= 0.0


def test_sample_correlated_returns_eigen_fallback(monkeypatch):
    def _raise(_):
        raise np.linalg.LinAlgError("singular")

    monkeypatch.setattr(np.linalg, "cholesky", _raise)
    draws = analysis._sample_correlated_returns(
        [0.001, 0.002], [[0.0001, 0.0], [0.0, 0.0002]], 5, n_sims=100, seed=1
    )
    assert draws.shape == (100, 2)


def test_analysis_is_persisted(seeded_storage):
    tickers = ["AAA", "BBB", "CCC"]
    result = _write_analysis(seeded_storage, tickers)

    for key in (
        storage_mod.returns_key(),
        storage_mod.correlation_key(),
        storage_mod.covariance_key(),
        storage_mod.volatility_key(),
        storage_mod.portfolio_performance_key(),
    ):
        assert seeded_storage.exists(key)
        assert key in result["objects"]

    correlation = storage_mod.read_csv(seeded_storage, storage_mod.correlation_key())
    assert list(correlation.columns) == tickers
    assert list(correlation.index) == tickers

    covariance = storage_mod.read_csv(seeded_storage, storage_mod.covariance_key())
    assert list(covariance.columns) == tickers

    volatility = seeded_storage.get_json(storage_mod.volatility_key())
    assert set(volatility) == set(tickers)

    performance = seeded_storage.get_json(storage_mod.portfolio_performance_key())
    assert set(performance["tickers"]) == set(tickers)
    assert abs(sum(performance["weights"].values()) - 1.0) < 1e-4
    assert performance["observations"] > 0


def test_analysis_skips_single_ticker(seeded_storage):
    result = _write_analysis(seeded_storage, ["AAA"])
    assert result["objects"] == []
    assert result.get("skipped")
