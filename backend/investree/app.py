"""Flask application factory and HTTP API."""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor, as_completed
import time
from datetime import UTC, datetime

import pandas as pd
from flask import Flask, jsonify, request
from flask_cors import CORS

from . import __version__, analysis, market_data, portfolio, sectors
from . import storage as storage_mod
from .config import Settings
from .db import DatabaseError, get_db
from .jobs.refresh import run_refresh
from .ml import predict as predict_mod


def _error(message: str, status: int = 400):
    return jsonify({"error": message}), status


def _records(frame: pd.DataFrame) -> list[dict]:
    if frame.empty:
        return []
    if "date" in frame.columns:
        out = frame.reset_index(drop=True).copy()
    else:
        out = frame.reset_index()
        first = out.columns[0]
        if first != "date":
            out = out.rename(columns={first: "date"})
    out["date"] = pd.to_datetime(out["date"]).dt.strftime("%Y-%m-%d")
    return json.loads(out.to_json(orient="records"))


def _prices_for(storage, tickers: list[str], fallback: dict[str, float] | None = None):
    prices: dict[str, float] = {}
    fallback = fallback or {}
    for ticker in tickers:
        try:
            prices[ticker] = market_data.latest_close_for(storage, ticker)
        except Exception:
            if ticker in fallback:
                prices[ticker] = float(fallback[ticker])
    return prices


