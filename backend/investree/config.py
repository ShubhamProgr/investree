"""Environment-based configuration.

Every value is read from the environment so the same code runs locally, in
Lambda, and in an ECS Fargate task. A ``.env`` file is loaded when available.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _load_dotenv() -> None:
    try:
        from dotenv import load_dotenv
    except Exception:  # pragma: no cover - optional dependency
        return
    # Load the single repo-level .env shared by the backend and frontend.
    repo_root = Path(__file__).resolve().parents[2]
    load_dotenv(repo_root / ".env")
    # Also honour a local override or the working directory if present.
    load_dotenv()


_load_dotenv()


def _bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return int(raw)


def _csv(name: str, default: list[str]) -> list[str]:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return list(default)
    return [item.strip() for item in raw.split(",") if item.strip()]


DEFAULT_TICKERS = [
    "RELIANCE.NS",
    "TCS.NS",
    "INFY.NS",
    "HDFCBANK.NS",
    "ICICIBANK.NS",
    "KOTAKBANK.NS",
    "HCLTECH.NS",
    "LT.NS",
    "ITC.NS",
    "SBIN.NS",
    "BHARTIARTL.NS",
    "ASIANPAINT.NS",
    "BAJFINANCE.NS",
    "BAJAJFINSV.NS",
    "HINDUNILVR.NS",
    "MARUTI.NS",
    "NESTLEIND.NS",
    "NTPC.NS",
    "ONGC.NS",
    "POWERGRID.NS",
    "TITAN.NS",
    "ULTRACEMCO.NS",
    "WIPRO.NS",
    "TECHM.NS",
    "SUNPHARMA.NS",
    "ADANIENT.NS",
    "DIVISLAB.NS",
    "EICHERMOT.NS",
    "APOLLOHOSP.NS",
    "GRASIM.NS",
    "JSWSTEEL.NS",
    "TATASTEEL.NS",
    "DRREDDY.NS",
    "HEROMOTOCO.NS",
    "CIPLA.NS",
    "COALINDIA.NS",
    "HDFCLIFE.NS",
    "HINDALCO.NS",
    "INDUSINDBK.NS",
    "BAJAJ-AUTO.NS",
    "BRITANNIA.NS",
    "SBILIFE.NS",
    "UPL.NS",
    "AXISBANK.NS",
    "SHREECEM.NS",
    "TATACONSUM.NS",
    "M&M.NS",
    "HAL.NS",
    "DLF.NS",
    "ABB.NS",
]


@dataclass(frozen=True)
class Settings:
    """Runtime settings for the Investree backend."""

    aws_region: str = "us-east-1"
    s3_bucket: str | None = None
    use_local_storage: bool = True
    local_data_dir: Path = field(default_factory=lambda: Path(".data"))

    supabase_url: str | None = None
    supabase_key: str | None = None
    sqlite_path: Path = field(default_factory=lambda: Path(".data/investree.db"))

    model_horizon_days: int = 5
    default_tickers: list[str] = field(default_factory=lambda: list(DEFAULT_TICKERS))
    random_state: int = 42
    history_period: str = "5y"

    refresh_token: str | None = None
    api_key: str | None = None
    flask_host: str = "0.0.0.0"
    flask_port: int = 5000
    flask_debug: bool = False

    @property
    def storage_backend(self) -> str:
        return "local" if self.use_local_storage or not self.s3_bucket else "s3"

    @property
    def database_backend(self) -> str:
        return "supabase" if self.supabase_url and self.supabase_key else "sqlite"

    @classmethod
    def from_env(cls) -> Settings:
        local_dir = Path(os.getenv("LOCAL_DATA_DIR", ".data"))
        return cls(
            aws_region=os.getenv("AWS_REGION", os.getenv("AWS_DEFAULT_REGION", "us-east-1")),
            s3_bucket=os.getenv("INVESTREE_S3_BUCKET") or os.getenv("S3_BUCKET"),
            use_local_storage=_bool("USE_LOCAL_STORAGE", default=not bool(os.getenv("INVESTREE_S3_BUCKET"))),
            local_data_dir=local_dir,
            supabase_url=os.getenv("SUPABASE_URL"),
            supabase_key=os.getenv("SUPABASE_KEY") or os.getenv("SUPABASE_SERVICE_KEY"),
            sqlite_path=Path(os.getenv("SQLITE_PATH", str(local_dir / "investree.db"))),
            model_horizon_days=_int("MODEL_HORIZON_DAYS", 5),
            default_tickers=_csv("INVESTREE_TICKERS", DEFAULT_TICKERS),
            random_state=_int("RANDOM_STATE", 42),
            history_period=os.getenv("HISTORY_PERIOD", "5y"),
            refresh_token=os.getenv("REFRESH_TOKEN"),
            api_key=os.getenv("INVESTREE_API_KEY"),
            flask_host=os.getenv("FLASK_HOST", "0.0.0.0"),
            flask_port=_int("FLASK_PORT", 5000),
            flask_debug=_bool("FLASK_DEBUG", False),
        )
