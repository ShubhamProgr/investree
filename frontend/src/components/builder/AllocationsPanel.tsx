"use client";

import type { StockCatalogItem } from "@/lib/api";
import { currency, displaySymbol, percent } from "@/lib/format";

import type { Allocation } from "./CreatePortfolioView";

interface Props {
  name: string;
  onNameChange: (value: string) => void;
  startingCash: number;
  onStartingCashChange: (value: number) => void;
  allocations: Allocation[];
  stockMeta: Record<string, StockCatalogItem>;
  onAmountChange: (ticker: string, amount: number) => void;
  onRemove: (ticker: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  error: string | null;
}

function tierClass(tier: string | null | undefined): string {
  const normalised = (tier || "").toLowerCase();
  return normalised === "low" || normalised === "high" ? normalised : "moderate";
}

export default function AllocationsPanel({
  name,
  onNameChange,
  startingCash,
  onStartingCashChange,
  allocations,
  stockMeta,
  onAmountChange,
  onRemove,
  onSubmit,
  submitting,
  error,
}: Props) {
  const total = allocations.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const remaining = startingCash - total;
  const canSubmit =
    !submitting && startingCash > 0 && total > 0 && total <= startingCash;

  return (
    <section className="panel">
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div>
          <h2>Allocations &amp; portfolio details</h2>
          <p className="sub">
            Enter virtual INR amounts only. Fractional shares are allowed and no real orders are
            placed.
          </p>
        </div>
      </div>

      {error ? <div className="error">{error}</div> : null}

      <div className="grid two" style={{ gap: 12 }}>
        <div className="field">
          <label htmlFor="builder-portfolio-name">Portfolio name</label>
          <input
            id="builder-portfolio-name"
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="builder-starting-cash">Starting virtual cash (INR)</label>
          <input
            id="builder-starting-cash"
            type="number"
            min={0}
            step={1000}
            value={startingCash}
            onChange={(event) => onStartingCashChange(Number(event.target.value))}
          />
        </div>
      </div>

      <div className="row between" style={{ marginBottom: 8 }}>
        <span className="muted" style={{ fontSize: 12 }}>
          Selected stocks
        </span>
        <span className="muted" style={{ fontSize: 12 }}>
          {currency(total)} of {currency(startingCash)}
        </span>
      </div>

      {allocations.length === 0 ? (
        <div className="empty">
          Search or browse the catalog below and add stocks to build your portfolio.
        </div>
      ) : (
        <div className="allocation-list">
          {allocations.map((item) => {
            const meta = stockMeta[item.ticker];
            const riskProbability = meta?.risk?.risk_probability ?? null;
            const tier = meta?.risk?.risk_tier ?? null;
            return (
              <div className="allocation-row allocation-row-builder" key={item.ticker}>
                <div className="allocation-identity">
                  <div className="row" style={{ gap: 6, alignItems: "center" }}>
                    <span className="ticker">{displaySymbol(item.ticker)}</span>
                    {riskProbability !== null ? (
                      <span
                        className="chip"
                        title="Calculated horizon risk probability"
                      >
                        Risk {percent(riskProbability)}
                      </span>
                    ) : null}
                    {tier ? (
                      <span className={`tier-badge ${tierClass(tier)}`}>{tier}</span>
                    ) : null}
                  </div>
                  <div className="muted" style={{ fontSize: 11 }}>
                    {meta?.name || item.ticker}
                    {meta?.industry ? ` · ${meta.industry}` : ""}
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={item.amount}
                  onChange={(event) => onAmountChange(item.ticker, Number(event.target.value))}
                  aria-label={`${item.ticker} allocation in INR`}
                />
                <button
                  type="button"
                  className="btn danger small"
                  onClick={() => onRemove(item.ticker)}
                >
                  Remove
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="row between" style={{ marginTop: 14 }}>
        <span className={remaining < 0 ? "neg" : "muted"} style={{ fontSize: 12 }}>
          {remaining < 0 ? "Over budget by " : "Unused cash: "}
          {currency(Math.abs(remaining))}
        </span>
        <button
          type="button"
          className="btn primary"
          onClick={onSubmit}
          disabled={!canSubmit}
        >
          {submitting ? "Creating…" : "Create portfolio"}
        </button>
      </div>
    </section>
  );
}
