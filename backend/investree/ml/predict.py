"""Generate next-horizon direction predictions with the stored model."""

from __future__ import annotations

import argparse
import io
import json
from collections.abc import Sequence
from datetime import UTC, datetime

import joblib
import pandas as pd

from .. import market_data
from .. import storage as storage_mod
from ..config import Settings
from ..features import FEATURE_COLUMNS, latest_feature_frame


class ModelNotFoundError(Exception):
    """Raised when no trained model artifact exists in storage."""


def load_model(storage):
    if not storage.exists(storage_mod.model_key()):
        raise ModelNotFoundError("No trained model found in storage")
    model = joblib.load(io.BytesIO(storage.get_bytes(storage_mod.model_key())))
    metadata = {}
    if storage.exists(storage_mod.model_metadata_key()):
        metadata = storage.get_json(storage_mod.model_metadata_key())
    return model, metadata


def predict_ticker(model, metadata: dict, ticker: str, frame: pd.DataFrame, prediction_date: str) -> dict:
    features = latest_feature_frame(frame)
    if features.empty:
        raise market_data.MarketDataError(f"Not enough history to compute features for {ticker}")
    latest = features.iloc[-1]
    row = latest[FEATURE_COLUMNS].to_frame().T.astype(float)
    proba = model.predict_proba(row)[0]
    classes = list(model.classes_)
    prob_up = float(proba[classes.index(1)]) if 1 in classes else 0.0
    prob_down = float(proba[classes.index(0)]) if 0 in classes else 0.0
    predicted = 1 if prob_up >= 0.5 else 0
    return {
        "ticker": ticker,
        "prediction_date": prediction_date,
        "as_of_date": str(pd.Timestamp(features.index[-1]).date()),
        "horizon_days": int(metadata.get("horizon_days", 5)),
        "predicted_class": predicted,
        "predicted_direction": "up" if predicted == 1 else "down",
        "probability_up": round(prob_up, 6),
        "probability_down": round(prob_down, 6),
        "latest_close": round(float(latest["close"]), 4),
        "model_version": metadata.get("version"),
        "data_timestamp": str(pd.Timestamp(frame.index.max()).date()),
    }


def generate_predictions(
    settings: Settings,
    storage,
    tickers: Sequence[str] | None = None,
    prediction_date: str | None = None,
    period: str | None = None,
    allow_download: bool = True,
) -> dict:
    tickers = list(tickers or settings.default_tickers)
    period = period or settings.history_period
    prediction_date = prediction_date or datetime.now(UTC).date().isoformat()

    model, metadata = load_model(storage)
    predictions: list[dict] = []
    failures: list[dict] = []
    for ticker in tickers:
        try:
            frame = market_data.load_or_download(
                storage, ticker, period=period, allow_download=allow_download
            )
            predictions.append(predict_ticker(model, metadata, ticker, frame, prediction_date))
        except Exception as exc:  # keep the batch going, record the failure
            failures.append({"ticker": ticker, "error": str(exc)})

    result = {
        "prediction_date": prediction_date,
        "generated_at": datetime.now(UTC).isoformat(),
        "model_version": metadata.get("version"),
        "horizon_days": int(metadata.get("horizon_days", settings.model_horizon_days)),
        "target_definition": metadata.get("target_definition"),
        "predictions": predictions,
        "failures": failures,
    }
    storage.put_json(storage_mod.prediction_key(prediction_date), result)
    return result


def load_predictions_for(storage, prediction_date: str) -> dict | None:
    key = storage_mod.prediction_key(prediction_date)
    if not storage.exists(key):
        return None
    return storage.get_json(key)


def load_latest_predictions(storage) -> dict | None:
    keys = [k for k in storage.list_keys(storage_mod.latest_prediction_prefix()) if k.endswith(".json")]
    if not keys:
        return None
    return storage.get_json(sorted(keys)[-1])


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Investree predictions")
    parser.add_argument("--tickers", nargs="*", default=None)
    parser.add_argument("--date", default=None)
    parser.add_argument("--period", default=None)
    args = parser.parse_args()

    settings = Settings.from_env()
    storage = storage_mod.get_storage(settings)
    result = generate_predictions(settings, storage, args.tickers, args.date, args.period)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
