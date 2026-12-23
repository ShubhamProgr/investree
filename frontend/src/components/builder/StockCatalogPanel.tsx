"use client";

import { useMemo, useState } from "react";
import { Activity, Check, Plus, Search } from "lucide-react";

import {
  api,
  type HistoryRecord,
  type StockCatalogItem,
  type StockCatalogResponse,
} from "@/lib/api";
import {
  compactMarketCap,
  currency,
  displaySymbol,
  formatRatio,
  percent,
  signedPercent,
} from "@/lib/format";

import ModalDrawer from "@/components/ui/ModalDrawer";
import StockHistoryChart from "@/components/charts/StockHistoryChart";
import { SkeletonLine } from "@/components/ui/Skeleton";

import type { Allocation } from "./CreatePortfolioView";

type SortKey =
  | "ticker"
  | "day_change_pct"
  | "return_1y"
  | "annualised_volatility"
  | "risk_probability"
  | "pe_ratio"
  | "market_cap";

interface Props {
  catalog: StockCatalogResponse | null;
  loading: boolean;
  error: string | null;
  allocations: Allocation[];
  onAddTicker: (ticker: string) => void;
}

function tierClass(tier: string | null | undefined): string {
  const normalised = (tier || "").toLowerCase();
  return normalised === "low" || normalised === "high" ? normalised : "moderate";
}

function sortValue(stock: StockCatalogItem, key: SortKey): number | string | null {
  switch (key) {
    case "ticker":
      return stock.ticker;
    case "day_change_pct":
      return stock.day_change_pct;
    case "return_1y":
      return stock.stats?.return_1y ?? null;
    case "annualised_volatility":
      return stock.stats?.annualised_volatility ?? null;
    case "risk_probability":
      return stock.risk?.risk_probability ?? null;
    case "pe_ratio":
      return stock.fundamentals?.pe_ratio ?? null;
    case "market_cap":
      return stock.fundamentals?.market_cap ?? null;
    default:
      return null;
  }
}

