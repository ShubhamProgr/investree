"""Train and evaluate the Random Forest direction classifier.

Evaluation uses chronological splits only. Rows are never shuffled across time,
which prevents look-ahead leakage. A majority-class baseline is reported
alongside the model so results can be interpreted honestly.
"""

from __future__ import annotations

import argparse
import io
import json
from collections.abc import Sequence
from datetime import UTC, datetime

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)

from .. import market_data
from .. import storage as storage_mod
from ..config import Settings
from ..features import FEATURE_COLUMNS, build_dataset


class TrainingError(Exception):
    """Raised when training cannot proceed."""


def collect_dataset(
    storage,
    tickers: Sequence[str],
    horizon: int,
    period: str = "5y",
    allow_download: bool = True,
) -> pd.DataFrame:
    frames: list[pd.DataFrame] = []
    for ticker in tickers:
        raw = market_data.load_or_download(storage, ticker, period=period, allow_download=allow_download)
        dataset = build_dataset(raw, horizon=horizon)
        if dataset.empty:
            continue
        dataset = dataset.copy()
        dataset["ticker"] = ticker
        frames.append(dataset)
    if not frames:
        raise TrainingError("No usable training rows were produced for the requested tickers")
    combined = pd.concat(frames).sort_index()
    combined["target"] = combined["target"].astype(int)
    return combined


def chronological_split(
    dataset: pd.DataFrame,
    train_frac: float = 0.70,
    val_frac: float = 0.15,
):
    dates = dataset.index.unique().sort_values()
    if len(dates) < 10:
        raise TrainingError("Not enough distinct dates to split chronologically")
    train_end = max(1, int(len(dates) * train_frac))
    val_end = max(train_end + 1, int(len(dates) * (train_frac + val_frac)))
    val_end = min(val_end, len(dates) - 1)

    train = dataset[dataset.index < dates[train_end]]
    val = dataset[(dataset.index >= dates[train_end]) & (dataset.index < dates[val_end])]
    test = dataset[dataset.index >= dates[val_end]]
    if train.empty or val.empty or test.empty:
        raise TrainingError("Chronological split produced an empty partition")
    return train, val, test, {
        "train": [str(dates[0].date()), str(dates[train_end - 1].date())],
        "validation": [str(dates[train_end].date()), str(dates[val_end - 1].date())],
        "test": [str(dates[val_end].date()), str(dates[-1].date())],
    }


def _evaluate(model, frame: pd.DataFrame) -> dict[str, object]:
    if frame.empty:
        return {"rows": 0}
    y_true = frame["target"].astype(int)
    y_pred = model.predict(frame[FEATURE_COLUMNS])
    result: dict[str, object] = {
        "rows": len(frame),
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 6),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 6),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 6),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 6),
        "confusion_matrix": confusion_matrix(y_true, y_pred, labels=[0, 1]).tolist(),
    }
    try:
        proba = model.predict_proba(frame[FEATURE_COLUMNS])
        classes = list(model.classes_)
        if 1 in classes and len(classes) > 1:
            result["roc_auc"] = round(float(roc_auc_score(y_true, proba[:, classes.index(1)])), 6)
    except ValueError:
        result["roc_auc"] = None
    return result


def _baseline(frame: pd.DataFrame) -> dict[str, object]:
    if frame.empty:
        return {"rows": 0}
    majority = int(frame["target"].mode().iloc[0])
    y_true = frame["target"].astype(int)
    y_pred = np.full(len(frame), majority)
    return {
        "rows": len(frame),
        "majority_class": majority,
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 6),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 6),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 6),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 6),
    }


def train_model(
    settings: Settings,
    storage,
    tickers: Sequence[str] | None = None,
    horizon: int | None = None,
    period: str | None = None,
    allow_download: bool = True,
) -> dict:
    tickers = list(tickers or settings.default_tickers)
    horizon = horizon or settings.model_horizon_days
    period = period or settings.history_period

    dataset = collect_dataset(storage, tickers, horizon, period, allow_download=allow_download)
    train, val, test, split_ranges = chronological_split(dataset)

    model = RandomForestClassifier(
        n_estimators=300,
        max_depth=8,
        min_samples_leaf=20,
        max_features="sqrt",
        class_weight="balanced",
        random_state=settings.random_state,
        n_jobs=-1,
    )
    model.fit(train[FEATURE_COLUMNS], train["target"].astype(int))

    version = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    metadata = {
        "model": "random-forest",
        "version": version,
        "trained_at": datetime.now(UTC).isoformat(),
        "horizon_days": horizon,
        "target_definition": (
            "1 if adjusted close after horizon > current adjusted close, "
            "else 0 (flat treated as down)"
        ),
        "features": FEATURE_COLUMNS,
        "tickers": tickers,
        "rows": len(dataset),
        "split_ranges": split_ranges,
        "random_state": settings.random_state,
        "evaluation": {
            "validation": _evaluate(model, val),
            "test": _evaluate(model, test),
        },
        "baseline": {
            "validation": _baseline(val),
            "test": _baseline(test),
        },
        "limitations": (
            "Directional accuracy on noisy daily data is low; probabilities are not price targets "
            "and this is not financial advice."
        ),
    }

    buffer = io.BytesIO()
    joblib.dump(model, buffer)
    storage.put_bytes(storage_mod.model_key(), buffer.getvalue(), "application/octet-stream")
    storage.put_json(storage_mod.model_metadata_key(), metadata)
    return metadata


def main() -> None:
    parser = argparse.ArgumentParser(description="Train the Investree Random Forest model")
    parser.add_argument("--tickers", nargs="*", default=None)
    parser.add_argument("--horizon", type=int, default=None)
    parser.add_argument("--period", default=None)
    args = parser.parse_args()

    settings = Settings.from_env()
    storage = storage_mod.get_storage(settings)
    metadata = train_model(settings, storage, args.tickers, args.horizon, args.period)
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()
