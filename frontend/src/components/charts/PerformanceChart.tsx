"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { currency } from "@/lib/format";
import type { HistoryPoint } from "@/lib/api";

interface Props {
  data: HistoryPoint[];
}

const RANGE_LABELS: Array<{ label: string; months: number }> = [
  { label: "1M", months: 1 },
  { label: "3M", months: 3 },
  { label: "6M", months: 6 },
  { label: "All", months: 0 },
];

export default function PerformanceChart({ data }: Props) {
  if (!data || data.length < 2) {
    return <div className="empty">Not enough history yet to draw a chart.</div>;
  }

  const [rangeIndex, setRangeIndex] = useState(3);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const width = 760;
  const height = 240;
  const pad = { top: 16, right: 12, bottom: 46, left: 58 };

  const filtered = rangeIndex === 3 ? data : data.slice(-Math.floor(data.length * 0.5));
  const values = filtered.map((point) => point.total_value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(max * 0.01, 1);
  const positive = filtered[filtered.length - 1].total_value >= filtered[0].total_value;
  const stroke = positive ? "#10b981" : "#f43f5e";

  const x = (index: number) =>
    pad.left + (index / (filtered.length - 1)) * (width - pad.left - pad.right);
  const y = (value: number) =>
    pad.top + (1 - (value - min) / span) * (height - pad.top - pad.bottom);

  const linePath = filtered
    .map((point, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(point.total_value)}`)
    .join(" ");
  const areaPath = `${linePath} L${x(filtered.length - 1)},${height - pad.bottom} L${x(0)},${height - pad.bottom} Z`;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleMove = (event: MouseEvent) => {
      const rect = svg.getBoundingClientRect();
      const cx = event.clientX - rect.left;
      const index = Math.round(((cx - pad.left) / (width - pad.left - pad.right)) * (filtered.length - 1));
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
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        {RANGE_LABELS.map((range) => (
          <button
            key={range.label}
            onClick={() => setRangeIndex(RANGE_LABELS.findIndex((r) => r.label === range.label))}
            className={`rounded-md px-3 py-1.5 text-xs border transition-all ${
              rangeIndex === RANGE_LABELS.findIndex((r) => r.label === range.label)
                ? "bg-[rgba(59,130,246,0.2)] border-[rgba(59,130,246,0.4)] text-cyan-300"
                : "border-[rgba(148,163,184,0.2)] text-muted hover:border-[rgba(59,130,246,0.3)] hover:text-text"
            }`}
          >
            {range.label}
          </button>
        ))}
      </div>

      <div className="relative w-full">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height={height}
          role="img"
          aria-label="Portfolio value over time"
        >
          <defs>
            <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity="0.32" />
              <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((ratio) => {
            const value = min + span * (1 - ratio);
            const yy = pad.top + ratio * (height - pad.top - pad.bottom);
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
                  {currency(value)}
                </text>
              </g>
            );
          })}
          <motion.path
            d={areaPath}
            fill="url(#areaFill)"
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
          <text
            x={pad.left}
            y={height - 8}
            fill="#94a3b8"
            fontSize="10"
            className="tabular-nums font-mono"
          >
            {filtered[0].date}
          </text>
          <text
            x={width - pad.right}
            y={height - 8}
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
                cy={y(hovered.total_value)}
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
            className="absolute left-2 top-2 rounded-lg border border-[rgba(59,130,246,0.3)] bg-glass-bg-elevated px-3 py-2 text-[11px] shadow-lg"
            style={{
              left: `${Math.min(Math.max(x(hoverIndex!), 0), width - 200)}px`,
              top: "4px",
            }}
          >
            <div className="text-muted text-[10px] mb-1">{hovered.date}</div>
            <div className="flex gap-4">
              <div>
                <div className="text-muted text-[10px]">Total value</div>
                <div className="tabular-nums font-mono text-text">{currency(hovered.total_value)}</div>
              </div>
              <div>
                <div className="text-muted text-[10px]">Holdings</div>
                <div className="tabular-nums font-mono text-text">{currency(hovered.holdings_value)}</div>
              </div>
              <div>
                <div className="text-muted text-[10px]">Cash</div>
                <div className="tabular-nums font-mono text-text">{currency(hovered.cash)}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
