from __future__ import annotations

from investree import storage as storage_mod
from investree.jobs.refresh import _write_analysis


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
