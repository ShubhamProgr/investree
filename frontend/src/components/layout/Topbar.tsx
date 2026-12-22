"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LayoutDashboard, Activity, Maximize2, Plus, Moon, Sun, ExternalLink } from "lucide-react";

import { api } from "@/lib/api";
import { useTheme } from "@/components/ThemeProvider";

type Tab = "portfolio" | "predictions" | "diversification";

const NAV_ITEMS: Array<{ id: Tab; label: string; icon: typeof LayoutDashboard }> = [
  { id: "portfolio", label: "Portfolio", icon: LayoutDashboard },
  { id: "predictions", label: "Predictions", icon: Activity },
  { id: "diversification", label: "Diversification", icon: Maximize2 },
];

interface TopbarProps {
  tab: Tab;
  setTab: (tab: Tab) => void;
  onNewPortfolio?: () => void;
  hasPortfolios?: boolean;
}

export default function Topbar({ tab, setTab, onNewPortfolio, hasPortfolios }: TopbarProps) {
  const { theme, toggleTheme } = useTheme();
  const [healthError, setHealthError] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const updateHeight = () => {
      document.documentElement.style.setProperty(
        "--topbar-height",
        `${header.offsetHeight}px`,
      );
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  const checkHealth = useCallback(() => {
    api.health()
      .then(() => {
        setHealthError(false);
        setConnecting(false);
      })
      .catch(() => {
        setHealthError(true);
        setConnecting(false);
      });
  }, []);

  useEffect(() => {
    checkHealth();
    const interval = setInterval(checkHealth, 15000);
    return () => clearInterval(interval);
  }, [checkHealth]);

  return (
    <header className="topbar" ref={headerRef}>
      <div className="topbar-row">
        <nav className="top-nav" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === tab;
            return (
              <button
                key={item.id}
                className={`top-link ${isActive ? "active" : ""}`}
                onClick={() => setTab(item.id)}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <a
            className="top-link"
            href="https://www.stockanalytics.me/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={16} aria-hidden="true" />
            <span>Stock Analytics</span>
          </a>
        </nav>

        <div className="flex items-center justify-end gap-2">
          {hasPortfolios ? (
            <button className="btn ghost small flex items-center gap-2" onClick={onNewPortfolio}>
              <Plus size={15} /> New portfolio
            </button>
          ) : null}
          <button
            className="btn ghost small"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          >
            {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <div className="status-pill">
            <span className={`dot ${healthError ? "bad" : ""}`} />
            {healthError ? "Offline" : connecting ? "Connecting…" : "Market data ready"}
          </div>
        </div>
      </div>
    </header>
  );
}
