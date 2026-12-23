"""Object storage abstraction.

Production uses Amazon S3. Local development uses a directory on disk with the
exact same key layout, so the application code never branches on the backend.
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any, Protocol


class Storage(Protocol):
    def put_bytes(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None: ...
    def get_bytes(self, key: str) -> bytes: ...
    def exists(self, key: str) -> bool: ...
    def delete(self, key: str) -> None: ...
    def list_keys(self, prefix: str = "") -> list[str]: ...


class BaseStorage:
    """Shared text/JSON helpers built on top of the byte-level interface."""

    def put_bytes(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        raise NotImplementedError

    def get_bytes(self, key: str) -> bytes:
        raise NotImplementedError

    def exists(self, key: str) -> bool:
        raise NotImplementedError

    def delete(self, key: str) -> None:
        raise NotImplementedError

    def list_keys(self, prefix: str = "") -> list[str]:
        raise NotImplementedError

    def put_text(self, key: str, text: str, content_type: str = "text/plain; charset=utf-8") -> None:
        self.put_bytes(key, text.encode("utf-8"), content_type)

    def get_text(self, key: str) -> str:
        return self.get_bytes(key).decode("utf-8")

    def put_json(self, key: str, obj: Any) -> None:
        self.put_text(key, json.dumps(obj, indent=2, default=str), "application/json")

    def get_json(self, key: str) -> Any:
        return json.loads(self.get_text(key))


class LocalStorage(BaseStorage):
    """Filesystem-backed storage used for local development and tests."""

    def __init__(self, root: str | Path):
        self.root = Path(root)

    def _path(self, key: str) -> Path:
        safe = key.lstrip("/").replace("\\", "/")
        path = (self.root / safe).resolve()
        root = self.root.resolve()
        if root != path and root not in path.parents:
            raise ValueError(f"Key escapes storage root: {key}")
        return path

    def put_bytes(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        # Write atomically so concurrent readers never see a partial file.
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_bytes(data)
        tmp.replace(path)

    def get_bytes(self, key: str) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise FileNotFoundError(f"No object at key: {key}")
        return path.read_bytes()

    def exists(self, key: str) -> bool:
        return self._path(key).is_file()

    def delete(self, key: str) -> None:
        path = self._path(key)
        if path.is_file():
            path.unlink()

    def list_keys(self, prefix: str = "") -> list[str]:
        root = self.root.resolve()
        base = self._path(prefix) if prefix else root
        if not base.exists():
            return []
        if base.is_file():
            return [prefix]
        keys = []
        for path in base.rglob("*"):
            if path.is_file() and not path.name.endswith(".tmp"):
                keys.append(str(path.relative_to(root)).replace("\\", "/"))
        return sorted(keys)


class S3Storage(BaseStorage):
    """Amazon S3-backed storage."""

    def __init__(self, bucket: str, region: str | None = None, client: Any = None):
        import boto3

        self.bucket = bucket
        self.client = client or boto3.client("s3", region_name=region)

    def put_bytes(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def get_bytes(self, key: str) -> bytes:
        obj = self.client.get_object(Bucket=self.bucket, Key=key)
        return obj["Body"].read()

    def exists(self, key: str) -> bool:
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
            return True
        except Exception:
            return False

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def list_keys(self, prefix: str = "") -> list[str]:
        keys: list[str] = []
        paginator = self.client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=self.bucket, Prefix=prefix):
            for item in page.get("Contents", []):
                keys.append(item["Key"])
        return sorted(keys)


def get_storage(settings) -> Storage:
    if settings.storage_backend == "s3":
        return S3Storage(settings.s3_bucket, settings.aws_region)
    return LocalStorage(settings.local_data_dir)


# ---------------------------------------------------------------------------
# Key layout — three top-level folders that form the data lake.
#
#   raw/        original OHLCV downloaded from yfinance (untouched)
#   processed/  derived data: features, trained models, predictions
#   metadata/   dataset manifests and model metadata (source, symbols,
#               period, last-update timestamp, version)
# ---------------------------------------------------------------------------

RAW = "raw"
PROCESSED = "processed"
METADATA = "metadata"


def raw_key(ticker: str, year: int, month: int) -> str:
    return f"{RAW}/ticker={ticker}/year={year:04d}/month={month:02d}/ohlcv.csv"


def processed_key(ticker: str, year: int, month: int) -> str:
    return f"{PROCESSED}/ticker={ticker}/year={year:04d}/month={month:02d}/features.csv"


def model_key() -> str:
    return f"{PROCESSED}/models/random-forest/model.joblib"


def model_metadata_key() -> str:
    return f"{METADATA}/models/random-forest/model_metadata.json"


def prediction_key(prediction_date: str) -> str:
    return f"{PROCESSED}/predictions/prediction_date={prediction_date}/predictions.json"


def latest_prediction_prefix() -> str:
    return f"{PROCESSED}/predictions/"


def fundamentals_key(ticker: str) -> str:
    return f"{METADATA}/fundamentals/ticker={ticker}/info.json"


def dataset_metadata_key(dataset: str) -> str:
    """Manifest describing a dataset (``raw`` or ``processed``)."""
    return f"{METADATA}/datasets/{dataset}.json"


def returns_key() -> str:
    return f"{PROCESSED}/analysis/returns.csv"


def correlation_key() -> str:
    return f"{PROCESSED}/analysis/correlation.csv"


def covariance_key() -> str:
    return f"{PROCESSED}/analysis/covariance.csv"


def volatility_key() -> str:
    return f"{PROCESSED}/analysis/volatility.json"


def portfolio_performance_key() -> str:
    return f"{PROCESSED}/portfolio/performance.json"


def read_csv(storage: Storage, key: str):
    import pandas as pd

    frame = pd.read_csv(io.BytesIO(storage.get_bytes(key)), index_col=0)
    if not frame.empty:
        try:
            frame.index = pd.to_datetime(frame.index)
        except (ValueError, TypeError):
            pass
    return frame


def write_csv(storage: Storage, key: str, df) -> None:
    storage.put_bytes(key, df.to_csv(index=True).encode("utf-8"), "text/csv")
