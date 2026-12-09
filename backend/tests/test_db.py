from __future__ import annotations

from investree.db import SQLiteDB


def test_sqlite_portfolio_lifecycle(tmp_path):
    db = SQLiteDB(tmp_path / "test.db")
    db.ensure_user("user-1", "user@example.com")
    portfolio = db.create_portfolio("user-1", "Demo", starting_cash=1000)
    assert portfolio["name"] == "Demo"
    assert db.list_portfolios("user-1")[0]["id"] == portfolio["id"]

    holding = db.add_holding(portfolio["id"], "AAA", 400, 100, 4, "2026-01-02")
    assert db.get_holdings(portfolio["id"])[0]["ticker"] == "AAA"

    db.upsert_snapshot(portfolio["id"], "2026-01-02", 1000, 600)
    db.upsert_snapshot(portfolio["id"], "2026-01-02", 1100, 600)
    snapshots = db.get_snapshots(portfolio["id"])
    assert len(snapshots) == 1
    assert snapshots[0]["total_value"] == 1100

    db.delete_holding(holding["id"], portfolio["id"])
    assert db.get_holdings(portfolio["id"]) == []

    db.delete_portfolio(portfolio["id"])
    assert db.get_portfolio(portfolio["id"]) is None
    db.close()
