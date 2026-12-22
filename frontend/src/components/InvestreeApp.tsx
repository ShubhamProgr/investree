"use client";

import { useCallback, useEffect, useState } from "react";
import { MotionConfig } from "framer-motion";
import { Plus } from "lucide-react";

import {
  api,
  type CorrelationResponse,
  type HistoryRecord,
  type Portfolio,
  type PredictionsResponse,
} from "@/lib/api";

import Topbar from "@/components/layout/Topbar";
import MarketTickerScreen from "@/components/MarketTickerScreen";
import ModalDrawer from "@/components/ui/ModalDrawer";
import StockSearch from "@/components/StockSearch";
import StockHistoryChart from "@/components/charts/StockHistoryChart";
import CorrelationHeatmap from "@/components/charts/CorrelationHeatmap";
import PortfolioBuilder from "@/components/PortfolioBuilder";
import PortfolioDashboard from "@/components/PortfolioDashboard";
import PredictionPanel from "@/components/PredictionPanel";
import { ToastProvider } from "@/components/ui/ToastProvider";
import BackgroundVideo from "@/components/ui/BackgroundVideo";

type Tab = "portfolio" | "predictions" | "diversification";

const USER_KEY = "investree_user_id";

interface PortfolioRef {
  id: string;
  name: string;
}

const PRESET_BASKETS: Record<string, string> = {
  "NIFTY IT": "TCS.NS, INFY.NS, HCLTECH.NS, WIPRO.NS, TECHM.NS",
  "Banking & Finance": "HDFCBANK.NS, ICICIBANK.NS, KOTAKBANK.NS, AXISBANK.NS, SBIN.NS",
  "Energy & Power": "RELIANCE.NS, ONGC.NS, NTPC.NS, POWERGRID.NS, COALINDIA.NS",
  "Pharma": "SUNPHARMA.NS, DRREDDY.NS, CIPLA.NS, DIVISLAB.NS, APOLLOHOSP.NS",
};

