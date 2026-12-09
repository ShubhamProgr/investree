from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

BACKEND = Path(__file__).resolve().parent.parent
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from investree import market_data  # noqa: E402
from investree.storage import LocalStorage  # noqa: E402


def make_frame(seed: int = 0, periods: int = 300, start: str = "2024-01-01") -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    index = pd.bdate_range(start, periods=periods, name="date")
    returns = rng.normal(0.0004, 0.012, periods)
    close = 100 * np.exp(np.cumsum(returns))
    open_ = close * (1 + rng.normal(0, 0.002, periods))
    high = np.maximum(open_, close) * (1 + np.abs(rng.normal(0, 0.003, periods)))
    low = np.minimum(open_, close) * (1 - np.abs(rng.normal(0, 0.003, periods)))
    volume = rng.integers(100_000, 1_000_000, periods).astype(float)
    return pd.DataFrame(
        {
            "open": open_,
            "high": high,
            "low": low,
            "close": close,
            "adj_close": close,
            "volume": volume,
        },
        index=index,
    )


@pytest.fixture
def frame() -> pd.DataFrame:
    return make_frame()


@pytest.fixture
def storage(tmp_path) -> LocalStorage:
    return LocalStorage(tmp_path / "data")


@pytest.fixture
def seeded_storage(storage, frame):
    for ticker in ("AAA", "BBB", "CCC"):
        market_data.save_raw(storage, ticker, make_frame(seed=hash(ticker) % 1000))
    return storage
