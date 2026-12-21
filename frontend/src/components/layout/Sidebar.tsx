"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { LayoutDashboard, Activity, Maximize2, Settings, X } from "lucide-react";

type Tab = "portfolio" | "predictions" | "diversification";

const ICONS: Record<Tab, React.ComponentType<{ size?: number }>> = {
  portfolio: LayoutDashboard,
  predictions: Activity,
  diversification: Maximize2,
};

const NAV_ITEMS: Array<{ id: Tab; label: string }> = [
  { id: "portfolio", label: "Portfolio simulator" },
  { id: "predictions", label: "Model predictions" },
  { id: "diversification", label: "Diversification" },
];

interface SidebarProps {
  tab: Tab;
  setTab: (tab: Tab) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

export default function Sidebar({
  tab,
  setTab,
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen,
}: SidebarProps) {
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("investree_sidebar_collapsed");
    if (saved !== null) setCollapsed(saved === "true");
  }, [setCollapsed]);

  useEffect(() => {
    window.localStorage.setItem("investree_sidebar_collapsed", String(collapsed));
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [mobileOpen, setMobileOpen]);

  const selectTab = (next: Tab) => {
    setTab(next);
    setHovered(null);
    setMobileOpen(false);
  };

  return (
    <>
      {mobileOpen ? (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "open" : ""}`}
        aria-label="Primary navigation"
        aria-hidden={!mobileOpen ? undefined : false}
      >
        <div className="relative flex h-full flex-col">
          <div className="sidebar-mobile-head">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Navigation
            </span>
            <button
              className="btn ghost p-1.5"
              onClick={() => setMobileOpen(false)}
              title="Close navigation"
              aria-label="Close navigation"
            >
              <X size={18} />
            </button>
          </div>

          <nav className="side-nav flex-1" aria-label="Primary">
            {NAV_ITEMS.map((item) => {
              const Icon = ICONS[item.id];
              const isActive = item.id === tab;
              return (
                <button
                  key={item.id}
                  className={`side-link relative group ${collapsed ? "collapsed" : ""} ${isActive ? "active" : ""}`}
                  onClick={() => selectTab(item.id)}
                  onMouseEnter={() => setHovered(item.id)}
                  onMouseLeave={() => setHovered(null)}
                  aria-current={isActive ? "page" : undefined}
                  title={collapsed && hovered === item.id ? item.label : undefined}
                >
                  <span className="side-icon">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  {!collapsed && <span className="side-text">{item.label}</span>}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto pt-6 pb-4 border-t border-[rgba(148,163,184,0.14)]">
            <button
              className="side-link sidebar-collapse relative group"
              onClick={() => setCollapsed(!collapsed)}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              <span className="side-icon">
                <motion.span
                  animate={{ rotate: collapsed ? 180 : 0 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <Settings size={18} aria-hidden="true" />
                </motion.span>
              </span>
              {!collapsed && <span className="side-text">Layout</span>}
            </button>
            {!collapsed && (
              <div className="mt-3 px-3 py-2 rounded-lg border border-[rgba(148,163,184,0.14)] bg-[rgba(20,29,49,0.4)]">
                <div className="flex items-center gap-3 text-[10px] flex-wrap">
                  <span className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span className="text-muted">Paper Trading Mode</span>
                  </span>
                  <span className="text-muted">No Real Orders</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
