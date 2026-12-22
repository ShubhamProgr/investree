"""Persistence layer.

Supabase PostgreSQL is used when ``SUPABASE_URL`` and ``SUPABASE_KEY`` are set.
Otherwise a local SQLite database with the same schema is used so the app runs
without any cloud configuration. User-specific portfolios and holdings live
here; market data, models, and predictions live in object storage.
"""

from __future__ import annotations

import sqlite3
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import requests


class DatabaseError(Exception):
    """Raised when the persistence backend fails."""


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _new_id() -> str:
    return str(uuid.uuid4())


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {key: row[key] for key in row.keys()}


SQLITE_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS portfolios (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    starting_cash REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS holdings (
    id TEXT PRIMARY KEY,
    portfolio_id TEXT NOT NULL,
    ticker TEXT NOT NULL,
    allocation REAL NOT NULL,
    entry_price REAL NOT NULL,
    quantity REAL NOT NULL,
    entry_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (portfolio_id) REFERENCES portfolios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS portfolio_snapshots (
    id TEXT PRIMARY KEY,
    portfolio_id TEXT NOT NULL,
    snapshot_date TEXT NOT NULL,
    total_value REAL NOT NULL,
    cash REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    UNIQUE (portfolio_id, snapshot_date),
    FOREIGN KEY (portfolio_id) REFERENCES portfolios(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_holdings_portfolio ON holdings(portfolio_id);
CREATE INDEX IF NOT EXISTS idx_snapshots_portfolio ON portfolio_snapshots(portfolio_id);
CREATE INDEX IF NOT EXISTS idx_portfolios_user ON portfolios(user_id);
"""


class SQLiteDB:
    backend = "sqlite"

    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA foreign_keys = ON")
        self._conn.executescript(SQLITE_SCHEMA)
        self._conn.commit()

    def ensure_user(self, user_id: str | None = None, email: str | None = None) -> dict:
        user_id = user_id or _new_id()
        existing = self._conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if existing:
            return _row_to_dict(existing)
        self._conn.execute(
            "INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)",
            (user_id, email, _now()),
        )
        self._conn.commit()
        return _row_to_dict(self._conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone())

    def create_portfolio(self, user_id: str, name: str, starting_cash: float = 0.0) -> dict:
        self.ensure_user(user_id)
        portfolio_id = _new_id()
        self._conn.execute(
            "INSERT INTO portfolios (id, user_id, name, starting_cash, created_at) VALUES (?, ?, ?, ?, ?)",
            (portfolio_id, user_id, name, float(starting_cash), _now()),
        )
        self._conn.commit()
        return self.get_portfolio(portfolio_id)

    def list_portfolios(self, user_id: str) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM portfolios WHERE user_id = ? ORDER BY created_at DESC", (user_id,)
        ).fetchall()
        return [_row_to_dict(row) for row in rows]

    def get_portfolio(self, portfolio_id: str) -> dict | None:
        row = self._conn.execute("SELECT * FROM portfolios WHERE id = ?", (portfolio_id,)).fetchone()
        return _row_to_dict(row) if row else None

    def delete_portfolio(self, portfolio_id: str) -> None:
        self._conn.execute("DELETE FROM portfolios WHERE id = ?", (portfolio_id,))
        self._conn.commit()

    def add_holding(
        self,
        portfolio_id: str,
        ticker: str,
        allocation: float,
        entry_price: float,
        quantity: float,
        entry_date: str,
    ) -> dict:
        holding_id = _new_id()
        self._conn.execute(
            """INSERT INTO holdings
               (id, portfolio_id, ticker, allocation, entry_price, quantity, entry_date, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                holding_id,
                portfolio_id,
                ticker,
                float(allocation),
                float(entry_price),
                float(quantity),
                entry_date,
                _now(),
            ),
        )
        self._conn.commit()
        row = self._conn.execute("SELECT * FROM holdings WHERE id = ?", (holding_id,)).fetchone()
        return _row_to_dict(row)

    def delete_holding(self, holding_id: str, portfolio_id: str | None = None) -> None:
        if portfolio_id:
            self._conn.execute(
                "DELETE FROM holdings WHERE id = ? AND portfolio_id = ?", (holding_id, portfolio_id)
            )
        else:
            self._conn.execute("DELETE FROM holdings WHERE id = ?", (holding_id,))
        self._conn.commit()

    def update_holding(
        self,
        holding_id: str,
        portfolio_id: str,
        allocation: float,
        entry_price: float,
        quantity: float,
    ) -> dict:
        self._conn.execute(
            """UPDATE holdings SET allocation = ?, entry_price = ?, quantity = ?
               WHERE id = ? AND portfolio_id = ?""",
            (float(allocation), float(entry_price), float(quantity), holding_id, portfolio_id),
        )
        self._conn.commit()
        row = self._conn.execute("SELECT * FROM holdings WHERE id = ?", (holding_id,)).fetchone()
        return _row_to_dict(row) if row else {}

    def get_holdings(self, portfolio_id: str) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM holdings WHERE portfolio_id = ? ORDER BY created_at ASC", (portfolio_id,)
        ).fetchall()
        return [_row_to_dict(row) for row in rows]

    def upsert_snapshot(self, portfolio_id: str, snapshot_date: str, total_value: float, cash: float) -> dict:
        self._conn.execute(
            """INSERT INTO portfolio_snapshots
               (id, portfolio_id, snapshot_date, total_value, cash, created_at)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(portfolio_id, snapshot_date) DO UPDATE SET
                 total_value = excluded.total_value,
                 cash = excluded.cash""",
            (_new_id(), portfolio_id, snapshot_date, float(total_value), float(cash), _now()),
        )
        self._conn.commit()
        row = self._conn.execute(
            "SELECT * FROM portfolio_snapshots WHERE portfolio_id = ? AND snapshot_date = ?",
            (portfolio_id, snapshot_date),
        ).fetchone()
        return _row_to_dict(row)

    def get_snapshots(self, portfolio_id: str) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM portfolio_snapshots WHERE portfolio_id = ? ORDER BY snapshot_date ASC",
            (portfolio_id,),
        ).fetchall()
        return [_row_to_dict(row) for row in rows]

    def close(self) -> None:
        self._conn.close()


class SupabaseDB:
    """Minimal PostgREST client for the Supabase schema in ``supabase_schema.sql``."""

    backend = "supabase"

    def __init__(self, url: str, key: str, timeout: float = 15.0):
        self.url = url.rstrip("/")
        self.key = key
        self.timeout = timeout

    def _headers(self, prefer: str | None = None) -> dict[str, str]:
        headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        return headers

    def _request(
        self,
        method: str,
        table: str,
        params: dict[str, str] | None = None,
        json: Any = None,
        prefer: str | None = None,
    ):
        response = requests.request(
            method,
            f"{self.url}/rest/v1/{table}",
            params=params,
            json=json,
            headers=self._headers(prefer),
            timeout=self.timeout,
        )
        if response.status_code >= 400:
            raise DatabaseError(f"Supabase {method} {table} failed ({response.status_code}): {response.text}")
        if not response.content:
            return None
        return response.json()

    def ensure_user(self, user_id: str | None = None, email: str | None = None) -> dict:
        user_id = user_id or _new_id()
        rows = self._request("GET", "users", {"id": f"eq.{user_id}", "select": "*"})
        if rows:
            return rows[0]
        payload = {"id": user_id, "email": email, "created_at": _now()}
        rows = self._request(
            "POST",
            "users",
            json=payload,
            prefer="return=representation",
        )
        return rows[0] if rows else payload

    def create_portfolio(self, user_id: str, name: str, starting_cash: float = 0.0) -> dict:
        self.ensure_user(user_id)
        payload = {
            "id": _new_id(),
            "user_id": user_id,
            "name": name,
            "starting_cash": float(starting_cash),
            "created_at": _now(),
        }
        rows = self._request("POST", "portfolios", json=payload, prefer="return=representation")
        return rows[0] if rows else payload

    def list_portfolios(self, user_id: str) -> list[dict]:
        return self._request(
            "GET", "portfolios", {"user_id": f"eq.{user_id}", "select": "*", "order": "created_at.desc"}
        ) or []

    def get_portfolio(self, portfolio_id: str) -> dict | None:
        rows = self._request("GET", "portfolios", {"id": f"eq.{portfolio_id}", "select": "*"})
        return rows[0] if rows else None

    def delete_portfolio(self, portfolio_id: str) -> None:
        self._request("DELETE", "portfolios", {"id": f"eq.{portfolio_id}"})

    def add_holding(
        self,
        portfolio_id: str,
        ticker: str,
        allocation: float,
        entry_price: float,
        quantity: float,
        entry_date: str,
    ) -> dict:
        payload = {
            "id": _new_id(),
            "portfolio_id": portfolio_id,
            "ticker": ticker,
            "allocation": float(allocation),
            "entry_price": float(entry_price),
            "quantity": float(quantity),
            "entry_date": entry_date,
            "created_at": _now(),
        }
        rows = self._request("POST", "holdings", json=payload, prefer="return=representation")
        return rows[0] if rows else payload

    def delete_holding(self, holding_id: str, portfolio_id: str | None = None) -> None:
        params = {"id": f"eq.{holding_id}"}
        if portfolio_id:
            params["portfolio_id"] = f"eq.{portfolio_id}"
        self._request("DELETE", "holdings", params)

    def update_holding(
        self,
        holding_id: str,
        portfolio_id: str,
        allocation: float,
        entry_price: float,
        quantity: float,
    ) -> dict:
        rows = self._request(
            "PATCH",
            "holdings",
            {"id": f"eq.{holding_id}", "portfolio_id": f"eq.{portfolio_id}"},
            json={"allocation": float(allocation), "entry_price": float(entry_price), "quantity": float(quantity)},
            prefer="return=representation",
        )
        return rows[0] if rows else {}

    def get_holdings(self, portfolio_id: str) -> list[dict]:
        return (
            self._request(
                "GET",
                "holdings",
                {"portfolio_id": f"eq.{portfolio_id}", "select": "*", "order": "created_at.asc"},
            )
            or []
        )

    def upsert_snapshot(self, portfolio_id: str, snapshot_date: str, total_value: float, cash: float) -> dict:
        payload = {
            "id": _new_id(),
            "portfolio_id": portfolio_id,
            "snapshot_date": snapshot_date,
            "total_value": float(total_value),
            "cash": float(cash),
            "created_at": _now(),
        }
        rows = self._request(
            "POST",
            "portfolio_snapshots",
            {"on_conflict": "portfolio_id,snapshot_date"},
            json=payload,
            prefer="resolution=merge-duplicates,return=representation",
        )
        return rows[0] if rows else payload

    def get_snapshots(self, portfolio_id: str) -> list[dict]:
        return self._request(
            "GET",
            "portfolio_snapshots",
            {"portfolio_id": f"eq.{portfolio_id}", "select": "*", "order": "snapshot_date.asc"},
        ) or []


def get_db(settings):
    if settings.database_backend == "supabase":
        return SupabaseDB(settings.supabase_url, settings.supabase_key)
    return SQLiteDB(settings.sqlite_path)
