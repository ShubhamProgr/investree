"use client";

import { useCallback, useEffect, useState } from "react";

import {
  api,
  type CorrelationResponse,
  type Portfolio,
  type PredictionsResponse,
} from "@/lib/api";

import CorrelationHeatmap from "./CorrelationHeatmap";
import PortfolioBuilder from "./PortfolioBuilder";
import PortfolioDashboard from "./PortfolioDashboard";
import PredictionPanel from "./PredictionPanel";

type Tab = "portfolio" | "predictions" | "diversification";

const USER_KEY = "investree_user_id";

interface PortfolioRef {
  id: string;
  name: string;
}

export default function InvestreeApp() {
  const [userId, setUserId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("portfolio");
  const [health, setHealth] = useState<{ storage: string; database: string } | null>(null);
  const [healthError, setHealthError] = useState(false);

  const [portfolios, setPortfolios] = useState<PortfolioRef[]>([]);
  const [active, setActive] = useState<Portfolio | null>(null);
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [predictions, setPredictions] = useState<PredictionsResponse | null>(null);
  const [predictionsLoading, setPredictionsLoading] = useState(false);
  const [predictionsError, setPredictionsError] = useState<string | null>(null);

  const [divInput, setDivInput] = useState("RELIANCE.NS, TCS.NS, INFY.NS");
  const [correlation, setCorrelation] = useState<CorrelationResponse | null>(null);
  const [correlationLoading, setCorrelationLoading] = useState(false);
  const [correlationError, setCorrelationError] = useState<string | null>(null);

  const loadPortfolio = useCallback(async (id: string) => {
    setLoadingPortfolio(true);
    setError(null);
    try {
      const portfolio = await api.getPortfolio(id);
      setActive(portfolio);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load portfolio");
    } finally {
      setLoadingPortfolio(false);
    }
  }, []);

  useEffect(() => {
    let id = window.localStorage.getItem(USER_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `user-${Date.now()}`;
      window.localStorage.setItem(USER_KEY, id);
    }
    setUserId(id);
    api
      .health()
      .then(setHealth)
      .catch(() => setHealthError(true));
  }, []);

  useEffect(() => {
    if (!userId) return;
    api
      .listPortfolios(userId)
      .then((response) => {
        setPortfolios(response.portfolios);
        if (response.portfolios.length > 0) {
          void loadPortfolio(response.portfolios[0].id);
        }
      })
      .catch((err: Error) => setError(err.message));
  }, [userId, loadPortfolio]);

  const refreshPredictions = useCallback(async () => {
    setPredictionsLoading(true);
    setPredictionsError(null);
    try {
      const response = await api.predictions();
      setPredictions(response);
    } catch (err) {
      setPredictions(null);
      setPredictionsError(err instanceof Error ? err.message : "Could not load predictions");
    } finally {
      setPredictionsLoading(false);
    }
  }, []);

  const runCorrelation = useCallback(async (raw: string) => {
    const tickers = raw
      .split(",")
      .map((ticker) => ticker.trim().toUpperCase())
      .filter(Boolean);
    if (tickers.length < 2) {
      setCorrelationError("Provide at least two tickers.");
      return;
    }
    setCorrelationLoading(true);
    setCorrelationError(null);
    try {
      setCorrelation(await api.correlation(tickers));
    } catch (err) {
      setCorrelation(null);
      setCorrelationError(err instanceof Error ? err.message : "Could not load analysis");
    } finally {
      setCorrelationLoading(false);
    }
  }, []);

  function handleCreated(portfolio: Portfolio) {
    setPortfolios((current) => [{ id: portfolio.id, name: portfolio.name }, ...current]);
    setActive(portfolio);
    setTab("portfolio");
  }

  function handleChanged(portfolio: Portfolio) {
    setActive(portfolio);
    setPortfolios((current) =>
      current.map((item) => (item.id === portfolio.id ? { ...item, name: portfolio.name } : item)),
    );
  }

  function handleDeleted(id: string) {
    const remaining = portfolios.filter((item) => item.id !== id);
    setPortfolios(remaining);
    if (active?.id === id) {
      setActive(null);
      if (remaining[0]) {
        void loadPortfolio(remaining[0].id);
      }
    }
  }

  function openDiversification() {
    if (active && active.holdings.length >= 2) {
      const tickers = active.holdings.map((holding) => holding.ticker).join(", ");
      setDivInput(tickers);
      void runCorrelation(tickers);
    }
    setTab("diversification");
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <nav className="side-nav" aria-label="Primary">
          <button
            className={`side-link ${tab === "portfolio" ? "active" : ""}`}
            onClick={() => setTab("portfolio")}
            aria-current={tab === "portfolio" ? "page" : undefined}
            title="Portfolio simulator"
          >
            <span className="side-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 3v18h18" />
                <path d="M7 14l4-4 3 3 5-6" />
              </svg>
            </span>
            <span className="side-text">Portfolio simulator</span>
          </button>
          <button
            className={`side-link ${tab === "predictions" ? "active" : ""}`}
            onClick={() => {
              setTab("predictions");
              if (!predictions && !predictionsLoading) void refreshPredictions();
            }}
            aria-current={tab === "predictions" ? "page" : undefined}
            title="Model predictions"
          >
            <span className="side-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="3 17 9 11 13 15 21 7" />
                <polyline points="15 7 21 7 21 13" />
              </svg>
            </span>
            <span className="side-text">Model predictions</span>
          </button>
          <button
            className={`side-link ${tab === "diversification" ? "active" : ""}`}
            onClick={openDiversification}
            aria-current={tab === "diversification" ? "page" : undefined}
            title="Diversification"
          >
            <span className="side-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
            </span>
            <span className="side-text">Diversification</span>
          </button>
        </nav>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="brand">
            <div className="brand-mark">IT</div>
            <div className="brand-text">
              <h1>Investree</h1>
              <p>Simulate today. Invest smarter tomorrow.</p>
            </div>
          </div>

          <span className="status-pill">
            <span className={`dot ${healthError ? "bad" : ""}`} />
            {healthError
              ? "API offline"
              : health
                ? `${health.storage} storage · ${health.database} db`
                : "Connecting…"}
          </span>
        </header>

        <div className="container">
          {error ? <div className="error">{error}</div> : null}

      {tab === "portfolio" ? (
        <div className="grid" style={{ gap: 20 }}>
          {userId ? <PortfolioBuilder userId={userId} onCreated={handleCreated} /> : null}

          {portfolios.length > 0 ? (
            <div className="panel">
              <div className="row between">
                <div>
                  <h2>Your portfolios</h2>
                  <p className="sub">Select a portfolio to view its simulated performance.</p>
                </div>
              </div>
              <div className="row">
                {portfolios.map((portfolio) => (
                  <button
                    key={portfolio.id}
                    className={`btn small ${active?.id === portfolio.id ? "primary" : ""}`}
                    onClick={() => void loadPortfolio(portfolio.id)}
                    disabled={loadingPortfolio}
                  >
                    {portfolio.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {loadingPortfolio ? (
            <div className="panel">
              <span className="spin" /> <span className="muted">Loading portfolio…</span>
            </div>
          ) : active ? (
            <PortfolioDashboard portfolio={active} onChanged={handleChanged} onDeleted={handleDeleted} />
          ) : (
            <div className="panel">
              <div className="empty">
                Create a virtual portfolio above to see holdings, performance, and profit/loss.
              </div>
            </div>
          )}
        </div>
      ) : null}

      {tab === "predictions" ? (
        <div className="grid" style={{ gap: 16 }}>
          <PredictionPanel
            data={predictions}
            loading={predictionsLoading}
            error={predictionsError}
            onRefresh={() => void refreshPredictions()}
          />
        </div>
      ) : null}

      {tab === "diversification" ? (
        <div className="grid" style={{ gap: 16 }}>
          <section className="panel">
            <h2>Correlation and diversification</h2>
            <p className="sub">
              Analyse historical return relationships between selected stocks. Lower correlation
              generally means more diversification.
            </p>
            <div className="row" style={{ alignItems: "flex-end" }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <label htmlFor="div-tickers">Tickers (comma separated)</label>
                <input
                  id="div-tickers"
                  value={divInput}
                  onChange={(event) => setDivInput(event.target.value)}
                />
              </div>
              <button
                className="btn primary"
                onClick={() => void runCorrelation(divInput)}
                disabled={correlationLoading}
              >
                {correlationLoading ? "Analysing…" : "Analyse"}
              </button>
            </div>
          </section>

          {correlationError ? <div className="error">{correlationError}</div> : null}

          <section className="panel">
            {correlation ? (
              <CorrelationHeatmap data={correlation} />
            ) : (
              <div className="empty">
                Enter at least two tickers and run the analysis to see the correlation heatmap.
              </div>
            )}
          </section>
        </div>
      ) : null}

      <footer className="footer">
        Investree is an educational paper-trading and market-analysis tool. Predictions and
        simulated portfolio results are not guarantees of future performance and are not
        personalised financial advice. No real trades are placed. Market data comes from yfinance;
        model outputs are probabilities, not price targets.
      </footer>
        </div>
      </div>
    </div>
  );
}