def create_app(settings: Settings | None = None, db=None, storage=None) -> Flask:
    settings = settings or Settings.from_env()
    app = Flask(__name__)
    CORS(app)

    store = storage or storage_mod.get_storage(settings)
    database = db or get_db(settings)
    app.config["SETTINGS"] = settings
    app.config["STORAGE"] = store
    app.config["DB"] = database
    app.config["QUOTES_CACHE"] = {}

    @app.before_request
    def _protect_user_data():
        # Optional shared-key gate for user-specific endpoints. When unset (the
        # local default) requests pass through. Replace with real auth/RLS before
        # exposing this publicly.
        if (
            settings.api_key
            and request.path.startswith("/api/portfolios")
            and request.headers.get("X-API-Key") != settings.api_key
        ):
            return _error("Unauthorized", 401)
        return None

    def _holdings_from_rows(rows: list[dict]) -> list[portfolio.Holding]:
        return [
            portfolio.Holding(
                ticker=row["ticker"],
                allocation=float(row["allocation"]),
                entry_price=float(row["entry_price"]),
                quantity=float(row["quantity"]),
            )
            for row in rows
        ]

    def _prev_prices_for(storage, tickers: list[str]) -> dict[str, float]:
        result = {}
        for ticker in tickers:
            try:
                frame = market_data.load_raw(storage, ticker)
                if frame is not None and len(frame) >= 2:
                    close_col = "adj_close" if "adj_close" in frame.columns else "close"
                    result[ticker] = float(frame.iloc[-2][close_col])
            except Exception:
                continue
        return result

    def _portfolio_detail(portfolio_id: str):
        record = database.get_portfolio(portfolio_id)
        if not record:
            return None
        rows = database.get_holdings(portfolio_id)
        holdings = _holdings_from_rows(rows)
        tickers = [h.ticker for h in holdings]
        fallback = {h.ticker: h.entry_price for h in holdings}
        prices = _prices_for(store, tickers, fallback)
        prev_prices = _prev_prices_for(store, tickers)
        cash = max(float(record.get("starting_cash") or 0) - sum(h.allocation for h in holdings), 0.0)
        summary = portfolio.summarize(holdings, prices, cash=cash, prev_prices=prev_prices)
        id_by_ticker = {row["ticker"]: row["id"] for row in rows}
        for holding_row in summary["holdings"]:
            holding_row["id"] = id_by_ticker.get(holding_row["ticker"])
            meta = sectors.get_stock_meta(holding_row["ticker"])
            holding_row.update({key: meta[key] for key in ("symbol", "name", "industry")})
        summary["id"] = record["id"]
        summary["name"] = record["name"]
        summary["user_id"] = record["user_id"]
        summary["starting_cash"] = record.get("starting_cash")

        snapshots = database.get_snapshots(portfolio_id)
        history = [
            {
                "date": snapshot["snapshot_date"],
                "holdings_value": round(snapshot["total_value"] - snapshot["cash"], 2),
                "cash": snapshot["cash"],
                "total_value": snapshot["total_value"],
            }
            for snapshot in snapshots
        ]
        today = datetime.now(UTC).date().isoformat()
        try:
            database.upsert_snapshot(portfolio_id, today, summary["total_value"], cash)
        except DatabaseError:
            pass

        # Build a richer value-over-time series from stored prices when possible.
        try:
            price_history = market_data.price_history(store, tickers, allow_download=False)
            series = {ticker: price_history[ticker] for ticker in price_history.columns}
            frame = portfolio.portfolio_history(holdings, series, cash=cash)
            summary["history"] = _records(frame) if not frame.empty else history
        except Exception:
            summary["history"] = history

        return summary

    # ------------------------------------------------------------------
    # Health and market data
    # ------------------------------------------------------------------
    @app.get("/api/health")
    def health():
        return jsonify(
            {
                "status": "ok",
                "version": __version__,
                "time": datetime.now(UTC).isoformat(),
                "storage": settings.storage_backend,
                "database": settings.database_backend,
            }
        )

    @app.get("/api/stocks")
    def stocks():
        query = (request.args.get("q") or "").strip().upper()
        universe = settings.default_tickers
        matches = [ticker for ticker in universe if query in ticker.upper()]
        stocks = []
        for ticker in matches:
            meta = sectors.get_stock_meta(ticker)
            stocks.append(meta if ticker in sectors.TICKER_TO_INDUSTRY or ticker in sectors.STOCK_NAMES else {"ticker": ticker})
        return jsonify({"stocks": stocks})

    @app.get("/api/quotes")
    def quotes():
        industry = (request.args.get("industry") or "").strip()
        cache_key = industry.lower() or "all"
        cached = app.config["QUOTES_CACHE"].get(cache_key)
        if cached and time.time() - cached["time"] < 60:
            return jsonify(cached["payload"])

        quote_rows = []
        latest_dates = []
        tickers = [
            ticker for ticker in settings.default_tickers
            if not industry
            or industry.lower() == "all"
            or sectors.get_stock_meta(ticker)["industry"] == industry
        ]

        def _quote(ticker: str):
            meta = sectors.get_stock_meta(ticker)
            try:
                frame = market_data.load_raw(store, ticker)
                if frame is None or frame.empty:
                    return None
                close_col = "adj_close" if "adj_close" in frame.columns else "close"
                frame = frame.dropna(subset=[close_col]).tail(2)
                if len(frame) < 1:
                    return None
                latest = float(frame.iloc[-1][close_col])
                prev = float(frame.iloc[-2][close_col]) if len(frame) >= 2 else latest
                if "date" in frame.columns:
                    date_value = str(frame.iloc[-1]["date"])[:10]
                else:
                    date_value = str(frame.index[-1])[:10]
            except Exception:
                return None
            change = latest - prev
            return date_value, {
                **meta,
                "last_close": round(latest, 4),
                "prev_close": round(prev, 4),
                "day_change": round(change, 4),
                "day_change_pct": round(change / prev, 6) if prev else 0.0,
                "as_of_date": date_value,
            }

        with ThreadPoolExecutor(max_workers=min(10, max(1, len(tickers)))) as executor:
            futures = [executor.submit(_quote, ticker) for ticker in tickers]
            for future in as_completed(futures):
                result = future.result()
                if result:
                    date_value, quote = result
                    latest_dates.append(date_value)
                    quote_rows.append(quote)

        industries = sorted({sectors.get_stock_meta(t)["industry"] for t in settings.default_tickers})
        as_of_date = max(latest_dates) if latest_dates else datetime.now(UTC).date().isoformat()
        payload = {"as_of_date": as_of_date, "industries": industries, "quotes": quote_rows}
        app.config["QUOTES_CACHE"][cache_key] = {"time": time.time(), "payload": payload}
        return jsonify(payload)

    @app.get("/api/stocks/<ticker>/history")
    def stock_history(ticker: str):
        ticker = ticker.strip().upper()
        period = request.args.get("period", settings.history_period)
        try:
            frame = market_data.load_raw(store, ticker)
            if frame is None or frame.empty or request.args.get("refresh") == "1":
                frame = market_data.fetch_and_store(store, ticker, period=period).frame
        except market_data.InvalidTickerError as exc:
            return _error(str(exc), 404)
        except market_data.MarketDataError as exc:
            return _error(str(exc), 502)
        return jsonify({"ticker": ticker, "records": _records(frame)})

    # ------------------------------------------------------------------
    # Predictions and model metadata
    # ------------------------------------------------------------------
    @app.get("/api/predictions")
    def predictions():
        date = request.args.get("date")
        result = (
            predict_mod.load_predictions_for(store, date)
            if date
            else predict_mod.load_latest_predictions(store)
        )
        if result is None:
            return _error("No predictions available yet", 404)
        return jsonify(result)

    @app.get("/api/model")
    def model_info():
        if not store.exists(storage_mod.model_metadata_key()):
            return _error("No trained model available yet", 404)
        return jsonify(store.get_json(storage_mod.model_metadata_key()))

    # ------------------------------------------------------------------
    # Portfolios
    # ------------------------------------------------------------------
    @app.post("/api/portfolios")
    def create_portfolio():
        body = request.get_json(silent=True) or {}
        user_id = (body.get("user_id") or "").strip()
        name = (body.get("name") or "My Portfolio").strip()
        allocations = body.get("allocations") or []
        fractional = bool(body.get("fractional", True))
        if not user_id:
            return _error("user_id is required")
        if not isinstance(allocations, list):
            return _error("allocations must be a list")

        total_alloc = sum(float(item.get("amount", 0) or 0) for item in allocations)
        starting_cash = float(body.get("starting_cash") or total_alloc)
        if starting_cash <= 0:
            return _error("starting_cash must be positive")
        if total_alloc > starting_cash + 1e-9:
            return _error("Allocations exceed starting_cash")

        tickers = [str(item.get("ticker", "")).strip().upper() for item in allocations]
        entry_prices = _prices_for(store, [t for t in tickers if t])
        missing = [t for t in tickers if t and t not in entry_prices]
        if missing:
            return _error(f"Could not get entry prices for: {', '.join(missing)}", 502)

        try:
            holdings = portfolio.build_holdings(allocations, entry_prices, fractional=fractional)
        except portfolio.PortfolioError as exc:
            return _error(str(exc))

        try:
            record = database.create_portfolio(user_id, name, starting_cash)
            today = datetime.now(UTC).date().isoformat()
            for holding in holdings:
                database.add_holding(
                    record["id"],
                    holding.ticker,
                    holding.allocation,
                    holding.entry_price,
                    holding.quantity,
                    today,
                )
        except DatabaseError as exc:
            return _error(str(exc), 502)
        return jsonify(_portfolio_detail(record["id"])), 201

    @app.get("/api/portfolios")
    def list_portfolios():
        user_id = (request.args.get("user_id") or "").strip()
        if not user_id:
            return _error("user_id is required")
        try:
            return jsonify({"portfolios": database.list_portfolios(user_id)})
        except DatabaseError as exc:
            return _error(str(exc), 502)

    @app.get("/api/portfolios/<portfolio_id>")
    def get_portfolio(portfolio_id: str):
        try:
            detail = _portfolio_detail(portfolio_id)
        except DatabaseError as exc:
            return _error(str(exc), 502)
        if detail is None:
            return _error("Portfolio not found", 404)
        return jsonify(detail)

    @app.post("/api/portfolios/<portfolio_id>/holdings")
    def add_holding(portfolio_id: str):
        body = request.get_json(silent=True) or {}
        ticker = (body.get("ticker") or "").strip().upper()
        amount = float(body.get("amount") or 0)
        if not ticker:
            return _error("ticker is required")
        if amount <= 0:
            return _error("amount must be positive")
        record = database.get_portfolio(portfolio_id)
        if not record:
            return _error("Portfolio not found", 404)
        rows = database.get_holdings(portfolio_id)
        invested = sum(float(row["allocation"]) for row in rows)
        starting_cash = float(record.get("starting_cash") or 0)
        if starting_cash > 0 and invested + amount > starting_cash + 1e-9:
            return _error("Allocation exceeds remaining virtual cash")

        entry_price = body.get("entry_price")
        try:
            price = float(entry_price) if entry_price else market_data.latest_close_for(store, ticker)
        except market_data.MarketDataError as exc:
            return _error(str(exc), 502)
        quantity = portfolio.compute_quantity(amount, price, bool(body.get("fractional", True)))
        try:
            existing = next((row for row in rows if row["ticker"] == ticker), None)
            if existing:
                new_allocation = float(existing["allocation"]) + amount
                old_quantity = float(existing["quantity"])
                new_quantity = old_quantity + quantity
                weighted_entry = (
                    float(existing["allocation"]) * float(existing["entry_price"]) + amount * price
                ) / new_allocation
                database.update_holding(
                    existing["id"], portfolio_id, new_allocation, weighted_entry, new_quantity
                )
            else:
                database.add_holding(
                    portfolio_id,
                    ticker,
                    amount,
                    price,
                    quantity,
                    datetime.now(UTC).date().isoformat(),
                )
        except DatabaseError as exc:
            return _error(str(exc), 502)
        return jsonify(_portfolio_detail(portfolio_id)), 201

    @app.delete("/api/portfolios/<portfolio_id>/holdings/<holding_id>")
    def delete_holding(portfolio_id: str, holding_id: str):
        try:
            database.delete_holding(holding_id, portfolio_id=portfolio_id)
        except DatabaseError as exc:
            return _error(str(exc), 502)
        return jsonify(_portfolio_detail(portfolio_id))

    @app.delete("/api/portfolios/<portfolio_id>")
    def delete_portfolio(portfolio_id: str):
        try:
            database.delete_portfolio(portfolio_id)
        except DatabaseError as exc:
            return _error(str(exc), 502)
        return jsonify({"deleted": portfolio_id})

    # ------------------------------------------------------------------
    # Diversification analysis
    # ------------------------------------------------------------------
    @app.get("/api/analysis/correlation")
    def correlation():
        raw = request.args.get("tickers", "")
        tickers = [t.strip().upper() for t in raw.split(",") if t.strip()]
        if len(tickers) < 2:
            return _error("Provide at least two tickers")
        try:
            prices = market_data.price_history(store, tickers, allow_download=True)
        except market_data.MarketDataError as exc:
            return _error(str(exc), 502)
        weights = analysis.equal_weight(tickers)
        return jsonify(analysis.diversification_insights(prices, weights))

    # ------------------------------------------------------------------
    # Scheduled workflow trigger (local/development convenience)
    # ------------------------------------------------------------------
    @app.post("/api/jobs/refresh")
    def refresh():
        if settings.refresh_token:
            token = request.headers.get("X-Refresh-Token")
            if token != settings.refresh_token:
                return _error("Unauthorized", 401)
        body = request.get_json(silent=True) or {}
        tickers = body.get("tickers")
        try:
            result = run_refresh(
                settings,
                storage=store,
                tickers=tickers,
                retrain=bool(body.get("retrain", False)),
            )
        except Exception as exc:
            return _error(str(exc), 500)
        return jsonify(result)

    @app.errorhandler(404)
    def not_found(_):
        return _error("Not found", 404)

    return app
