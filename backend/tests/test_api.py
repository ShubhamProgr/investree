from __future__ import annotations

from investree import storage as storage_mod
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


def test_stock_catalog_enriched(tmp_path, seeded_storage, monkeypatch):
    seeded_storage.put_json(
        storage_mod.prediction_key("2026-12-08"),
        {
            "prediction_date": "2026-12-08",
            "predictions": [
                {
                    "ticker": "AAA",
                    "predicted_direction": "up",
                    "probability_up": 0.61,
                    "probability_down": 0.39,
                    "horizon_days": 5,
                    "as_of_date": "2026-12-08",
                }
            ],
        },
    )
    monkeypatch.setattr(
        "investree.market_data.bulk_load_fundamentals",
        lambda *args, **kwargs: {"AAA": {"market_cap": 123.0, "pe_ratio": 10.0}},
    )
    client = _client(tmp_path, seeded_storage)

    response = client.get("/api/stocks/catalog?horizon=5d")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["horizon"] == "5d"
    assert payload["horizon_days"] == 5
    stocks = {stock["ticker"]: stock for stock in payload["stocks"]}
    aaa = stocks["AAA"]
    assert aaa["fundamentals"]["market_cap"] == 123.0
    assert aaa["stats"]["observations"] > 0
    assert aaa["stats"]["annualised_volatility"] is not None
    assert aaa["prediction"]["probability_down"] == 0.39
    assert aaa["risk"]["risk_probability"] is not None
    assert aaa["risk"]["method"] == "hybrid"
    assert aaa["has_history"] is True

    filtered = client.get("/api/stocks/catalog?horizon=5d&q=AA").get_json()
    assert [stock["ticker"] for stock in filtered["stocks"]] == ["AAA"]
    assert client.get("/api/stocks/catalog?horizon=bad").status_code == 400


def test_stock_fundamentals_endpoint(tmp_path, seeded_storage, monkeypatch):
    monkeypatch.setattr(
        "investree.market_data.load_fundamentals",
        lambda *args, **kwargs: {"market_cap": 1.0, "pe_ratio": 2.0},
    )
    client = _client(tmp_path, seeded_storage)
    response = client.get("/api/stocks/AAA/fundamentals?refresh=1")
    assert response.status_code == 200
    assert response.get_json()["ticker"] == "AAA"

    monkeypatch.setattr("investree.market_data.load_fundamentals", lambda *a, **k: None)
    assert client.get("/api/stocks/NOPE/fundamentals").status_code == 404


def test_portfolio_preview_risk_endpoint(tmp_path, seeded_storage):
    client = _client(tmp_path, seeded_storage)
    response = client.post(
        "/api/portfolios/preview-risk",
        json={
            "allocations": [
                {"ticker": "AAA", "amount": 50000},
                {"ticker": "BBB", "amount": 50000},
            ],
            "starting_cash": 100000,
            "horizon": "5d",
        },
    )
    assert response.status_code == 200, response.get_json()
    payload = response.get_json()
    assert payload["total_allocated"] == 100000
    for key in (
        "horizon",
        "horizon_days",
        "volatility",
        "returns",
        "loss_probability",
        "var_95",
        "cvar_95",
        "diversification",
        "concentration",
        "holdings",
        "warnings",
    ):
        assert key in payload
    assert len(payload["holdings"]) == 2
    assert payload["cvar_95"]["horizon_pct"] >= payload["var_95"]["horizon_pct"] >= 0

    assert (
        client.post("/api/portfolios/preview-risk", json={"allocations": []}).status_code
        == 400
    )
    assert (
        client.post(
            "/api/portfolios/preview-risk",
            json={"allocations": [{"ticker": "AAA", "amount": 0}]},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/portfolios/preview-risk",
            json={
                "allocations": [{"ticker": "AAA", "amount": 100}],
                "horizon": "bad",
            },
        ).status_code
        == 400
    )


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
