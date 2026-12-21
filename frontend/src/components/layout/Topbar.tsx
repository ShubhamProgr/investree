"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Menu, Sparkles, Plus, Activity, Search } from "lucide-react";

import { api } from "@/lib/api";
import PortfolioBuilder from "@/components/PortfolioBuilder";

interface TopbarProps {
  openMobileDrawer: () => void;
  onOpenStockExplorer: () => void;
  portfolios: { id: string; name: string }[];
  activeId: string | null;
  onSelectPortfolio: (id: string) => void;
  onNewPortfolio: () => void;
  userId: string | null;
}

export default function Topbar({
  openMobileDrawer,
  onOpenStockExplorer,
  portfolios,
  activeId,
  onSelectPortfolio,
  onNewPortfolio,
  userId,
}: TopbarProps) {
  const [health, setHealth] = useState<{ storage: string; database: string } | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [healthBeacon, setHealthBeacon] = useState<boolean>(true);

  const checkHealth = useCallback(() => {
    api
      .health()
      .then((h) => {
        setHealth({ storage: h.storage, database: h.database });
        setHealthError(false);
      })
      .catch(() => {
        setHealth(null);
        setHealthError(true);
      });
  }, []);

  useEffect(() => {
    checkHealth();
    const interval = setInterval(checkHealth, 15000);
    const beacon = setInterval(() => setHealthBeacon((prev) => !prev), 1800);
    return () => {
      clearInterval(interval);
      clearInterval(beacon);
    };
  }, [checkHealth]);

  const handlePortfolioSelect = (event: React.ChangeEvent<HTMLSelectElement>) => {
    onSelectPortfolio(event.target.value);
  };

  return (
    <header className="topbar">
      <div className="brand flex items-center gap-10">
        <button className="flex md:hidden items-center gap-1.5 px-3 py-1.5 rounded-lg border border-glass-border hover:border-glass-border-hover transition-colors" onClick={openMobileDrawer}>
          <Menu size={18} strokeWidth={2} />
          <span className="text-sm font-medium text-muted">Navigation</span>
        </button>
        <div className="flex items-center gap-3">
          <div className="brand-mark w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-sapphire-600 grid place-items-center font-bold text-[18px] text-white shadow-[0_8px_20px_rgba(6,182,212,0.4)] group relative overflow-hidden">
            IT
            <div className="absolute inset-0 bg-white/20 -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
          </div>
          <div className="brand-text">
            <h1 className="text-sm font-semibold leading-none tracking-tight text-text">Investree</h1>
            <p className="text-[11px] text-muted">Simulate today. Invest smarter tomorrow.</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-8">
        <div className="hidden md:flex items-center gap-6">
          <div className="relative">
            <select
              value={activeId || ""}
              onChange={handlePortfolioSelect}
              className="bg-glass-bg border border-glass-border rounded-lg px-3 py-1.5 text-xs text-text outline-none focus:border-cyan transition-colors"
              disabled={!userId || portfolios.length === 0}
            >
              <option value="">Switch portfolio</option>
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <button
            className="btn primary text-xs px-3 py-1.5 flex items-center gap-2"
            onClick={onNewPortfolio}
            disabled={!userId}
          >
            <Plus size={16} strokeWidth={2} />
            New Portfolio
          </button>
          <button
            className="btn ghost text-xs px-3 py-1.5 flex items-center gap-2 border border-glass-border hover:border-glass-border-hover transition-colors"
            onClick={onOpenStockExplorer}
          >
            <Search size={16} strokeWidth={2} />
            Stocks
          </button>
        </div>

        <div className="status-pill relative group">
          <motion.span
            animate={{ opacity: [1, 0.5, 1] }}
            transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
            style={{ display: healthBeacon ? "block" : "none" }}
            className="dot absolute -left-1.5 -top-1.5"
          />
          <span className={`dot ${healthError ? "bad" : ""}`} />
          {healthError
            ? "API offline"
            : health
              ? `${health.storage} storage · ${health.database} db`
              : "Connecting…"}
        </div>
      </div>
    </header>
  );
}
