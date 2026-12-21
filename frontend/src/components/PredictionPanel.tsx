"use client";

import { useCallback, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Search, Filter, ChevronUp, ChevronDown, Clock, RefreshCw } from "lucide-react";

import { api, type HistoryRecord } from "@/lib/api";
import { currency, percent } from "@/lib/format";
import ModalDrawer from "@/components/ui/ModalDrawer";
import StockHistoryChart from "@/components/charts/StockHistoryChart";

interface Prediction {
  ticker: string;
  prediction_date: string;
  as_of_date: string;
  horizon_days: number;
  predicted_direction: "up" | "down";
  probability_up: number;
  probability_down: number;
  latest_close: number;
  model_version: string | null;
}

interface Props {
  data: { prediction_date: string; model_version: string | null; horizon_days: number; predictions: Prediction[]; failures: { ticker: string; error: string }[] } | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export default function PredictionPanel({ data, loading, error, onRefresh }: Props) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "up" | "down">("all");
  const [sortBy, setSortBy] = useState<"ticker" | "probability_up" | "latest_close">("ticker");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [peekOpen, setPeekOpen] = useState(false);
  const [peekTicker, setPeekTicker] = useState<string | null>(null);
  const [peekRecords, setPeekRecords] = useState<HistoryRecord[] | null>(null);
  const [peekLoading, setPeekLoading] = useState(false);
  const [peekError, setPeekError] = useState<string | null>(null);

  const predictions = data?.predictions ?? [];

