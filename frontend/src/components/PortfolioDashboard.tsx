"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Trash2, Plus, RefreshCw } from "lucide-react";

import { api, type Portfolio } from "@/lib/api";
import { currency, percent, signedCurrency } from "@/lib/format";

import AnimatedNumber from "@/components/ui/AnimatedNumber";
import ModalDrawer from "@/components/ui/ModalDrawer";
import GlassCard from "@/components/ui/GlassCard";
import PerformanceChart from "@/components/charts/PerformanceChart";
import AllocationDonutChart from "@/components/charts/AllocationDonutChart";
import StockSearch from "@/components/StockSearch";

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
  const [deleteOpen, setDeleteOpen] = useState(false);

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

  function requestDelete() {
    setDeleteOpen(true);
  }

  async function confirmDelete() {
    setDeleteOpen(false);
    setBusy(true);
    try {
      await api.deletePortfolio(portfolio.id);
      onDeleted(portfolio.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete portfolio");
      setBusy(false);
    }
  }

  const cashWeight = portfolio.total_value > 0 ? portfolio.cash / portfolio.total_value : 0;

  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="row between items-start">
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>{portfolio.name}</h2>
          <p className="sub" style={{ margin: "4px 0 0" }}>
            Started with {currency(portfolio.starting_cash)}
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn danger small" onClick={requestDelete} disabled={busy}>
            <Trash2 size={16} strokeWidth={2} />
          </button>
          <button className="btn ghost small" onClick={() => void window.location.reload()} disabled={busy}>
            <RefreshCw size={16} strokeWidth={2} />
          </button>
        </div>
      </div>

      {error ? <div className="error">{error}</div> : null}

      <div className="grid three">
        <GlassCard className="p-4">
          <div className="label">Total value</div>
          <div className="value">
            <AnimatedNumber value={portfolio.total_value} format="currency" />
          </div>
          <div className={`delta ${positive ? "pos" : "neg"}`}>
            {signedCurrency(portfolio.profit_loss)} ({percent(portfolio.profit_loss_pct)})
          </div>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="label">Holdings value</div>
          <div className="value">
            <AnimatedNumber value={portfolio.holdings_value} format="currency" />
          </div>
          <div className="delta muted">Cost basis {currency(portfolio.total_cost)}</div>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="label">Unused cash</div>
          <div className="value">
            <AnimatedNumber value={portfolio.cash} format="currency" />
          </div>
          <div className="delta muted">{portfolio.holdings.length} holding(s)</div>
        </GlassCard>
      </div>

      <div className="grid two">
        <section className="panel flex flex-col h-full">
          <div className="row between mb-4">
            <div>
              <h2 style={{ margin: 0, fontSize: 15 }}>Portfolio value over time</h2>
              <p className="sub" style={{ margin: "2px 0 0" }}>
                Simulated valuation using stored adjusted closes.
              </p>
            </div>
          </div>
          <PerformanceChart data={portfolio.history} />
        </section>
        <section className="panel flex flex-col h-full">
          <div className="row between mb-4">
            <div>
              <h2 style={{ margin: 0, fontSize: 15 }}>Allocation by stock</h2>
              <p className="sub" style={{ margin: "2px 0 0" }}>
                Based on current simulated value.
              </p>
            </div>
          </div>
          {Object.keys(portfolio.weights).length === 0 || portfolio.total_value === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8">
              <div className="empty">No allocations yet.</div>
            </div>
          ) : (
            <AllocationDonutChart
              weights={portfolio.weights}
              cash={portfolio.cash}
              holdingsValue={portfolio.holdings_value}
              totalValue={portfolio.total_value}
            />
          )}
        </section>
      </div>

      <section className="panel flex flex-col h-full">
        <div className="row between mb-4">
          <div>
            <h2 style={{ margin: 0, fontSize: 15 }}>Holdings</h2>
            <p className="sub" style={{ margin: "2px 0 0" }}>
              Entry and latest prices use the adjusted close.
            </p>
          </div>
        </div>

        <AnimatePresence>
          {portfolio.holdings.length === 0 ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="empty"
            >
              No holdings yet. Add a stock below.
            </motion.div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="overflow-x-auto"
            >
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
                  {portfolio.holdings.map((holding, index) => {
                    const gain = (holding.profit_loss ?? 0) >= 0;
                    return (
                        <motion.tr
                          key={holding.id ?? holding.ticker}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.03 }}
                          exit={{ opacity: 0, y: 10 }}
                      >
                        <td className="ticker">{holding.ticker}</td>
                        <td className="right tabular-nums font-mono">{currency(holding.allocation)}</td>
                        <td className="right tabular-nums font-mono">{currency(holding.entry_price)}</td>
                        <td className="right tabular-nums font-mono">
                          {holding.quantity.toFixed(4)}
                        </td>
                        <td className="right tabular-nums font-mono">
                          {currency(holding.latest_price ?? 0)}
                        </td>
                        <td className="right tabular-nums font-mono">
                          {currency(holding.current_value ?? 0)}
                        </td>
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
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </motion.div>
          )}
        </AnimatePresence>

        <div style={{ marginTop: 18, borderTop: "1px solid var(--glass-border)", paddingTop: 16 }}>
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
                  Select a stock to add another holding. Available cash:{" "}
                  <span className="tabular-nums font-mono">{currency(portfolio.cash)}</span>.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <ModalDrawer
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete portfolio"
      >
        <p className="mb-4">
          Are you sure you want to delete <strong>"{portfolio.name}"</strong>? This action cannot be
          undone.
        </p>
        <div className="row between">
          <button className="btn ghost" onClick={() => setDeleteOpen(false)}>
            Cancel
          </button>
          <button className="btn danger" onClick={confirmDelete} disabled={busy}>
            {busy ? "Deleting…" : "Delete portfolio"}
          </button>
        </div>
      </ModalDrawer>
    </div>
  );
}
