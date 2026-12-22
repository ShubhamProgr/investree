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
import HoldingsTable from "@/components/HoldingsTable";

interface Props {
  portfolio: Portfolio;
  onChanged: (portfolio: Portfolio) => void;
  onDeleted: (id: string) => void;
  onRefresh?: () => void;
}

export default function PortfolioDashboard({ portfolio, onChanged, onDeleted, onRefresh }: Props) {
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

  async function addHoldingFor(ticker: string, amount: number) {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.addHolding(portfolio.id, { ticker, amount });
      onChanged(updated);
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
          <button className="btn ghost small" onClick={() => onRefresh?.()} disabled={busy}>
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

      <HoldingsTable
        portfolio={portfolio}
        busy={busy}
        onAdd={async (ticker, amount) => {
          await addHoldingFor(ticker, amount);
        }}
        onRemove={removeHolding}
      />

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
