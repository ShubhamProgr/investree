"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { percent, number } from "@/lib/format";
import type { CorrelationResponse } from "@/lib/api";

interface Props {
  data: CorrelationResponse;
}

function cellColor(value: number): string {
  const magnitude = Math.min(1, Math.abs(value));
  const alpha = 0.1 + magnitude * 0.55;
  return value >= 0 ? `rgba(16, 185, 129, ${alpha})` : `rgba(244, 63, 94, ${alpha})`;
}

function strengthLabel(value: number): string {
  const m = Math.abs(value);
  if (m >= 0.7) return "High Positive";
  if (m >= 0.4) return "Moderate";
  if (m >= 0.15) return "Weak";
  return "Negligible";
}

export default function CorrelationHeatmap({ data }: Props) {
  const { tickers, matrix } = data.correlation;
  const [hovered, setHovered] = useState<{ row: number; col: number } | null>(null);

  if (!tickers.length) {
    return <div className="empty">No correlation data available.</div>;
  }

  const cellSize = 56;
  const highlightedRow = hovered?.row;
  const highlightedCol = hovered?.col;

  const volatilityEntries = Object.entries(data.annualised_volatility);
  const concentration = data.concentration;
  const avgCorr = data.average_pairwise_correlation;

  return (
    <div className="flex flex-col gap-4">
      <div style={{ overflowX: "auto" }}>
        <div className="relative">
          <table className="heatmap">
            <thead>
              <tr>
                <th className="w-[56px]" />
                {tickers.map((ticker, colIndex) => (
                  <th
                    key={ticker}
                    className={`w-[56px] h-[56px] rotate-[-45deg] origin-[left_bottom] text-[11px] font-medium transition-colors ${
                      highlightedCol !== null && highlightedCol === colIndex
                        ? "text-cyan-300"
                        : "text-muted"
                    }`}
                    style={{ transformOrigin: "left bottom" }}
                  >
                    <div className="inline-block -rotate-45 pl-1">{ticker}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((row, rowIndex) => (
                <tr key={tickers[rowIndex]}>
                  <th
                    className={`w-[56px] h-[56px] flex items-center justify-end pr-2 text-[11px] font-medium transition-colors ${
                      highlightedRow !== null && highlightedRow === rowIndex
                        ? "text-cyan-300"
                        : "text-muted"
                    }`}
                  >
                    {tickers[rowIndex]}
                  </th>
                  {row.map((value, colIndex) => {
                    const isHighlighted =
                      highlightedRow !== null &&
                      highlightedRow === rowIndex &&
                      highlightedCol !== null &&
                      highlightedCol === colIndex;
                    return (
                      <motion.td
                        key={`${rowIndex}-${colIndex}`}
                        className="cell w-[56px] h-[56px] text-xs font-semibold tabular-nums font-mono transition-colors"
                        style={{
                          background: cellColor(value),
                          color:
                            Math.abs(value) > 0.55 || isHighlighted ? "#050811" : "#f1f5f9",
                          transform: isHighlighted ? "scale(1.05)" : "scale(1)",
                          borderColor: isHighlighted
                            ? "rgba(59, 130, 246, 0.5)"
                            : "rgba(148, 163, 184, 0.14)",
                          borderWidth: isHighlighted ? 2 : 1,
                        }}
                        onMouseEnter={() => setHovered({ row: rowIndex, col: colIndex })}
                        onMouseLeave={() => setHovered(null)}
                      >
                        {value.toFixed(2)}
                        <AnimatePresence>
                          {isHighlighted ? (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.8 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.8 }}
                              className="absolute -top-8 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-glass-border bg-glass-bg-elevated px-3 py-2 text-[11px] shadow-lg pointer-events-none"
                              style={{ left: "50%" }}
                            >
                              <div className="text-muted text-[10px] mb-1">
                                {tickers[rowIndex]} × {tickers[colIndex]}
                              </div>
                              <div className="tabular-nums font-mono text-text">
                                {number(value, 3)} · {strengthLabel(value)}
                              </div>
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                      </motion.td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          <div
            className="absolute left-[56px] top-0 h-full w-[4px] bg-[rgba(59,130,246,0.4)] rounded-l-full hidden md:block"
            style={{
              transform: `translateY(${((highlightedRow ?? 0) * cellSize + cellSize / 2)}px)`,
              transition: "transform 0.3s ease",
            }}
          />
        </div>
      </div>

      <div className="grid two" style={{ marginTop: 16 }}>
        <div className="glass p-4">
          <h2 className="text-xs font-semibold text-muted uppercase tracking-wider mb-3">
            Annualised volatility
          </h2>
          <div className="space-y-2">
            {volatilityEntries.map(([ticker, value]) => (
              <div key={ticker} className="flex justify-between items-center">
                <span className="text-xs text-muted">{ticker}</span>
                <span className="text-xs tabular-nums font-mono text-text">{percent(value)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="glass p-4">
          <h2 className="text-xs font-semibold text-muted uppercase tracking-wider mb-3">
            Diversification gauges
          </h2>
          <div className="space-y-3">
            {concentration ? (
              <>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted">Effective holdings</span>
                  <span className="tabular-nums font-mono text-text">{concentration.effective_holdings.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted">Largest weight</span>
                  <span className="tabular-nums font-mono text-text">{percent(concentration.top_weight)}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted">Concentration (HHI)</span>
                  <span className="tabular-nums font-mono text-text">{concentration.hhi.toFixed(4)}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted">Avg. pairwise correlation</span>
                  <span className="tabular-nums font-mono text-text">
                    {avgCorr === null || avgCorr === undefined ? "—" : number(avgCorr, 3)}
                  </span>
                </div>
              </>
            ) : (
              <div className="empty">No concentration data.</div>
            )}
          </div>
          <p className="mt-3 text-[10px] text-muted leading-relaxed">
            Lower correlation and lower concentration generally indicate more diversified exposure.
            This is descriptive analysis, not investment advice.
          </p>
        </div>
      </div>

      <div className="mt-2 flex gap-2 items-center text-[10px] text-muted">
        <span className="flex items-center gap-1">
          <span className="w-3 h-3 rounded-full bg-emerald-500/80" />
          Positive
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-3 rounded-full bg-rose-500/80" />
          Negative
        </span>
      </div>
    </div>
  );
}
