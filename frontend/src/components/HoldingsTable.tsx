"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Holding, Portfolio } from "@/lib/api";
import { currency, displaySymbol, percent, signedCurrency, signedPercent } from "@/lib/format";
import StockSearch from "@/components/StockSearch";

interface Props {
  portfolio: Portfolio;
  busy: boolean;
  onAdd: (ticker: string, amount: number) => Promise<void>;
  onRemove: (holdingId: string) => Promise<void>;
}

type SortKey = "ticker" | "quantity" | "entry_price" | "latest_price" | "day_change" | "current_value" | "weight" | "profit_loss";

export default function HoldingsTable({ portfolio, busy, onAdd, onRemove }: Props) {
  const [query, setQuery] = useState("");
  const [industry, setIndustry] = useState("All");
  const [sortKey, setSortKey] = useState<SortKey>("ticker");
  const [ascending, setAscending] = useState(true);
  const [pendingTicker, setPendingTicker] = useState<string | null>(null);
  const [amount, setAmount] = useState(10000);

  const industries = useMemo(
    () => ["All", ...Array.from(new Set(portfolio.holdings.map((holding) => holding.industry).filter(Boolean)))],
    [portfolio.holdings],
  );

  const rows = useMemo(() => {
    const filtered = portfolio.holdings.filter((holding) => {
      const haystack = `${holding.ticker} ${holding.name || ""} ${holding.industry || ""}`.toLowerCase();
      return haystack.includes(query.toLowerCase()) && (industry === "All" || holding.industry === industry);
    });
    return [...filtered].sort((a, b) => {
      const av = a[sortKey as keyof Holding] as number | string | null | undefined;
      const bv = b[sortKey as keyof Holding] as number | string | null | undefined;
      const result = typeof av === "number" && typeof bv === "number" ? av - bv : String(av ?? "").localeCompare(String(bv ?? ""));
      return ascending ? result : -result;
    });
  }, [portfolio.holdings, query, industry, sortKey, ascending]);

  const sort = (key: SortKey) => {
    if (sortKey === key) setAscending((value) => !value);
    else {
      setSortKey(key);
      setAscending(true);
    }
  };

  const headers: Array<[string, SortKey]> = [
    ["Stock", "ticker"], ["Qty", "quantity"], ["Avg. Entry", "entry_price"],
    ["LTP", "latest_price"], ["Day Change", "day_change"], ["Current Value", "current_value"],
    ["Weight", "weight"], ["Total P/L", "profit_loss"],
  ];

  return (
    <section className="panel holdings-table">
      <div className="row between mb-4">
        <div>
          <h2 style={{ margin: 0, fontSize: 15 }}>Holdings</h2>
          <p className="sub" style={{ margin: "2px 0 0" }}>Search, sort, top up, or remove positions.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search holdings"
            className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
          />
          <select
            value={industry}
            onChange={(event) => setIndustry(event.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
          >
            {industries.map((name) => <option key={name}>{name}</option>)}
          </select>
        </div>
      </div>

      {portfolio.holdings.length === 0 ? (
        <div className="empty">No holdings yet. Add a stock below.</div>
      ) : (
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                {headers.map(([label, key]) => (
                  <th
                    key={key}
                    className="cursor-pointer"
                    onClick={() => sort(key)}
                    aria-sort={sortKey === key ? (ascending ? "ascending" : "descending") : "none"}
                  >
                    {label}{sortKey === key ? (ascending ? " ↑" : " ↓") : ""}
                  </th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((holding) => {
                const pnlPositive = (holding.profit_loss ?? 0) >= 0;
                const dayPositive = (holding.day_change_pct ?? 0) >= 0;
                return (
                  <tr key={holding.id || holding.ticker}>
                    <td className="ticker">
                      <strong>{displaySymbol(holding.ticker)}</strong>
                      <div className="text-[11px] text-[var(--text-muted)]">{holding.name || "NSE stock"}</div>
                      {holding.industry ? <span className="ticker-industry">{holding.industry}</span> : null}
                    </td>
                    <td className="right tabular-nums">{holding.quantity.toFixed(4)}</td>
                    <td className="right tabular-nums">{currency(holding.entry_price)}</td>
                    <td className="right tabular-nums">{currency(holding.latest_price)}</td>
                    <td className={`right ${dayPositive ? "pos" : "neg"}`}>
                      {signedCurrency(holding.day_change)}<br />
                      <span className="text-[11px]">{signedPercent(holding.day_change_pct)}</span>
                    </td>
                    <td className="right tabular-nums">{currency(holding.current_value)}</td>
                    <td className="right">
                      <div className="tabular-nums">{percent(holding.weight)}</div>
                      <div className="allocation-bar"><span style={{ width: `${(holding.weight || 0) * 100}%` }} /></div>
                    </td>
                    <td className={`right ${pnlPositive ? "pos" : "neg"}`}>
                      {signedCurrency(holding.profit_loss)}<br />
                      <span className="text-[11px]">{percent(holding.profit_loss_pct)}</span>
                    </td>
                    <td className="right whitespace-nowrap">
                      <button className="btn ghost small" onClick={() => setPendingTicker(holding.ticker)} disabled={busy}>
                        <Plus size={14} /> Top up
                      </button>
                      <button className="btn danger small ml-2" onClick={() => void onRemove(holding.id)} disabled={busy} aria-label={`Remove ${holding.ticker}`}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td><strong>Total</strong></td>
                <td /><td />
                <td />
                <td className={(portfolio.day_change ?? 0) >= 0 ? "pos" : "neg"}>{signedCurrency(portfolio.day_change)}</td>
                <td className="right tabular-nums">{currency(portfolio.holdings_value)}</td>
                <td className="right tabular-nums">{percent(1)}</td>
                <td className={(portfolio.profit_loss ?? 0) >= 0 ? "pos" : "neg"}>{signedCurrency(portfolio.profit_loss)}</td>
                <td />
              </tr>
              <tr>
                <td><strong>Unused cash</strong></td><td /><td /><td /><td /><td className="right tabular-nums">{currency(portfolio.cash)}</td><td /><td /><td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div className="mt-4 grid two items-end">
        <StockSearch onAdd={setPendingTicker} />
        {pendingTicker ? (
          <div>
            <label htmlFor="topup-amount">Top up {pendingTicker}</label>
            <div className="flex gap-2">
              <input id="topup-amount" type="number" min={1} value={amount} onChange={(event) => setAmount(Number(event.target.value))} />
              <button className="btn primary" disabled={busy || amount <= 0} onClick={() => void onAdd(pendingTicker, amount)}>
                Add ₹
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
