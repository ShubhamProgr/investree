"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { currency, percent } from "@/lib/format";

interface Props {
  weights: Record<string, number>;
  cash: number;
  holdingsValue: number;
  totalValue: number;
}

export default function AllocationDonutChart({
  weights,
  cash,
  holdingsValue,
  totalValue,
}: Props) {
  const [hoveredTicker, setHoveredTicker] = useState<string | null>(null);

  const entries = Object.entries(weights);
  const totalWeighted = entries.reduce((sum, [, w]) => sum + w, 0);
  const cashWeight = totalValue > 0 ? cash / totalValue : 0;

  const allSegments = [
    ...entries.map(([ticker, weight]) => ({ ticker, weight })),
    { ticker: "CASH", weight: cashWeight },
  ].filter((s) => s.weight > 0.001);

  const centerValue = hoveredTicker
    ? hoveredTicker === "CASH"
      ? { ticker: "CASH", pct: cashWeight * 100, value: cash }
      : (() => {
          const found = entries.find(([t]) => t === hoveredTicker);
          if (!found) return { ticker: "ALL", pct: 100, value: totalValue };
          const [, w] = found;
          return { ticker: hoveredTicker, pct: w * 100, value: w * holdingsValue };
        })()
    : { ticker: "ALL", pct: 100, value: totalValue };

  const cx = 110;
  const cy = 110;
  const radius = 90;
  const circumference = 2 * Math.PI * radius;

  const segments = allSegments.map((segment, index) => {
    const startAngle = index === 0 ? 0 : allSegments.slice(0, index).reduce((sum, s) => sum + s.weight, 0) * 2 * Math.PI;
    const endAngle = startAngle + segment.weight * 2 * Math.PI;
    const startX = cx + radius * Math.cos(startAngle - Math.PI / 2);
    const startY = cy + radius * Math.sin(startAngle - Math.PI / 2);
    const endX = cx + radius * Math.cos(endAngle - Math.PI / 2);
    const endY = cy + radius * Math.sin(endAngle - Math.PI / 2);
    const largeArc = segment.weight > 0.5 ? 1 : 0;
    const d = `M ${startX} ${startY} A ${radius} ${radius} 0 ${largeArc} 1 ${endX} ${endY}`;
    return { segment, d };
  });

  const colorFor = (ticker: string) => {
    if (ticker === "CASH") return "#64748b";
    const colors = ["#06b6d4", "#3b82f6", "#10b981", "#f59e0b", "#a855f7", "#f43f5e"];
    const idx = entries.findIndex(([t]) => t === ticker);
    return colors[Math.max(0, idx) % colors.length];
  };

  return (
    <div className="flex flex-col items-center gap-4 p-4">
      <svg width="220" height="220" viewBox="0 0 220 220" role="img" aria-label="Allocation donut">
        {segments.map(({ segment, d }, index) => (
          <motion.path
            key={segment.ticker}
            d={d}
            fill="none"
            stroke={colorFor(segment.ticker)}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: circumference * (1 - segment.weight) }}
            transition={{ delay: index * 0.08, duration: 0.8, ease: "easeOut" }}
            onMouseEnter={() => setHoveredTicker(segment.ticker)}
            onMouseLeave={() => setHoveredTicker(null)}
            style={{ cursor: "pointer" }}
          />
        ))}
        <circle cx={cx} cy={cy} r={62} fill="#050811" stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
      </svg>

      <div className="text-center">
        <div className="flex items-baseline gap-2">
          <span className="tabular-nums font-mono text-2xl font-bold text-text">
            {centerValue.pct.toFixed(1)}%
          </span>
          <span className="text-xs text-muted">allocated</span>
        </div>
        <div className="text-xs text-muted tabular-nums font-mono">
          {currency(centerValue.value)}
        </div>
        <div className="mt-1 text-[10px] text-muted capitalize">
          {centerValue.ticker}
        </div>
      </div>

      <div className="flex gap-2 max-w-xs">
        {allSegments.map((segment) => (
          <button
            key={segment.ticker}
            onMouseEnter={() => setHoveredTicker(segment.ticker)}
            onMouseLeave={() => setHoveredTicker(null)}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs border transition-all ${
              hoveredTicker === segment.ticker
                ? "bg-[rgba(59,130,246,0.2)] border-[rgba(59,130,246,0.4)] text-text"
                : "border-[rgba(148,163,184,0.2)] text-muted hover:border-[rgba(59,130,246,0.3)]"
            }`}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: colorFor(segment.ticker) }}
            />
            <span className="truncate w-[70px]">{segment.ticker}</span>
            <span className="tabular-nums font-mono text-muted">{percent(segment.weight)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
