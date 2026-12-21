"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { currency, percent } from "@/lib/format";
import type { HistoryRecord } from "@/lib/api";

interface Props {
  records: HistoryRecord[];
  ticker?: string;
  className?: string;
}

const RANGE_LABELS: Array<{ label: string; period: string }> = [
  { label: "1M", period: "1mo" },
  { label: "3M", period: "3mo" },
  { label: "6M", period: "6mo" },
  { label: "1Y", period: "1y" },
  { label: "2Y", period: "2y" },
  { label: "5Y", period: "5y" },
];

export default function StockHistoryChart({ records, ticker, className }: Props) {
  if (!records || records.length < 2) {
    return <div className="empty flex flex-col items-center justify-center py-8">No price history available.</div>;
  }

  const [rangeIndex, setRangeIndex] = useState(2);
  const [mode, setMode] = useState<"line" | "candles">("line");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const width = 760;
  const height = 300;
  const pad = { top: 20, right: 16, bottom: 62, left: 62 };
  const chartWidth = width - pad.left - pad.right;
  const chartHeight = height - pad.top - pad.bottom;
  const volHeight = 60;

  const filtered = records.slice();

  const closes = filtered.map((r) => r.close);
  const highs = filtered.map((r) => r.high);
  const lows = filtered.map((r) => r.low);
  const volumes = filtered.map((r) => r.volume);
  const minPrice = Math.min(...lows);
  const maxPrice = Math.max(...highs);
  const priceSpan = maxPrice - minPrice || Math.max(maxPrice * 0.01, 1);
  const maxVol = Math.max(...volumes);

  const positive = closes[closes.length - 1] >= closes[0];
  const stroke = positive ? "#10b981" : "#f43f5e";

  const x = (index: number) => pad.left + (index / (filtered.length - 1)) * chartWidth;
  const yPrice = (price: number) => pad.top + (1 - (price - minPrice) / priceSpan) * chartHeight;
  const yVol = (volume: number) => height - pad.bottom - (volume / maxVol) * volHeight;

  const first = closes[0];
  const last = closes[closes.length - 1];
  const changePct = ((last - first) / first) * 100;

  const linePath = filtered
    .map((point, index) => `${index === 0 ? "M" : "L"}${x(index)},${yPrice(point.close)}`)
    .join(" ");
  const areaPath = `${linePath} L${x(filtered.length - 1)},${height - pad.bottom} L${x(0)},${height - pad.bottom} Z`;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleMove = (event: MouseEvent) => {
      const rect = svg.getBoundingClientRect();
      const cx = event.clientX - rect.left;
      const index = Math.round(((cx - pad.left) / chartWidth) * (filtered.length - 1));
      const clamped = Math.max(0, Math.min(filtered.length - 1, index));
      setHoverIndex(clamped);
    };
    const handleLeave = () => setHoverIndex(null);
    svg.addEventListener("mousemove", handleMove);
    svg.addEventListener("mouseleave", handleLeave);
    return () => {
      svg.removeEventListener("mousemove", handleMove);
      svg.removeEventListener("mouseleave", handleLeave);
    };
  }, [filtered]);

  const hovered = hoverIndex !== null ? filtered[hoverIndex] : null;

  return (
    <section className={`panel flex flex-col h-full ${className || ""}`}>
      <div className="row between mb-3">
        <div>
          <h2 style={{ margin: 0, fontSize: 15 }}>
            {ticker ? `${ticker} Price History` : "Price History"}
          </h2>
          <p className="sub" style={{ margin: "2px 0 0" }}>
            OHLCV data stored in S3, served via API Gateway + Lambda
          </p>
        </div>
        <div className="flex items-center gap-2">
          {RANGE_LABELS.map((range) => (
            <button
              key={range.label}
              onClick={() => {
                setRangeIndex(RANGE_LABELS.findIndex((r) => r.label === range.label));
              }}
              className={`rounded-md px-3 py-1.5 text-xs border transition-all ${
                rangeIndex === RANGE_LABELS.findIndex((r) => r.label === range.label)
                  ? "bg-[rgba(59,130,246,0.2)] border-[rgba(59,130,246,0.4)] text-cyan-300"
                  : "border-[rgba(148,163,184,0.2)] text-muted hover:border-[rgba(59,130,246,0.3)] hover:text-text"
              }`}
            >
              {range.label}
            </button>
          ))}
          <button
            onClick={() => setMode(mode === "line" ? "candles" : "line")}
            className="rounded-md px-3 py-1.5 text-xs border border-[rgba(148,163,184,0.2)] text-muted transition-all hover:border-[rgba(59,130,246,0.3)] hover:text-text"
          >
            {mode === "line" ? "Candles" : "Line"}
          </button>
        </div>
      </div>

      <div className="relative w-full h-[360px]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height + volHeight}`}
          width="100%"
          height={height + volHeight}
          role="img"
          aria-label={`${ticker || "Stock"} price history`}
        >
          <defs>
            <linearGradient id="stockAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
              <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((ratio) => {
            const price = minPrice + priceSpan * (1 - ratio);
            const yy = pad.top + ratio * chartHeight;
            return (
              <g key={ratio}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={yy}
                  y2={yy}
                  stroke="#1e293b"
                  strokeDasharray="4 6"
                />
                <text
                  x={pad.left - 8}
                  y={yy + 4}
                  fill="#94a3b8"
                  fontSize="10"
                  textAnchor="end"
                  className="tabular-nums font-mono"
                >
                  {currency(price)}
                </text>
              </g>
            );
          })}

          {mode === "line" ? (
            <>
              <motion.path
                d={areaPath}
                fill="url(#stockAreaFill)"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.9, ease: "easeOut" }}
              />
              <motion.path
                d={linePath}
                fill="none"
                stroke={stroke}
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.9, ease: "easeOut" }}
              />
            </>
          ) : (
            filtered.map((record, index) => {
              const up = record.close >= record.open;
              const candleColor = up ? "#10b981" : "#f43f5e";
              const cx = x(index);
              const candleWidth = Math.max(4, chartWidth / filtered.length * 0.6);
              const highY = yPrice(record.high);
              const lowY = yPrice(record.low);
              const openY = yPrice(record.open);
              const closeY = yPrice(record.close);
              const topY = Math.min(openY, closeY);
              const bottomY = Math.max(openY, closeY);
              return (
                <g key={record.date} transform={`translate(${cx - candleWidth / 2},0)`}>
                  <line
                    x1={candleWidth / 2}
                    x2={candleWidth / 2}
                    y1={highY}
                    y2={lowY}
                    stroke={candleColor}
                    strokeWidth="1"
                    opacity="0.7"
                  />
                  <rect
                    x={0}
                    y={topY}
                    width={candleWidth}
                    height={Math.max(bottomY - topY, 1)}
                    fill={candleColor}
                    opacity={up ? 0.9 : 0.9}
                    stroke={candleColor}
                    strokeWidth="0.5"
                  />
                </g>
              );
            })
          )}

          <g transform={`translate(0,${height - pad.bottom + 8})`}>
            {[0, 0.5, 1].map((ratio) => {
              const volume = maxVol * ratio;
              const yy = yVol(volume);
              return (
                <g key={ratio}>
                  <line
                    x1={pad.left}
                    x2={width - pad.right}
                    y1={yy}
                    y2={yy}
                    stroke="#1e293b"
                    strokeDasharray="2 4"
                    strokeWidth="0.5"
                    opacity="0.4"
                  />
                  <text
                    x={pad.left - 6}
                    y={yy + 4}
                    fill="#6b7280"
                    fontSize="9"
                    textAnchor="end"
                    className="font-mono"
                  >
                    {(volume / 1e6).toFixed(1)}M
                  </text>
                </g>
              );
            })}
            <rect
              x={pad.left}
              y={height - pad.bottom}
              width={chartWidth}
              height={volHeight}
              fill="none"
              stroke="#1e293b"
              strokeWidth="1"
              opacity="0.3"
            />
          </g>

          <text
            x={pad.left}
            y={height + volHeight - 8}
            fill="#94a3b8"
            fontSize="10"
            className="tabular-nums font-mono"
          >
            {filtered[0].date}
          </text>
          <text
            x={width - pad.right}
            y={height + volHeight - 8}
            fill="#94a3b8"
            fontSize="10"
            textAnchor="end"
            className="tabular-nums font-mono"
          >
            {filtered[filtered.length - 1].date}
          </text>

          {hovered && hoverIndex !== null && (
            <g>
              <line
                x1={x(hoverIndex!)}
                y1={pad.top}
                x2={x(hoverIndex!)}
                y2={height - pad.bottom}
                stroke={stroke}
                strokeDasharray="4 4"
                strokeWidth="1"
                opacity="0.6"
              />
              <circle
                cx={x(hoverIndex!)}
                cy={yPrice(hovered.close)}
                r={5}
                fill={stroke}
                stroke="#050811"
                strokeWidth="2"
              >
                <animate
                  attributeName="r"
                  values="5;7;5"
                  dur="1.2s"
                  repeatCount="indefinite"
                />
              </circle>
            </g>
          )}
        </svg>

        {hovered && (
          <div
            className="absolute left-2 top-2 rounded-lg border border-[rgba(59,130,246,0.3)] bg-glass-bg-elevated px-3 py-2 text-[11px] shadow-lg pointer-events-none"
            style={{
              left: `${Math.min(Math.max(x(hoverIndex!), 0), width - 220)}px`,
              top: "4px",
            }}
          >
            <div className="text-muted text-[10px] mb-1">{hovered.date}</div>
            <div className="flex gap-4">
              <div>
                <div className="text-muted text-[10px]">Open</div>
                <div className="tabular-nums font-mono text-text">{currency(hovered.open)}</div>
              </div>
              <div>
                <div className="text-muted text-[10px]">High</div>
                <div className="tabular-nums font-mono text-text">{currency(hovered.high)}</div>
              </div>
              <div>
                <div className="text-muted text-[10px]">Low</div>
                <div className="tabular-nums font-mono text-text">{currency(hovered.low)}</div>
              </div>
              <div>
                <div className="text-muted text-[10px]">Close</div>
                <div className={`tabular-nums font-mono text-text ${changePct >= 0 ? "pos" : "neg"}`}>
                  {currency(hovered.close)}
                </div>
              </div>
              <div>
                <div className="text-muted text-[10px]">Vol</div>
                <div className="tabular-nums font-mono text-text">
                  {(hovered.volume / 1e6).toFixed(2)}M
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-3 row between text-xs">
        <div className="flex gap-3">
          <div>
            <div className="text-muted">Start</div>
            <div className="tabular-nums font-mono text-text">{currency(first)}</div>
          </div>
          <div>
            <div className="text-muted">End</div>
            <div className="tabular-nums font-mono text-text">{currency(last)}</div>
          </div>
          <div className={`text-${positive ? "emerald-400" : "rose-400"}`}>
            {changePct >= 0 ? "+" : ""}{changePct.toFixed(2)}%
          </div>
        </div>
        <div className="text-muted">Mode: {mode === "line" ? "Line" : "Candlestick"} · Source: S3</div>
      </div>
    </section>
  );
}
