"use client";

import { useMemo, useState } from "react";

import { api, type Portfolio } from "@/lib/api";
import { currency } from "@/lib/format";

import StockSearch from "./StockSearch";

interface Props {
  userId: string;
  onCreated: (portfolio: Portfolio) => void;
}

interface Allocation {
  ticker: string;
  amount: number;
}

export default function PortfolioBuilder({ userId, onCreated }: Props) {
  const [name, setName] = useState("My first portfolio");
  const [startingCash, setStartingCash] = useState(100000);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = useMemo(
    () => allocations.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [allocations],
  );
  const remaining = startingCash - total;

  function addTicker(ticker: string) {
    setError(null);
    setAllocations((current) =>
      current.some((item) => item.ticker === ticker)
        ? current
        : [...current, { ticker, amount: 0 }],
    );
  }

  function updateAmount(ticker: string, amount: number) {
    setAllocations((current) =>
      current.map((item) => (item.ticker === ticker ? { ...item, amount } : item)),
    );
  }

  function removeTicker(ticker: string) {
    setAllocations((current) => current.filter((item) => item.ticker !== ticker));
  }

  async function submit() {
    setError(null);
    if (allocations.length === 0) {
      setError("Add at least one stock.");
      return;
    }
    if (startingCash <= 0) {
      setError("Starting cash must be positive.");
      return;
    }
    if (total <= 0) {
      setError("Allocate some virtual money to at least one stock.");
      return;
    }
    if (total > startingCash) {
      setError("Allocations exceed the starting cash.");
      return;
    }
    setSubmitting(true);
    try {
      const portfolio = await api.createPortfolio({
        user_id: userId,
        name: name.trim() || "My Portfolio",
        starting_cash: startingCash,
        allocations: allocations.map((item) => ({
          ticker: item.ticker,
          amount: Number(item.amount),
        })),
      });
      onCreated(portfolio);
      setAllocations([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create portfolio");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel">
      <h2>Build a virtual portfolio</h2>
      <p className="sub">Allocate virtual money. Fractional shares are allowed. No real orders are placed.</p>

      {error ? <div className="error">{error}</div> : null}

      <div className="grid two">
        <div>
          <div className="field">
            <label htmlFor="portfolio-name">Portfolio name</label>
            <input
              id="portfolio-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="starting-cash">Starting virtual cash (INR)</label>
            <input
              id="starting-cash"
              type="number"
              min={0}
              value={startingCash}
              onChange={(event) => setStartingCash(Number(event.target.value))}
            />
          </div>
          <StockSearch onAdd={addTicker} />
        </div>

        <div>
          <div className="row between" style={{ marginBottom: 8 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Allocations
            </span>
            <span className="muted" style={{ fontSize: 12 }}>
              {currency(total)} of {currency(startingCash)}
            </span>
          </div>

          {allocations.length === 0 ? (
            <div className="empty">Search for a stock and add it here.</div>
          ) : (
            allocations.map((item) => (
              <div className="allocation-row" key={item.ticker}>
                <span className="ticker">{item.ticker}</span>
                <input
                  type="number"
                  min={0}
                  value={item.amount}
                  onChange={(event) => updateAmount(item.ticker, Number(event.target.value))}
                />
                <button className="btn danger small" onClick={() => removeTicker(item.ticker)}>
                  Remove
                </button>
              </div>
            ))
          )}

          <div className="row between" style={{ marginTop: 14 }}>
            <span className={remaining < 0 ? "neg" : "muted"} style={{ fontSize: 12 }}>
              {remaining < 0 ? "Over budget by " : "Unused cash: "}
              {currency(Math.abs(remaining))}
            </span>
            <button className="btn primary" onClick={submit} disabled={submitting}>
              {submitting ? "Creating…" : "Create portfolio"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
