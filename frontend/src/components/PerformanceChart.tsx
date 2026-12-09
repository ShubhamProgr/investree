"use client";

import type { HistoryPoint } from "@/lib/api";
import { currency } from "@/lib/format";

interface Props {
  data: HistoryPoint[];
}

export default function PerformanceChart({ data }: Props) {
  if (!data || data.length < 2) {
    return <div className="empty">Not enough history yet to draw a chart.</div>;
  }

  const width = 760;
  const height = 240;
  const pad = { top: 16, right: 12, bottom: 26, left: 58 };
  const values = data.map((point) => point.total_value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(max * 0.01, 1);

  const x = (index: number) =>
    pad.left + (index / (data.length - 1)) * (width - pad.left - pad.right);
  const y = (value: number) =>
    pad.top + (1 - (value - min) / span) * (height - pad.top - pad.bottom);

  const line = data.map((point, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(point.total_value)}`).join(" ");
  const area = `${line} L${x(data.length - 1)},${height - pad.bottom} L${x(0)},${height - pad.bottom} Z`;
  const stroke = "#3b82f6";

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Portfolio value over time">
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
              <text x={pad.left - 8} y={yy + 4} fill="#94a3b8" fontSize="10" textAnchor="end">
                {currency(value)}
              </text>
            </g>
          );
        })}
        <path d={area} fill="url(#areaFill)" />
        <path d={line} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <text x={pad.left} y={height - 8} fill="#94a3b8" fontSize="10">
          {data[0].date}
        </text>
        <text x={width - pad.right} y={height - 8} fill="#94a3b8" fontSize="10" textAnchor="end">
          {data[data.length - 1].date}
        </text>
      </svg>
    </div>
  );
}
