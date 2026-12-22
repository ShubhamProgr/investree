"use client";

import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { currency, percent } from "@/lib/format";

interface Props {
  weights: Record<string, number>;
  cash: number;
  holdingsValue: number;
  totalValue: number;
}

export default function AllocationDonutChart({ weights, cash, holdingsValue, totalValue }: Props) {
  const [activeIndex, setActiveIndex] = useState<number | undefined>();
  const colors = ["#3b5ba5", "#7da0de", "#64748b", "#4b5563", "#94a3b8", "#a8b0bd"];
  const data = [
    ...Object.entries(weights).map(([name, weight]) => ({
      name, weight, value: weight * totalValue,
    })),
    ...(cash > 0 ? [{ name: "CASH", weight: cash / totalValue, value: cash }] : []),
  ];

  const active = activeIndex !== undefined ? data[activeIndex] : null;

  return (
    <div className="flex flex-col items-center">
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="weight"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={62}
              outerRadius={88}
              paddingAngle={2}
              onMouseEnter={(_, index) => setActiveIndex(index)}
              onMouseLeave={() => setActiveIndex(undefined)}
            >
              {data.map((item, index) => (
                <Cell key={item.name} fill={item.name === "CASH" ? "#64748b" : colors[index % colors.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{ background: "var(--surface-elevated)", border: "1px solid var(--border)", borderRadius: 10 }}
              formatter={(_, name, item) => [`${percent(item.payload.weight)} · ${currency(item.payload.value)}`, name]}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="text-center -mt-2">
        <div className="text-xl font-bold tabular-nums">{currency(active?.value ?? totalValue)}</div>
        <div className="text-xs text-[var(--text-muted)]">{active?.name ?? "Total portfolio"} · {percent(active?.weight ?? 1)}</div>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {data.map((item, index) => (
          <button
            key={item.name}
            className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-2 py-1 text-xs"
            onMouseEnter={() => setActiveIndex(index)}
            onMouseLeave={() => setActiveIndex(undefined)}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: item.name === "CASH" ? "#64748b" : colors[index % colors.length] }} />
            <span>{item.name}</span>
            <span className="tabular-nums">{percent(item.weight)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
