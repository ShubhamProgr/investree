"use client";

import { useMemo, useState } from "react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { compactCurrency, currency } from "@/lib/format";
import type { HistoryPoint } from "@/lib/api";

const RANGES = [
  { label: "1M", months: 1 }, { label: "3M", months: 3 },
  { label: "6M", months: 6 }, { label: "1Y", months: 12 },
  { label: "All", months: 0 },
] as const;

export default function PerformanceChart({ data }: { data: HistoryPoint[] }) {
  const [range, setRange] = useState<string>("All");
  const filtered = useMemo(() => {
    if (!data?.length) return [];
    const selected = RANGES.find((item) => item.label === range);
    if (!selected || selected.months === 0) return data;
    const end = new Date(data[data.length - 1].date);
    const start = new Date(end);
    start.setMonth(start.getMonth() - selected.months);
    return data.filter((point) => new Date(point.date) >= start);
  }, [data, range]);

  if (filtered.length < 2) {
    return <div className="empty">Not enough history yet to draw a chart.</div>;
  }

  const positive = filtered[filtered.length - 1].total_value >= filtered[0].total_value;
  const color = positive ? "var(--positive)" : "var(--critical)";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {RANGES.map((item) => (
          <button
            key={item.label}
            className={`rounded-md px-3 py-1.5 text-xs border ${range === item.label ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--border)] text-[var(--text-muted)]"}`}
            onClick={() => setRange(item.label)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={filtered} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="portfolioArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--border)" strokeDasharray="4 6" vertical={false} />
            <XAxis dataKey="date" tick={{ fill: "var(--text-muted)", fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={32} />
            <YAxis tickFormatter={compactCurrency} tick={{ fill: "var(--text-muted)", fontSize: 10 }} tickLine={false} axisLine={false} width={64} />
            <Tooltip
              contentStyle={{ background: "var(--surface-elevated)", border: "1px solid var(--border)", borderRadius: 10 }}
              formatter={(value, name) => [currency(Number(value)), name === "total_value" ? "Total Value" : name === "holdings_value" ? "Holdings Value" : "Cash"]}
              labelFormatter={(label) => String(label)}
            />
            <Area type="monotone" dataKey="total_value" stroke={color} fill="url(#portfolioArea)" strokeWidth={2.5} activeDot={{ r: 5 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
