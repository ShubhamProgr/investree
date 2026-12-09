from __future__ import annotations

import numpy as np
import pandas as pd

from investree.features import FEATURE_COLUMNS, add_features, add_target, build_dataset


def test_features_have_expected_columns(frame):
    out = add_features(frame)
    for column in FEATURE_COLUMNS:
        assert column in out.columns
    assert out["rsi_14"].dropna().between(0, 100).all()


def test_target_uses_future_close(frame):
    horizon = 5
    out = add_target(frame, horizon=horizon)
    future = frame["close"].shift(-horizon)
    expected = (future > frame["close"]).astype(int)
    valid = future.notna()
    assert (out.loc[valid, "target"].astype(int) == expected[valid]).all()
    assert out["target"].tail(horizon).isna().all()


def test_flat_prices_are_not_up():
    index = pd.bdate_range("2024-01-01", periods=60, name="date")
    flat = pd.DataFrame(
        {
            "open": 10.0,
            "high": 10.0,
            "low": 10.0,
            "close": 10.0,
            "adj_close": 10.0,
            "volume": 1000.0,
        },
        index=index,
    )
    out = add_target(add_features(flat), horizon=5).dropna(subset=FEATURE_COLUMNS)
    assert not out.empty
    assert (out["target"] == 0).all()


def test_build_dataset_drops_incomplete_rows(frame):
    dataset = build_dataset(frame, horizon=5)
    assert not dataset.empty
    assert not dataset[FEATURE_COLUMNS].isna().any().any()
    # The final `horizon` rows cannot have a known target.
    assert dataset.index.max() < frame.index.max()


def test_no_lookahead_in_features(frame):
    """Features at a row must not change when future prices change."""
    horizon = 10
    base = add_features(frame)
    mutated = frame.copy()
    mutated.iloc[-horizon:, mutated.columns.get_loc("close")] *= 5
    changed = add_features(mutated)
    cutoff = frame.index[-horizon - 1]
    pd.testing.assert_frame_equal(base.loc[:cutoff], changed.loc[:cutoff])
    assert not np.allclose(base["return_1d"].iloc[-horizon:], changed["return_1d"].iloc[-horizon:])