export default function StockCatalogPanel({
  catalog,
  loading,
  error,
  allocations,
  onAddTicker,
}: Props) {
  const [query, setQuery] = useState("");
  const [industry, setIndustry] = useState("All");
  const [sortKey, setSortKey] = useState<SortKey>("risk_probability");
  const [ascending, setAscending] = useState(false);

  const [chartOpen, setChartOpen] = useState(false);
  const [chartTicker, setChartTicker] = useState<string | null>(null);
  const [chartRecords, setChartRecords] = useState<HistoryRecord[] | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);

  const addedTickers = useMemo(
    () => new Set(allocations.map((item) => item.ticker)),
    [allocations],
  );

  const industries = useMemo(
    () => ["All", ...(catalog?.industries ?? [])],
    [catalog],
  );

  const direct = query.trim().toUpperCase();
  const exactMatch = useMemo(
    () =>
      catalog?.stocks.find(
        (stock) =>
          stock.ticker.toUpperCase() === direct ||
          stock.symbol.toUpperCase() === direct,
      ),
    [catalog, direct],
  );
  const canAddCustom =
    /^[A-Z0-9.\-]{1,20}$/.test(direct) && !exactMatch;

  const filteredStocks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = (catalog?.stocks ?? []).filter((stock) => {
      const haystack = `${stock.ticker} ${stock.symbol} ${stock.name} ${stock.industry}`.toLowerCase();
      const matchesQuery = !needle || haystack.includes(needle);
      const matchesIndustry = industry === "All" || stock.industry === industry;
      return matchesQuery && matchesIndustry;
    });
    return [...list].sort((a, b) => {
      const aValue = sortValue(a, sortKey);
      const bValue = sortValue(b, sortKey);
      const aMissing = aValue === null || aValue === undefined;
      const bMissing = bValue === null || bValue === undefined;
      if (aMissing && bMissing) return 0;
      if (aMissing) return 1;
      if (bMissing) return -1;
      let result = 0;
      if (typeof aValue === "number" && typeof bValue === "number") {
        result = aValue - bValue;
      } else {
        result = String(aValue).localeCompare(String(bValue));
      }
      return ascending ? result : -result;
    });
  }, [catalog, query, industry, sortKey, ascending]);

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (!direct) return;
    if (exactMatch) {
      onAddTicker(exactMatch.ticker);
      return;
    }
    if (/^[A-Z0-9.\-]{1,20}$/.test(direct)) {
      onAddTicker(direct);
      setQuery("");
    }
  }

  async function openChart(ticker: string) {
    setChartTicker(ticker);
    setChartOpen(true);
    setChartLoading(true);
    setChartError(null);
    setChartRecords(null);
    try {
      const response = await api.history(ticker, "1y");
      setChartRecords(response.records);
    } catch (err) {
      setChartError(err instanceof Error ? err.message : "Could not load stock history");
    } finally {
      setChartLoading(false);
    }
  }

  return (
    <section className="panel stock-catalog-panel">
      <div className="row between" style={{ alignItems: "flex-start", gap: 12 }}>
        <div>
          <h2>Stock catalog</h2>
          <p className="sub" style={{ margin: "2px 0 0" }}>
            Market basics, historical risk stats, ML snapshots, fundamentals, and calculated risk
            probability.
          </p>
        </div>
        {loading && catalog ? (
          <span className="muted builder-updating" aria-live="polite">
            <span className="spin" /> Updating…
          </span>
        ) : null}
      </div>

      <div className="catalog-controls">
        <div className="catalog-search">
          <Search size={15} className="catalog-search-icon" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search ticker, name, or industry"
            aria-label="Search stock catalog"
          />
        </div>
        <select
          value={sortKey}
          onChange={(event) => setSortKey(event.target.value as SortKey)}
          aria-label="Sort stocks"
        >
          <option value="risk_probability">Sort: Risk Prob</option>
          <option value="annualised_volatility">Sort: Volatility</option>
          <option value="return_1y">Sort: 1Y Return</option>
          <option value="pe_ratio">Sort: P/E</option>
          <option value="market_cap">Sort: Market Cap</option>
          <option value="day_change_pct">Sort: Day Change</option>
          <option value="ticker">Sort: Ticker</option>
        </select>
        <button
          type="button"
          className="btn ghost small"
          onClick={() => setAscending((value) => !value)}
          aria-label="Toggle sort direction"
        >
          {ascending ? "Asc" : "Desc"}
        </button>
      </div>

      <div className="industry-chips">
        {industries.map((name) => (
          <button
            key={name}
            type="button"
            className={`chip ${industry === name ? "active" : ""}`}
            onClick={() => setIndustry(name)}
            aria-pressed={industry === name}
          >
            {name}
          </button>
        ))}
      </div>

      {canAddCustom ? (
        <button
          type="button"
          className="btn ghost small catalog-custom-add"
          onClick={() => {
            onAddTicker(direct);
            setQuery("");
          }}
        >
          <Plus size={14} /> Add custom ticker {direct}
        </button>
      ) : null}

      {error ? <div className="error">{error}</div> : null}

      {loading && !catalog ? (
        <div className="catalog-list" style={{ marginTop: 12 }}>
          {[0, 1, 2, 3].map((index) => (
            <div className="catalog-row" key={index}>
              <SkeletonLine width="40%" height={14} />
              <SkeletonLine width="80%" />
              <SkeletonLine width="60%" last />
            </div>
          ))}
        </div>
      ) : filteredStocks.length === 0 ? (
        <div className="empty">
          {catalog ? "No stocks match your filters." : "Catalog unavailable."}
        </div>
      ) : (
        <div className="catalog-list">
          {filteredStocks.map((stock) => {
            const added = addedTickers.has(stock.ticker);
            const riskProbability = stock.risk?.risk_probability ?? null;
            const tier = stock.risk?.risk_tier ?? null;
            const riskMeterClass = tierClass(tier);
            const low = stock.fundamentals?.week_52_low;
            const high = stock.fundamentals?.week_52_high;
            const last = stock.last_close;
            const rangePosition =
              low !== null &&
              low !== undefined &&
              high !== null &&
              high !== undefined &&
              last !== null &&
              last !== undefined &&
              high > low
                ? Math.min(100, Math.max(0, ((last - low) / (high - low)) * 100))
                : null;
            const riskTitle = stock.risk
              ? `Statistical ${percent(stock.risk.statistical_loss_prob)} · ML downside ${
                  stock.risk.ml_probability_down === null
                    ? "—"
                    : percent(stock.risk.ml_probability_down)
                } · ${stock.risk.method === "hybrid" ? "Hybrid" : "Historical only"}`
              : "Risk probability unavailable";

            return (
              <article className="catalog-row" key={stock.ticker}>
                <div className="catalog-row-head">
                  <div className="catalog-identity">
                    <div className="row" style={{ gap: 8, alignItems: "center" }}>
                      <span className="ticker">
                        {displaySymbol(stock.symbol || stock.ticker)}
                      </span>
                      <span className="catalog-ticker-raw">{stock.ticker}</span>
                      <span className="chip">{stock.industry}</span>
                    </div>
                    <div className="catalog-name">{stock.name}</div>
                  </div>
                  <div className="catalog-price">
                    <strong>{currency(stock.last_close)}</strong>
                    <span
                      className={
                        (stock.day_change_pct ?? 0) > 0
                          ? "pos"
                          : (stock.day_change_pct ?? 0) < 0
                            ? "neg"
                            : "muted"
                      }
                    >
                      {signedPercent(stock.day_change_pct)}
                    </span>
                  </div>
                </div>

                <div className="catalog-risk-strip">
                  <div
                    className={`risk-meter ${riskMeterClass}`}
                    title={riskTitle}
                    aria-label={riskTitle}
                  >
                    <span
                      style={{
                        width: `${Math.min(Math.max((riskProbability ?? 0) * 100, 0), 100)}%`,
                      }}
                    />
                  </div>
                  <div className="row" style={{ gap: 8, alignItems: "center" }}>
                    <span className="muted" style={{ fontSize: 11 }}>
                      Risk probability:{" "}
                      <strong>{riskProbability === null ? "—" : percent(riskProbability)}</strong>
                    </span>
                    {tier ? (
                      <span className={`tier-badge ${riskMeterClass}`}>{tier}</span>
                    ) : null}
                    {stock.prediction?.predicted_direction ? (
                      <span
                        className={`chip ${
                          stock.prediction.predicted_direction === "up" ? "up" : "down"
                        }`}
                        title={`P(up) ${percent(stock.prediction.probability_up)} · P(down) ${percent(
                          stock.prediction.probability_down,
                        )}`}
                      >
                        ML {stock.prediction.predicted_direction.toUpperCase()} · P(up){" "}
                        {percent(stock.prediction.probability_up)}
                      </span>
                    ) : (
                      <span className="chip">Historical only</span>
                    )}
                  </div>
                  {stock.risk ? (
                    <div className="muted catalog-risk-breakdown">{riskTitle}</div>
                  ) : null}
                </div>

                <div className="catalog-metric-grid">
                  <div className="catalog-metric">
                    <span>Ann. Volatility</span>
                    <strong>{percent(stock.stats?.annualised_volatility)}</strong>
                  </div>
                  <div className="catalog-metric">
                    <span>1Y Return</span>
                    <strong
                      className={
                        (stock.stats?.return_1y ?? 0) > 0
                          ? "pos"
                          : (stock.stats?.return_1y ?? 0) < 0
                            ? "neg"
                            : "muted"
                      }
                    >
                      {signedPercent(stock.stats?.return_1y)}
                    </strong>
                  </div>
                  <div className="catalog-metric">
                    <span>Max Drawdown</span>
                    <strong className={(stock.stats?.max_drawdown ?? 0) < 0 ? "neg" : "muted"}>
                      {percent(stock.stats?.max_drawdown)}
                    </strong>
                  </div>
                  <div className="catalog-metric">
                    <span>Sharpe</span>
                    <strong>{formatRatio(stock.stats?.sharpe_ratio)}</strong>
                  </div>
                </div>

                <div className="catalog-metric-grid catalog-fundamentals-grid">
                  <div className="catalog-metric">
                    <span>Market Cap</span>
                    <strong>{compactMarketCap(stock.fundamentals?.market_cap)}</strong>
                  </div>
                  <div className="catalog-metric">
                    <span>P/E</span>
                    <strong>{formatRatio(stock.fundamentals?.pe_ratio)}</strong>
                  </div>
                  <div className="catalog-metric">
                    <span>52W Range</span>
                    <strong>
                      {low !== null &&
                      low !== undefined &&
                      high !== null &&
                      high !== undefined
                        ? `${currency(low)} – ${currency(high)}`
                        : "—"}
                    </strong>
                    {rangePosition !== null ? (
                      <div className="w52-range" title="Current price within 52-week range">
                        <span style={{ left: `${rangePosition}%` }} />
                      </div>
                    ) : null}
                  </div>
                  <div className="catalog-metric">
                    <span>Beta</span>
                    <strong>{formatRatio(stock.fundamentals?.beta)}</strong>
                  </div>
                  <div className="catalog-metric">
                    <span>Div Yield</span>
                    <strong>{percent(stock.fundamentals?.dividend_yield)}</strong>
                  </div>
                </div>

                <div className="catalog-actions">
                  <button
                    type="button"
                    className="btn primary small"
                    onClick={() => onAddTicker(stock.ticker)}
                    disabled={added}
                  >
                    {added ? <Check size={14} /> : <Plus size={14} />}
                    {added ? "Added" : "Add"}
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => void openChart(stock.ticker)}
                  >
                    <Activity size={14} /> Chart
                  </button>
                  {stock.as_of_date ? (
                    <span className="muted" style={{ fontSize: 10, marginLeft: "auto" }}>
                      As of {stock.as_of_date}
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ModalDrawer
        open={chartOpen}
        onClose={() => setChartOpen(false)}
        title={`${displaySymbol(chartTicker || "")} price history`}
        size="xl"
      >
        <div className="flex flex-col">
          {chartError ? <div className="error mb-4">{chartError}</div> : null}
          {chartLoading ? (
            <div className="flex items-center justify-center py-10">
              <span className="spin" /> <span className="ml-2 muted">Loading price history…</span>
            </div>
          ) : chartTicker && chartRecords ? (
            <StockHistoryChart records={chartRecords} ticker={chartTicker} />
          ) : (
            <div className="empty">No price history available.</div>
          )}
        </div>
      </ModalDrawer>
    </section>
  );
}
