"""AWS Lambda entry points.

``refresh_handler`` is invoked by EventBridge Scheduler to refresh market data
and predictions. ``api_handler`` backs API Gateway routes that expose the
AWS-stored data and prediction outputs. User portfolios remain in Supabase via
the Flask backend.
"""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime

from .. import analysis, market_data, sectors
from .. import storage as storage_mod
from ..config import Settings
from ..jobs.refresh import run_refresh
from ..ml import predict as predict_mod

logger = logging.getLogger()
logger.setLevel(logging.INFO)

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type,X-Refresh-Token",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
}


def _response(status: int, payload) -> dict:
    return {
        "statusCode": status,
        "headers": CORS_HEADERS,
        "body": json.dumps(payload, default=str),
    }


def refresh_handler(event: dict | None = None, context=None) -> dict:
    event = event or {}
    settings = Settings.from_env()
    storage = storage_mod.get_storage(settings)
    tickers = event.get("tickers") or None
    retrain = bool(event.get("retrain", False))
    horizon = event.get("horizon")
    logger.info("Starting Investree refresh: tickers=%s retrain=%s", tickers, retrain)
    try:
        result = run_refresh(
            settings,
            storage=storage,
            tickers=tickers,
            horizon=horizon,
            retrain=retrain,
        )
    except Exception:
        logger.exception("Investree refresh failed")
        raise
    failures = result.get("market", {}).get("failures", [])
    logger.info(
        "Refresh complete: stored=%s failures=%s predictions=%s",
        len(result.get("market", {}).get("stored", [])),
        len(failures),
        result.get("predictions", {}).get("count"),
    )
    return result


def api_handler(event: dict | None = None, context=None) -> dict:
    event = event or {}
    http = event.get("requestContext", {}).get("http", {})
    method = (http.get("method") or event.get("httpMethod") or "GET").upper()
    path = event.get("rawPath") or event.get("path") or "/"
    query = event.get("queryStringParameters") or {}

    if method == "OPTIONS":
        return _response(204, {})

    settings = Settings.from_env()
    storage = storage_mod.get_storage(settings)

    try:
        if path.endswith("/health"):
            return _response(
                200,
                {
                    "status": "ok",
                    "time": datetime.now(UTC).isoformat(),
                    "storage": settings.storage_backend,
                },
            )

        if path.endswith("/predictions"):
            date = query.get("date")
            result = (
                predict_mod.load_predictions_for(storage, date)
                if date
                else predict_mod.load_latest_predictions(storage)
            )
            if result is None:
                return _response(404, {"error": "No predictions available yet"})
            return _response(200, result)

        if path.endswith("/model"):
            if not storage.exists(storage_mod.model_metadata_key()):
                return _response(404, {"error": "No trained model available yet"})
            return _response(200, storage.get_json(storage_mod.model_metadata_key()))

        if path.endswith("/stocks"):
            q = (query.get("q") or "").upper()
            matches = [t for t in settings.default_tickers if q in t.upper()]
            stocks = []
            for ticker in matches:
                meta = sectors.get_stock_meta(ticker)
                stocks.append(meta if ticker in sectors.TICKER_TO_INDUSTRY or ticker in sectors.STOCK_NAMES else {"ticker": ticker})
            return _response(200, {"stocks": stocks})

        if path.endswith("/quotes"):
            industry = (query.get("industry") or "").strip()
            quotes = []
            dates = []
            for ticker in settings.default_tickers:
                meta = sectors.get_stock_meta(ticker)
                if industry and meta["industry"] != industry:
                    continue
                frame = market_data.load_raw(storage, ticker)
                if frame is None or frame.empty:
                    continue
                close_col = "adj_close" if "adj_close" in frame.columns else "close"
                frame = frame.dropna(subset=[close_col]).tail(2)
                latest = float(frame.iloc[-1][close_col])
                prev = float(frame.iloc[-2][close_col]) if len(frame) >= 2 else latest
                date_value = str(frame.index[-1])[:10]
                if "date" in frame.columns:
                    date_value = str(frame.iloc[-1]["date"])[:10]
                dates.append(date_value)
                change = latest - prev
                quotes.append({
                    **meta,
                    "last_close": round(latest, 4),
                    "prev_close": round(prev, 4),
                    "day_change": round(change, 4),
                    "day_change_pct": round(change / prev, 6) if prev else 0.0,
                    "as_of_date": date_value,
                })
            industries = sorted({sectors.get_stock_meta(t)["industry"] for t in settings.default_tickers})
            return _response(200, {
                "as_of_date": max(dates) if dates else datetime.now(UTC).date().isoformat(),
                "industries": industries,
                "quotes": quotes,
            })

        if path.endswith("/history"):
            ticker = (query.get("ticker") or "").upper()
            if not ticker:
                return _response(400, {"error": "ticker is required"})
            frame = market_data.load_raw(storage, ticker)
            if frame is None or frame.empty:
                return _response(404, {"error": f"No stored history for {ticker}"})
            records = json.loads(frame.reset_index().to_json(orient="records", date_format="iso"))
            return _response(200, {"ticker": ticker, "records": records})

        if path.endswith("/correlation"):
            raw = query.get("tickers") or ""
            tickers = [t.strip().upper() for t in raw.split(",") if t.strip()]
            if len(tickers) < 2:
                return _response(400, {"error": "Provide at least two tickers"})
            prices = market_data.price_history(storage, tickers, allow_download=False)
            return _response(200, analysis.diversification_insights(prices, analysis.equal_weight(tickers)))

        return _response(404, {"error": f"Unknown route: {method} {path}"})
    except Exception as exc:
        logger.exception("API handler failed")
        return _response(500, {"error": str(exc)})