export default function InvestreeApp() {
  const [userId, setUserId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("portfolio");
  const [builderOpen, setBuilderOpen] = useState(false);
  const [stockExplorerOpen, setStockExplorerOpen] = useState(false);
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [stockRecords, setStockRecords] = useState<HistoryRecord[] | null>(null);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);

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

  useEffect(() => {
    if (tab === "predictions" && !predictions && !predictionsLoading) {
      void refreshPredictions();
    }
  }, [tab, predictions, predictionsLoading, refreshPredictions]);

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
    setBuilderOpen(false);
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

  const useActivePortfolio = () => {
    if (!active || active.holdings.length < 2) return;
    const tickers = active.holdings.map((holding) => holding.ticker).join(", ");
    setDivInput(tickers);
    void runCorrelation(tickers);
    setTab("diversification");
  };

  const fillPreset = (tickers: string) => {
    setDivInput(tickers);
    setTab("diversification");
  };

  const fetchStockHistory = useCallback(async (ticker: string) => {
    setSelectedTicker(ticker);
    setStockLoading(true);
    setStockError(null);
    setStockRecords(null);
    try {
      const response = await api.history(ticker, "1y");
      setStockRecords(response.records);
    } catch (err) {
      setStockError(err instanceof Error ? err.message : "Could not load stock history");
    } finally {
      setStockLoading(false);
    }
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <div className="app">
          <BackgroundVideo />
          <div className="app-main">
            <Topbar
              tab={tab}
              setTab={setTab}
              hasPortfolios={portfolios.length > 0}
              onNewPortfolio={() => setBuilderOpen(true)}
            />

            <div className="container">
              {error ? <div className="error">{error}</div> : null}

              {tab === "portfolio" ? (
                <>
                  <MarketTickerScreen
                    onSelectStock={(ticker) => {
                      setStockExplorerOpen(true);
                      void fetchStockHistory(ticker);
                    }}
                  />
                  <div className="ticker-action-row">
                    <button className="btn primary" onClick={() => setBuilderOpen(true)}>
                      <Plus size={16} /> Create your paper portfolio
                    </button>
                    {portfolios.length > 0 ? (
                      <button className="btn ghost" onClick={() => setTab("diversification")}>
                        Explore diversification
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}

              {tab === "portfolio" ? (
                <div className="grid" style={{ gap: 20 }}>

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
                    <PortfolioDashboard
                      portfolio={active}
                      onChanged={handleChanged}
                      onDeleted={handleDeleted}
                      onRefresh={() => void loadPortfolio(active.id)}
                    />
                  ) : null}

                  {!portfolios.length && !loadingPortfolio && !active ? (
                    <div className="panel">
                      <div className="flex flex-col items-center justify-center py-10">
                        <div className="w-20 h-20 rounded-2xl border border-[rgba(148,163,184,0.2)] bg-[rgba(148,163,184,0.05)] flex items-center justify-center text-muted mb-4">
                          <Plus size={28} strokeWidth={2} />
                        </div>
                        <h3 className="text-sm font-semibold text-text">No portfolios yet</h3>
                        <p className="mt-2 text-xs text-muted max-w-xs leading-relaxed text-center">
                          Create your first virtual portfolio to start simulating holdings and
                          performance.
                        </p>
                        <button
                          onClick={() => setBuilderOpen(true)}
                          className="mt-6 btn primary text-xs px-4 py-2 flex items-center gap-2"
                        >
                          <Plus size={14} strokeWidth={2} />
                          Create portfolio
                        </button>
                      </div>
                    </div>
                  ) : null}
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
                        <div className="relative">
                          <input
                            id="div-tickers"
                            value={divInput}
                            onChange={(event) => setDivInput(event.target.value)}
                            className="w-full py-2 px-3 border border-glass-border rounded-lg bg-glass-bg text-text outline-none focus:border-cyan transition-colors backdrop-blur-sm"
                          />
                          {divInput && (
                            <button
                              type="button"
                              onClick={() => setDivInput("")}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-text"
                            >
                              <span className="w-4 h-4">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M18 6L6 18M6 6l12 12" />
                                </svg>
                              </span>
                            </button>
                          )}
                        </div>
                        <div className="mt-2 flex gap-2 flex-wrap">
                          <button
                            className="btn ghost text-xs px-2 py-1"
                            onClick={() => useActivePortfolio()}
                            disabled={!active || active.holdings.length < 2}
                          >
                            Use Active Portfolio
                          </button>
                          {Object.entries(PRESET_BASKETS).map(([name, tickers]) => (
                            <button
                              key={name}
                              className="btn ghost text-xs px-2 py-1"
                              onClick={() => fillPreset(tickers)}
                            >
                              {name}
                            </button>
                          ))}
                        </div>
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
                personalised financial advice. No real trades are placed. Market data comes from
                yfinance; model outputs are probabilities, not price targets.
              </footer>
            </div>
          </div>

          <ModalDrawer
            open={builderOpen}
            onClose={() => setBuilderOpen(false)}
            title="Build a virtual portfolio"
            size="lg"
          >
            <PortfolioBuilder userId={userId!} onCreated={handleCreated} />
          </ModalDrawer>

          <ModalDrawer
            open={stockExplorerOpen}
            onClose={() => setStockExplorerOpen(false)}
            title="Stock explorer — NSE price history"
            size="xl"
          >
            <div className="flex flex-col h-full">
              <div className="mb-4">
                <StockSearch onAdd={fetchStockHistory} />
              </div>
              {stockError ? (
                <div className="error mb-4">{stockError}</div>
              ) : null}
              {stockLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center py-10">
                  <span className="spin" /> <span className="ml-2 muted">Loading price history…</span>
                </div>
              ) : selectedTicker && stockRecords ? (
                <div className="flex-1">
                  <StockHistoryChart
                    records={stockRecords}
                    ticker={selectedTicker}
                  />
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center py-10">
                  <div className="empty">Search for a ticker to view its NSE price history.</div>
                </div>
              )}
            </div>
          </ModalDrawer>
        </div>
      </ToastProvider>
    </MotionConfig>
  );
}
