from __future__ import annotations

import pytest

from investree.storage import LocalStorage, dataset_metadata_key, prediction_key, raw_key


def test_local_storage_roundtrip(tmp_path):
    storage = LocalStorage(tmp_path)
    storage.put_text("a/b.txt", "hello")
    storage.put_json("a/c.json", {"x": 1})
    assert storage.get_text("a/b.txt") == "hello"
    assert storage.get_json("a/c.json") == {"x": 1}
    assert storage.exists("a/b.txt")
    assert "a/b.txt" in storage.list_keys("a")
    storage.delete("a/b.txt")
    assert not storage.exists("a/b.txt")


def test_local_storage_relative_root(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    storage = LocalStorage(".data")
    storage.put_text("raw/ticker=AAA/ohlcv.csv", "x")
    assert storage.list_keys("raw") == ["raw/ticker=AAA/ohlcv.csv"]


def test_local_storage_blocks_path_traversal(tmp_path):
    storage = LocalStorage(tmp_path)
    with pytest.raises(ValueError):
        storage.put_text("../escape.txt", "nope")


def test_key_layout():
    assert raw_key("RELIANCE.NS", 2026, 12) == "raw/ticker=RELIANCE.NS/year=2026/month=12/ohlcv.csv"
    assert prediction_key("2026-12-08") == (
        "processed/predictions/prediction_date=2026-12-08/predictions.json"
    )
    assert dataset_metadata_key("raw") == "metadata/datasets/raw.json"
