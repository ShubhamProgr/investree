"use client";

import { useMemo, useState } from "react";
import {
  Area, Bar, ComposedChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { currency, compactCurrency, displaySymbol } from "@/lib/format";
import type { HistoryRecord } from "@/lib/api";

const RANGES = [
  { label: "1M", days: 30 }, { label: "3M", days: 90 }, { label: "6M", days: 180 },
  { label: "1Y", days: 365 }, { label: "2Y", days: 730 }, { label: "5Y", days: 1825 },
] as const;

export default function StockHistoryChart({ records, ticker, className }: {
  records: HistoryRecord[]; ticker?: string; className?: string;
}) {
  const [range, setRange] = useState("1Y");
  const filtered = useMemo(() => {
    if (!records?.length) return [];
    const selected = RANGES.find((item) => item.label === range);
    if (!selected) return records;
    const end = new Date(records[records.length - 1].date);
    const start = new Date(end);
    start.setDate(start.getDate() - selected.days);
    return records.filter((record) => new Date(record.date) >= start);
  }, [records, range]);

  if (filtered.length < 2) {
    return <div className="empty">No price history available.</div>;
  }

  const positive = filtered[filtered.length - 1].close >= filtered[0].close;
  const color = positive ? "var(--positive)" : "var(--critical)";
  const volumeColor = (record: HistoryRecord) => record.close >= record.open ? "var(--positive)" : "var(--critical)";

  return (
    <section className={`panel flex flex-col h-full ${className || ""}`}>
      <div className="row between mb-3">
        <div>
          <h2 style={{ margin: 0, fontSize: 15 }}>{displaySymbol(ticker || "")} Price History</h2>
          <p className="sub" style={{ margin: "2px 0 0" }}>Adjusted daily OHLCV market data</p>
        </div>
        <div className="flex gap-2 flex-wrap justify-end">
          {RANGES.map((item) => (
            <button
              key={item.label}
              onClick={() => setRange(item.label)}
              className={`rounded-md px-3 py-1.5 text-xs border ${range === item.label ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--border)] text-[var(--text-muted)]"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="h-[360px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={filtered} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="4 6" vertical={false} />
            <XAxis dataKey="date" tick={{ fill: "var(--text-muted)", fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={32} />
            <YAxis yAxisId="price" tickFormatter={compactCurrency} tick={{ fill: "var(--text-muted)", fontSize: 10 }} tickLine={false} axisLine={false} width={64} />
            <YAxis yAxisId="volume" orientation="right" hide />
            <Tooltip
              contentStyle={{ background: "var(--surface-elevated)", border: "1px solid var(--border)", borderRadius: 10 }}
              formatter={(value, name) => {
                if (name === "volume") return [Number(value).toLocaleString("en-IN"), "Volume"];
                return [currency(Number(value)), String(name).toUpperCase()];
              }}
            />
            <Bar yAxisId="volume" dataKey="volume" fill="var(--text-muted)" opacity={0.22} radius={[2, 2, 0, 0]} />
            <Area yAxisId="price" type="monotone" dataKey="close" stroke={color} fill={color} fillOpacity={0.12} strokeWidth={2.5} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
