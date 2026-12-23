"""Idempotent market-data refresh and prediction workflow.

This is the single entry point used by the local CLI, the EventBridge-scheduled
Lambda, and (optionally) an ECS Fargate task. Rerunning for the same date
overwrites the same storage keys instead of creating duplicates.
"""

from __future__ import annotations

import argparse
import json
from collections.abc import Sequence
from datetime import UTC, datetime

from .. import analysis, market_data
from .. import storage as storage_mod
from ..config import Settings
from ..features import add_features
from ..ml import predict as predict_mod
from ..ml import train as train_mod


def _write_processed(storage, tickers: Sequence[str]) -> dict:
    stored, failures = [], []
    for ticker in tickers:
        try:
            raw = market_data.load_raw(storage, ticker)
            if raw is None or raw.empty:
                continue
            features = add_features(raw)
            key = market_data.save_processed(storage, ticker, features)
            stored.append({"ticker": ticker, "key": key})
        except Exception as exc:
            failures.append({"ticker": ticker, "error": str(exc)})
    return {"stored": stored, "failures": failures}


def _write_analysis(storage, tickers: Sequence[str]) -> dict:
    """Persist returns, volatility, correlation, covariance, and portfolio metrics."""
    try:
        prices = market_data.price_history(storage, list(tickers), allow_download=False)
    except Exception as exc:
        return {"objects": [], "failures": [{"error": str(exc)}]}

    if prices.empty or len(prices.columns) < 2:
        return {"objects": [], "failures": [], "skipped": "not enough tickers"}

    returns = analysis.returns_from_prices(prices)
    if returns.empty:
        return {"objects": [], "failures": [], "skipped": "no returns"}

    correlation = analysis.correlation_matrix(prices)
    covariance = analysis.covariance_matrix(prices)
    volatility = analysis.volatility_summary(prices)
    weights = analysis.equal_weight(list(prices.columns))
    performance = analysis.portfolio_performance(prices, weights)

    written = [
        storage_mod.returns_key(),
        storage_mod.correlation_key(),
        storage_mod.covariance_key(),
        storage_mod.volatility_key(),
        storage_mod.portfolio_performance_key(),
    ]
    storage_mod.write_csv(storage, storage_mod.returns_key(), returns)
    storage_mod.write_csv(storage, storage_mod.correlation_key(), correlation)
    storage_mod.write_csv(storage, storage_mod.covariance_key(), covariance)
    storage.put_json(storage_mod.volatility_key(), volatility)
    storage.put_json(storage_mod.portfolio_performance_key(), performance)
    return {"objects": written, "failures": []}


def _write_dataset_metadata(storage, settings, market: dict, processed: dict, analysis_result: dict) -> dict:
    """Record dataset manifests under metadata/ (source, symbols, period, version)."""
    now = datetime.now(UTC)
    version = now.strftime("%Y%m%dT%H%M%SZ")
    timestamp = now.isoformat()

    raw_meta = {
        "dataset": "raw",
        "description": "Original OHLCV downloaded from Yahoo Finance (yfinance).",
        "source": "yfinance",
        "symbols": sorted({row["ticker"] for row in market.get("stored", [])}),
        "period": settings.history_period,
        "last_updated": timestamp,
        "version": version,
        "storage_prefix": f"{storage_mod.RAW}/",
        "objects": [row.get("key") for row in market.get("stored", [])],
        "failures": market.get("failures", []),
    }
    processed_meta = {
        "dataset": "processed",
        "description": "Engineered features derived from the raw OHLCV data.",
        "source": "derived",
        "symbols": sorted({row["ticker"] for row in processed.get("stored", [])}),
        "period": settings.history_period,
        "last_updated": timestamp,
        "version": version,
        "storage_prefix": f"{storage_mod.PROCESSED}/",
        "objects": [row.get("key") for row in processed.get("stored", [])],
        "analysis_objects": analysis_result.get("objects", []),
        "failures": processed.get("failures", []),
    }
    storage.put_json(storage_mod.dataset_metadata_key("raw"), raw_meta)
    storage.put_json(storage_mod.dataset_metadata_key("processed"), processed_meta)
    return {"raw": raw_meta, "processed": processed_meta}


def run_refresh(
    settings: Settings | None = None,
    storage=None,
    tickers: Sequence[str] | None = None,
    horizon: int | None = None,
    retrain: bool = False,
    predict: bool = True,
) -> dict:
    settings = settings or Settings.from_env()
    storage = storage or storage_mod.get_storage(settings)
    tickers = list(tickers or settings.default_tickers)
    horizon = horizon or settings.model_horizon_days
    started = datetime.now(UTC).isoformat()

    market = market_data.refresh_tickers(storage, tickers, period=settings.history_period)
    fundamentals_result: dict = {"count": 0, "error": None}
    try:
        stored_tickers = [row["ticker"] for row in market["stored"]]
        fundamentals_lookup = market_data.bulk_load_fundamentals(
            storage, stored_tickers, allow_fetch=True
        )
        fundamentals_result = {"count": len(fundamentals_lookup), "error": None}
    except Exception as exc:
        fundamentals_result = {"count": 0, "error": str(exc)}
    processed = _write_processed(storage, [row["ticker"] for row in market["stored"]])
    analysis_result = _write_analysis(storage, [row["ticker"] for row in market["stored"]])
    dataset_metadata = _write_dataset_metadata(storage, settings, market, processed, analysis_result)

    model_exists = storage.exists(storage_mod.model_key())
    training = {"ran": False, "reason": "model already exists"}
    if retrain or not model_exists:
        try:
            metadata = train_mod.train_model(
                settings, storage, tickers=tickers, horizon=horizon, allow_download=False
            )
            training = {"ran": True, "version": metadata.get("version")}
            model_exists = True
        except Exception as exc:
            training = {"ran": False, "error": str(exc)}

    prediction_result = None
    if predict and model_exists:
        try:
            prediction_result = predict_mod.generate_predictions(
                settings, storage, tickers=tickers, allow_download=False
            )
        except Exception as exc:
            prediction_result = {"error": str(exc)}

    return {
        "started_at": started,
        "finished_at": datetime.now(UTC).isoformat(),
        "tickers": tickers,
        "market": market,
        "fundamentals": fundamentals_result,
        "processed": processed,
        "analysis": analysis_result,
        "metadata": dataset_metadata,
        "training": training,
        "predictions": {
            "prediction_date": (prediction_result or {}).get("prediction_date"),
            "count": len((prediction_result or {}).get("predictions", []) or []),
            "failures": (prediction_result or {}).get("failures", []),
            "error": (prediction_result or {}).get("error"),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Refresh market data and predictions")
    parser.add_argument("--tickers", nargs="*", default=None)
    parser.add_argument("--horizon", type=int, default=None)
    parser.add_argument("--retrain", action="store_true")
    parser.add_argument("--no-predict", action="store_true")
    args = parser.parse_args()

    settings = Settings.from_env()
    result = run_refresh(
        settings,
        tickers=args.tickers,
        horizon=args.horizon,
        retrain=args.retrain,
        predict=not args.no_predict,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
