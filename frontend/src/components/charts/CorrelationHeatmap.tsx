"use client";

import { Fragment, useState } from "react";
import { number, percent } from "@/lib/format";
import type { CorrelationResponse } from "@/lib/api";

function cellColor(value: number) {
  const alpha = 0.12 + Math.min(1, Math.abs(value)) * 0.58;
  return value >= 0 ? `rgba(21,128,61,${alpha})` : `rgba(185,28,28,${alpha})`;
}

export default function CorrelationHeatmap({ data }: { data: CorrelationResponse }) {
  const [hovered, setHovered] = useState<{ row: number; col: number } | null>(null);
  const { tickers, matrix } = data.correlation;
  if (!tickers.length) return <div className="empty">No correlation data available.</div>;

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <div
          className="grid gap-1 min-w-max"
          style={{ gridTemplateColumns: `80px repeat(${tickers.length}, 64px)` }}
        >
          <div />
          {tickers.map((ticker) => <div key={ticker} className="px-1 text-right text-[11px] text-[var(--text-muted)]">{ticker}</div>)}
          {matrix.map((row, rowIndex) => (
            <Fragment key={tickers[rowIndex]}>
              <div className="flex items-center justify-end pr-2 text-[11px] text-[var(--text-muted)]">{tickers[rowIndex]}</div>
              {row.map((value, colIndex) => (
                <div
                  key={`${rowIndex}-${colIndex}`}
                  className="relative grid h-16 w-16 place-items-center rounded-md text-xs font-mono tabular-nums text-[var(--text)]"
                  style={{ background: cellColor(value), outline: hovered?.row === rowIndex && hovered?.col === colIndex ? "2px solid var(--accent)" : undefined }}
                  onMouseEnter={() => setHovered({ row: rowIndex, col: colIndex })}
                  onMouseLeave={() => setHovered(null)}
                  aria-label={`${tickers[rowIndex]} and ${tickers[colIndex]} correlation ${number(value, 3)}`}
                >
                  {value.toFixed(2)}
                  {hovered?.row === rowIndex && hovered?.col === colIndex ? (
                    <div className="absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-[11px] shadow-lg">
                      {tickers[rowIndex]} × {tickers[colIndex]}: {number(value, 3)}
                    </div>
                  ) : null}
                </div>
              ))}
            </Fragment>
          ))}
        </div>
      </div>
      <div className="grid two">
        <div className="glass p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase text-[var(--text-muted)]">Annualised volatility</h2>
          {Object.entries(data.annualised_volatility).map(([ticker, value]) => (
            <div key={ticker} className="flex justify-between py-1 text-xs">
              <span className="text-[var(--text-muted)]">{ticker}</span>
              <span className="tabular-nums">{percent(value)}</span>
            </div>
          ))}
        </div>
        <div className="glass p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase text-[var(--text-muted)]">Diversification</h2>
          {data.concentration ? (
            <>
              <div className="flex justify-between py-1 text-xs"><span className="text-[var(--text-muted)]">Effective holdings</span><span>{number(data.concentration.effective_holdings)}</span></div>
              <div className="flex justify-between py-1 text-xs"><span className="text-[var(--text-muted)]">Largest weight</span><span>{percent(data.concentration.top_weight)}</span></div>
              <div className="flex justify-between py-1 text-xs"><span className="text-[var(--text-muted)]">Concentration (HHI)</span><span>{number(data.concentration.hhi, 4)}</span></div>
              <div className="flex justify-between py-1 text-xs"><span className="text-[var(--text-muted)]">Avg. pairwise correlation</span><span>{number(data.average_pairwise_correlation, 3)}</span></div>
            </>
          ) : <div className="empty">No concentration data.</div>}
        </div>
      </div>
    </div>
  );
}
