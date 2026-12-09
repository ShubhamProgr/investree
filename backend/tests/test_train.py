from __future__ import annotations

from investree import storage as storage_mod
from investree.config import Settings
from investree.ml import predict as predict_mod
from investree.ml import train as train_mod


def _settings(tmp_path):
    return Settings(
        use_local_storage=True,
        local_data_dir=tmp_path / "data",
        sqlite_path=tmp_path / "train.db",
        default_tickers=["AAA", "BBB", "CCC"],
        model_horizon_days=5,
    )


def test_train_and_predict(tmp_path, seeded_storage):
    settings = _settings(tmp_path)
    metadata = train_mod.train_model(
        settings,
        seeded_storage,
        tickers=["AAA", "BBB", "CCC"],
        horizon=5,
        allow_download=False,
    )
    assert metadata["horizon_days"] == 5
    assert metadata["evaluation"]["test"]["rows"] > 0
    assert "roc_auc" in metadata["evaluation"]["test"]
    assert seeded_storage.exists(storage_mod.model_key())
    assert seeded_storage.exists(storage_mod.model_metadata_key())

    result = predict_mod.generate_predictions(
        settings,
        seeded_storage,
        tickers=["AAA", "BBB", "CCC"],
        prediction_date="2026-12-08",
        allow_download=False,
    )
    assert len(result["predictions"]) == 3
    assert result["predictions"][0]["probability_up"] + result["predictions"][0]["probability_down"] == 1.0
    assert seeded_storage.exists(storage_mod.prediction_key("2026-12-08"))

    latest = predict_mod.load_latest_predictions(seeded_storage)
    assert latest["prediction_date"] == "2026-12-08"
