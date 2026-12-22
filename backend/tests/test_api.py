from __future__ import annotations

from investree.app import create_app
from investree.config import Settings
from investree.db import SQLiteDB


def _client(tmp_path, storage):
    settings = Settings(
        use_local_storage=True,
        local_data_dir=tmp_path / "data",
        sqlite_path=tmp_path / "api.db",
        default_tickers=["AAA", "BBB", "CCC"],
        model_horizon_days=5,
    )
    db = SQLiteDB(tmp_path / "api.db")
    app = create_app(settings, db=db, storage=storage)
    return app.test_client()


def test_health_and_stock_search(tmp_path, seeded_storage):
    client = _client(tmp_path, seeded_storage)
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.get_json()["storage"] == "local"

    stocks = client.get("/api/stocks?q=AA").get_json()["stocks"]
    assert stocks == [{"ticker": "AAA"}]

    history = client.get("/api/stocks/AAA/history").get_json()
    assert history["ticker"] == "AAA"
    assert len(history["records"]) > 100


def test_quotes_and_nse_stock_metadata(tmp_path, seeded_storage):
    from investree.sectors import get_stock_meta

    meta = get_stock_meta("RELIANCE.NS")
    assert meta["symbol"] == "RELIANCE"
    assert meta["industry"] == "Energy & Power"

    settings = Settings(
        use_local_storage=True,
        local_data_dir=tmp_path / "data",
        sqlite_path=tmp_path / "quotes.db",
        default_tickers=["RELIANCE.NS"],
    )
    db = SQLiteDB(tmp_path / "quotes.db")
    app = create_app(settings, db=db, storage=seeded_storage)
    client = app.test_client()
    response = client.get("/api/quotes?industry=Energy%20%26%20Power")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["industries"] == ["Energy & Power"]


def test_portfolio_flow(tmp_path, seeded_storage):
    client = _client(tmp_path, seeded_storage)
    created = client.post(
        "/api/portfolios",
        json={
            "user_id": "user-1",
            "name": "Demo",
            "starting_cash": 1000,
            "allocations": [
                {"ticker": "AAA", "amount": 400},
                {"ticker": "BBB", "amount": 300},
            ],
        },
    )
    assert created.status_code == 201, created.get_json()
    detail = created.get_json()
    assert len(detail["holdings"]) == 2
    assert detail["cash"] == 300
    assert detail["total_value"] == 1000

    portfolio_id = detail["id"]
    added = client.post(
        f"/api/portfolios/{portfolio_id}/holdings",
        json={"ticker": "CCC", "amount": 100},
    )
    assert added.status_code == 201
    assert len(added.get_json()["holdings"]) == 3

    fetched = client.get(f"/api/portfolios/{portfolio_id}")
    assert fetched.status_code == 200
    history = fetched.get_json()["history"]
    assert len(history) > 0
    assert {"date", "total_value", "cash"} <= set(history[0])

    listing = client.get("/api/portfolios?user_id=user-1").get_json()
    assert listing["portfolios"][0]["id"] == portfolio_id


def test_predictions_missing_and_correlation(tmp_path, seeded_storage):
    client = _client(tmp_path, seeded_storage)
    assert client.get("/api/predictions").status_code == 404

    corr = client.get("/api/analysis/correlation?tickers=AAA,BBB")
    assert corr.status_code == 200
    payload = corr.get_json()
    assert payload["correlation"]["tickers"] == ["AAA", "BBB"]
    assert len(payload["correlation"]["matrix"]) == 2


def test_optional_api_key_protects_portfolios(tmp_path, seeded_storage):
    settings = Settings(
        use_local_storage=True,
        local_data_dir=tmp_path / "data",
        sqlite_path=tmp_path / "api.db",
        default_tickers=["AAA", "BBB", "CCC"],
        api_key="secret-key",
    )
    db = SQLiteDB(tmp_path / "api.db")
    client = create_app(settings, db=db, storage=seeded_storage).test_client()

    assert client.get("/api/portfolios?user_id=u1").status_code == 401
    allowed = client.get("/api/portfolios?user_id=u1", headers={"X-API-Key": "secret-key"})
    assert allowed.status_code == 200


def test_invalid_portfolio_input(tmp_path, seeded_storage):
    client = _client(tmp_path, seeded_storage)
    response = client.post(
        "/api/portfolios",
        json={"user_id": "user-1", "starting_cash": 100, "allocations": [{"ticker": "AAA", "amount": 200}]},
    )
    assert response.status_code == 400


def test_existing_holding_top_up_merges(tmp_path, seeded_storage):
    client = _client(tmp_path, seeded_storage)
    created = client.post(
        "/api/portfolios",
        json={
            "user_id": "top-up-user",
            "starting_cash": 1000,
            "allocations": [{"ticker": "AAA", "amount": 400}],
        },
    )
    portfolio_id = created.get_json()["id"]
    topped = client.post(
        f"/api/portfolios/{portfolio_id}/holdings",
        json={"ticker": "AAA", "amount": 100},
    )
    assert topped.status_code == 201
    detail = topped.get_json()
    assert len(detail["holdings"]) == 1
    assert detail["holdings"][0]["allocation"] == 500