  const filtered = useMemo(() => {
    let result = predictions.filter((p) => {
      const match = p.ticker.toLowerCase().includes(searchQuery.toLowerCase());
      if (filter === "all") return match;
      return match && p.predicted_direction === filter;
    });
    result.sort((a, b) => {
      let av: number | string, bv: number | string;
      if (sortBy === "ticker") {
        av = a.ticker;
        bv = b.ticker;
      } else if (sortBy === "probability_up") {
        av = a.probability_up;
        bv = b.probability_up;
      } else {
        av = a.latest_close;
        bv = b.latest_close;
      }
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return result;
  }, [predictions, searchQuery, filter, sortBy, sortDir]);

  const bullish = predictions.filter((p) => p.predicted_direction === "up").length;
  const bearish = predictions.filter((p) => p.predicted_direction === "down").length;

  const fetchHistory = useCallback(async (ticker: string) => {
    setPeekTicker(ticker);
    setPeekLoading(true);
    setPeekRecords(null);
    setPeekError(null);
    try {
      const response = await api.history(ticker, "6m");
      setPeekRecords(response.records);
    } catch (err) {
      setPeekError(err instanceof Error ? err.message : "Could not load history");
    } finally {
      setPeekLoading(false);
    }
  }, []);

  const handleSort = useCallback((key: "ticker" | "probability_up" | "latest_close") => {
    if (sortBy === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortBy(key);
      setSortDir("asc");
    }
  }, [sortBy, sortDir]);

  return (
    <section className="panel flex flex-col h-full">
      <div className="row between mb-4">
        <div>
          <h2 style={{ margin: 0, fontSize: 15 }}>Direction predictions</h2>
          <p className="sub" style={{ margin: "2px 0 0" }}>
            Random Forest classifier over the next {data?.horizon_days ?? 5} trading sessions. These
            are probabilities, not price targets.
          </p>
        </div>
        <button
          className="btn ghost small flex items-center gap-2"
          onClick={onRefresh}
          disabled={loading}
        >
          {loading ? (
            <span className="spin" />
          ) : (
            <>
              <RefreshCw size={16} strokeWidth={2} />
              Refresh
            </>
          )}
        </button>
      </div>

      {error ? <div className="error">{error}</div> : null}

      {!data && !loading && !error ? (
        <div className="empty">No predictions available yet. Run the refresh job or train the model.</div>
      ) : null}

      {data ? (
        <>
          <div className="row muted mb-3 text-xs" style={{ gap: 16 }}>
            <span>Prediction date: <span className="text-text">{data.prediction_date}</span></span>
            <span>•</span>
            <span>Horizon: <span className="text-text">{data.horizon_days} days</span></span>
            <span>•</span>
            <span>Model: <span className="text-text">{data.model_version ?? "n/a"}</span></span>
          </div>

          <div className="row between mb-3">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-muted" />
              <input
                type="text"
                placeholder="Filter by ticker…"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="w-48 text-xs border border-glass-border rounded-lg bg-glass-bg px-2.5 py-1.5 text-text outline-none focus:border-cyan transition-colors backdrop-blur-sm"
              />
            </div>
            <div className="flex items-center gap-1 border border-glass-border rounded-lg bg-white/5 px-1">
              {["all", "up", "down"].map((value) => (
                <button
                  key={value}
                  onClick={() => setFilter(value as "all" | "up" | "down")}
                  className={`px-2.5 py-1 text-[10px] font-medium rounded-md transition-all ${
                    filter === value
                      ? "bg-[rgba(6,182,212,0.2)] text-cyan-300"
                      : "text-muted hover:text-text"
                  }`}
                >
                  {value.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {predictions.length === 0 ? (
            <div className="empty">No predictions in this batch.</div>
          ) : (
            <>
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      <th
                        onClick={() => handleSort("ticker")}
                        className="cursor-pointer select-none"
                      >
                        Ticker
                        <span className={`ml-1 text-xs ${sortBy === "ticker" ? "text-cyan-300" : "text-muted"}`}>
                          {sortBy === "ticker" ? (sortDir === "asc" ? "▲" : "▼") : ""}
                        </span>
                      </th>
                      <th>Direction</th>
                      <th>P(up)</th>
                      <th className="right cursor-pointer select-none" onClick={() => handleSort("latest_close")}>
                        Last close
                        <span className={`ml-1 text-xs ${sortBy === "latest_close" ? "text-cyan-300" : "text-muted"}`}>
                          {sortBy === "latest_close" ? (sortDir === "asc" ? "▲" : "▼") : ""}
                        </span>
                      </th>
                      <th className="right">As of</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    <AnimatePresence>
                      {filtered.map((prediction, index) => (
                        <motion.tr
                          key={prediction.ticker}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.02 }}
                          exit={{ opacity: 0, y: 8 }}
                          className="group"
                        >
                          <td className="ticker">{prediction.ticker}</td>
                          <td>
                            <span className={`chip ${prediction.predicted_direction}`}>
                              {prediction.predicted_direction.toUpperCase()}
                            </span>
                          </td>
                          <td>
                            <div className="prob">
                              <div className="prob-track">
                                <span style={{ width: `${Math.round(prediction.probability_up * 100)}%` }} />
                              </div>
                              <span className="muted tabular-nums font-mono">{percent(prediction.probability_up)}</span>
                            </div>
                          </td>
                          <td className="right tabular-nums font-mono">
                            {currency(prediction.latest_close)}
                          </td>
                          <td className="right muted text-xs">{prediction.as_of_date}</td>
                          <td className="right">
                            <button
                              className="text-xs text-muted hover:text-cyan-300 hover:underline"
                              onClick={() => {
                                setPeekOpen(true);
                                void fetchHistory(prediction.ticker);
                              }}
                              title="Quick history peek"
                            >
                              <Clock size={14} strokeWidth={2} />
                            </button>
                          </td>
                        </motion.tr>
                      ))}
                    </AnimatePresence>
                  </tbody>
                </table>
              </div>

              {data.failures.length > 0 ? (
                <p className="mt-3 sub text-xs">
                  {data.failures.length} ticker(s) could not be scored:{" "}
                  {data.failures.map((failure) => failure.ticker).join(", ")}
                </p>
              ) : null}
            </>
          )}
        </>
      ) : null}

      <ModalDrawer
        open={peekOpen}
        onClose={() => setPeekOpen(false)}
        title={peekTicker ? `${peekTicker} — Price history` : ""}
      >
        {peekLoading ? (
          <div className="flex flex-col items-center justify-center py-8">
            <span className="spin" /> <span className="ml-2 muted">Loading history…</span>
          </div>
        ) : peekError ? (
          <div className="error">{peekError}</div>
        ) : peekRecords ? (
          <div className="flex-1 flex flex-col">
            <p className="text-xs text-muted mb-2">
              Last {peekRecords.length} closes ({peekRecords[0]?.date} →{" "}
              {peekRecords[peekRecords.length - 1]?.date})
            </p>
            <StockHistoryChart records={peekRecords} ticker={peekTicker ?? undefined} />
          </div>
        ) : null}
      </ModalDrawer>
    </section>
  );
}
