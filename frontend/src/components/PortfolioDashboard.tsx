"use client";

import { useState } from "react";

import { api, type Portfolio } from "@/lib/api";
import { currency, percent, signedCurrency } from "@/lib/format";

import PerformanceChart from "./PerformanceChart";
import StockSearch from "./StockSearch";

interface Props {
  portfolio: Portfolio;
  onChanged: (portfolio: Portfolio) => void;
  onDeleted: (id: string) => void;
}

export default function PortfolioDashboard({ portfolio, onChanged, onDeleted }: Props) {
  const [pendingTicker, setPendingTicker] = useState<string | null>(null);
  const [amount, setAmount] = useState(10000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const positive = portfolio.profit_loss >= 0;

  async function addHolding() {
    if (!pendingTicker) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.addHolding(portfolio.id, {
        ticker: pendingTicker,
        amount: Number(amount),
      });
      onChanged(updated);
      setPendingTicker(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add holding");
    } finally {
      setBusy(false);
    }
  }

  async function removeHolding(holdingId: string) {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.deleteHolding(portfolio.id, holdingId);
      onChanged(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove holding");
    } finally {
      setBusy(false);
    }
  }

  async function removePortfolio() {
    if (!window.confirm(`Delete "${portfolio.name}"?`)) return;
    setBusy(true);
    try {
      await api.deletePortfolio(portfolio.id);
      onDeleted(portfolio.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete portfolio");
      setBusy(false);
    }
  }

  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="row between">
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>{portfolio.name}</h2>
          <p className="sub" style={{ margin: "4px 0 0" }}>
            Started with {currency(portfolio.starting_cash)}
          </p>
        </div>
        <button className="btn danger small" onClick={removePortfolio} disabled={busy}>
          Delete portfolio
        </button>
      </div>

      {error ? <div className="error">{error}</div> : null}

      <div className="grid three">
        <div className="stat">
          <div className="label">Total value</div>
          <div className="value">{currency(portfolio.total_value)}</div>
          <div className={`delta ${positive ? "pos" : "neg"}`}>
            {signedCurrency(portfolio.profit_loss)} ({percent(portfolio.profit_loss_pct)})
          </div>
        </div>
        <div className="stat">
          <div className="label">Holdings value</div>
          <div className="value">{currency(portfolio.holdings_value)}</div>
          <div className="delta muted">Cost basis {currency(portfolio.total_cost)}</div>
        </div>
        <div className="stat">
          <div className="label">Unused cash</div>
          <div className="value">{currency(portfolio.cash)}</div>
          <div className="delta muted">{portfolio.holdings.length} holding(s)</div>
        </div>
      </div>

      <section className="panel">
        <h2>Portfolio value over time</h2>
        <p className="sub">Simulated valuation using stored adjusted closes.</p>
        <PerformanceChart data={portfolio.history} />
      </section>

      <section className="panel">
        <div className="row between">
          <div>
            <h2>Holdings</h2>
            <p className="sub">Entry and latest prices use the adjusted close.</p>
          </div>
        </div>

        {portfolio.holdings.length === 0 ? (
          <div className="empty">No holdings yet. Add a stock below.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Ticker</th>
                  <th className="right">Allocated</th>
                  <th className="right">Entry</th>
                  <th className="right">Qty</th>
                  <th className="right">Latest</th>
                  <th className="right">Value</th>
                  <th className="right">P/L</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {portfolio.holdings.map((holding) => {
                  const gain = (holding.profit_loss ?? 0) >= 0;
                  return (
                    <tr key={holding.id ?? holding.ticker}>
                      <td className="ticker">{holding.ticker}</td>
                      <td className="right">{currency(holding.allocation)}</td>
                      <td className="right">{currency(holding.entry_price)}</td>
                      <td className="right">{holding.quantity.toFixed(4)}</td>
                      <td className="right">{currency(holding.latest_price)}</td>
                      <td className="right">{currency(holding.current_value)}</td>
                      <td className={`right ${gain ? "pos" : "neg"}`}>
                        {signedCurrency(holding.profit_loss)}
                        <br />
                        <span style={{ fontSize: 11 }}>{percent(holding.profit_loss_pct)}</span>
                      </td>
                      <td className="right">
                        <button
                          className="btn danger small"
                          onClick={() => removeHolding(holding.id)}
                          disabled={busy}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ marginTop: 18, borderTop: "1px solid var(--border)", paddingTop: 16 }}>
          <div className="grid two">
            <StockSearch onAdd={setPendingTicker} />
            <div>
              {pendingTicker ? (
                <>
                  <label htmlFor="add-amount">Amount to allocate to {pendingTicker}</label>
                  <input
                    id="add-amount"
                    type="number"
                    min={1}
                    value={amount}
                    onChange={(event) => setAmount(Number(event.target.value))}
                  />
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="btn primary" onClick={addHolding} disabled={busy}>
                      Add holding
                    </button>
                    <button className="btn ghost" onClick={() => setPendingTicker(null)}>
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <p className="sub" style={{ marginTop: 8 }}>
                  Select a stock to add another holding. Available cash: {currency(portfolio.cash)}.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>Allocation by stock</h2>
        <p className="sub">Based on current simulated value.</p>
        {Object.keys(portfolio.weights).length === 0 ? (
          <div className="empty">No allocations yet.</div>
        ) : (
          Object.entries(portfolio.weights).map(([ticker, weight]) => (
            <div key={ticker} style={{ marginBottom: 12 }}>
              <div className="row between" style={{ fontSize: 12, marginBottom: 4 }}>
                <span className="ticker">{ticker}</span>
                <span className="muted">{percent(weight)}</span>
              </div>
              <div className="alloc-bar">
                <span style={{ width: `${Math.round(weight * 100)}%` }} />
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
