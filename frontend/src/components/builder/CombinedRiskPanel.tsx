"use client";

import type { PortfolioRiskPreview, RiskHorizon } from "@/lib/api";
import { currency, formatRatio, percent, signedPercent } from "@/lib/format";
import AnimatedNumber from "@/components/ui/AnimatedNumber";

const HORIZONS: { key: RiskHorizon; label: string }[] = [
  { key: "5d", label: "5D" },
  { key: "1m", label: "1M" },
  { key: "1y", label: "1Y" },
];

interface Props {
  horizon: RiskHorizon;
  onHorizonChange: (horizon: RiskHorizon) => void;
  preview: PortfolioRiskPreview | null;
  loading: boolean;
  error: string | null;
  hasAllocations: boolean;
}

function tierClass(tier: string | null | undefined): string {
  const normalised = (tier || "").toLowerCase();
  return normalised === "low" || normalised === "high" ? normalised : "moderate";
}

function clampPercent(value: number): number {
  return Math.min(Math.max(value * 100, 0), 100);
}

export default function CombinedRiskPanel({
  horizon,
  onHorizonChange,
  preview,
  loading,
  error,
  hasAllocations,
}: Props) {
  const tier = preview ? tierClass(preview.risk_tier) : "moderate";

  return (
    <aside className="panel builder-risk-sticky">
      <div className="row between" style={{ alignItems: "flex-start", gap: 10 }}>
        <div>
          <h2>Combined Risk Summary</h2>
          <p className="sub" style={{ margin: "2px 0 0" }}>
            Live NumPy metrics for your current allocations
          </p>
        </div>
        <div className="horizon-toggle" role="group" aria-label="Risk horizon">
          {HORIZONS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={horizon === item.key ? "active" : ""}
              onClick={() => onHorizonChange(item.key)}
              aria-pressed={horizon === item.key}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="muted builder-updating" aria-live="polite">
          <span className="spin" /> Updating risk…
        </div>
      ) : null}

      {error ? <div className="error">{error}</div> : null}

      {!hasAllocations ? (
        <div className="empty">
          Add stocks and enter INR amounts to compute live portfolio risk.
        </div>
      ) : !preview ? (
        loading ? (
          <div className="empty">
            <span className="spin" /> Computing risk…
          </div>
        ) : null
      ) : (
        <div className="combined-risk-body">
          <section className="risk-hero">
            <div className="row between">
              <span className={`tier-badge ${tier}`}>{preview.risk_tier} risk</span>
              <span className="chip">{preview.horizon.toUpperCase()} horizon</span>
            </div>
            <div className="builder-label">Combined loss probability</div>
            <div className="builder-hero-value">
              <AnimatedNumber value={preview.loss_probability.combined} format="percent" />
            </div>
            <div className={`risk-meter ${tier}`}>
              <span style={{ width: `${clampPercent(preview.loss_probability.combined)}%` }} />
            </div>
            <div className="muted builder-breakdown">
              MC {percent(preview.loss_probability.monte_carlo)} · Parametric{" "}
              {percent(preview.loss_probability.parametric)} · ML{" "}
              {preview.loss_probability.ml_weighted_down === null
                ? "—"
                : percent(preview.loss_probability.ml_weighted_down)}{" "}
              ·{" "}
              {preview.loss_probability.method === "hybrid"
                ? "Hybrid model"
                : "Historical only"}
            </div>
          </section>

          <section className="builder-section">
            <h3>Volatility &amp; diversification</h3>
            <div className="builder-metric-grid">
              <div className="builder-metric">
                <span className="label">Portfolio annualised vol</span>
                <strong>{percent(preview.volatility.annualised)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Horizon vol</span>
                <strong>{percent(preview.volatility.horizon)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Weighted avg individual vol</span>
                <strong>{percent(preview.volatility.weighted_avg_individual_annualised)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Diversification benefit</span>
                <strong>{percent(preview.diversification.benefit_pct)}</strong>
                <span className="muted">
                  ratio {formatRatio(preview.diversification.ratio)}
                </span>
              </div>
            </div>

            {preview.low_sample_warning ||
            preview.diversification.high_correlation_pairs.length > 0 ||
            preview.missing_tickers.length > 0 ? (
              <div className="warning-banner">
                {preview.low_sample_warning ? (
                  <div>Limited overlapping price history; risk estimates may be unreliable.</div>
                ) : null}
                {preview.diversification.high_correlation_pairs.length > 0 ? (
                  <div>
                    High correlation:{" "}
                    {preview.diversification.high_correlation_pairs
                      .map(
                        (pair) =>
                          `${pair.a} & ${pair.b} (${formatRatio(pair.correlation)})`,
                      )
                      .join(", ")}
                  </div>
                ) : null}
                {preview.missing_tickers.length > 0 ? (
                  <div>Missing price history: {preview.missing_tickers.join(", ")}</div>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="builder-section">
            <h3>Downside exposure (95%)</h3>
            <div className="builder-metric-grid">
              <div className="builder-metric">
                <span className="label">VaR 95% ({preview.horizon.toUpperCase()})</span>
                <strong>{percent(preview.var_95.horizon_pct)}</strong>
                <span className="muted">{currency(preview.var_95.horizon_amount)}</span>
              </div>
              <div className="builder-metric">
                <span className="label">CVaR 95% ({preview.horizon.toUpperCase()})</span>
                <strong>{percent(preview.cvar_95.horizon_pct)}</strong>
                <span className="muted">{currency(preview.cvar_95.horizon_amount)}</span>
              </div>
              <div className="builder-metric">
                <span className="label">Parametric VaR 95%</span>
                <strong>{percent(preview.var_95.parametric_pct)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Parametric CVaR 95%</span>
                <strong>{percent(preview.cvar_95.parametric_pct)}</strong>
              </div>
            </div>
          </section>

          <section className="builder-section">
            <h3>Return profile</h3>
            <div className="builder-metric-grid">
              <div className="builder-metric">
                <span className="label">Expected horizon return</span>
                <strong>{signedPercent(preview.returns.expected_horizon)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Annualised return</span>
                <strong>{signedPercent(preview.returns.expected_annualised)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Sharpe ratio</span>
                <strong>{formatRatio(preview.returns.sharpe_ratio)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Cash weight</span>
                <strong>{percent(preview.cash_weight)}</strong>
                <span className="muted">Unused {currency(preview.unused_cash)}</span>
              </div>
            </div>
          </section>

          <section className="builder-section">
            <div className="row between">
              <h3>Concentration</h3>
              <span className={`chip ${preview.concentration.warning ? "down" : ""}`}>
                {preview.concentration.warning ? "Concentrated" : "Balanced"}
              </span>
            </div>
            <div className="builder-metric-grid">
              <div className="builder-metric">
                <span className="label">HHI</span>
                <strong>{formatRatio(preview.concentration.hhi)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Effective holdings</span>
                <strong>{formatRatio(preview.concentration.effective_holdings)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Top weight</span>
                <strong>{percent(preview.concentration.top_weight)}</strong>
              </div>
              <div className="builder-metric">
                <span className="label">Observations</span>
                <strong>{preview.observations}</strong>
              </div>
            </div>
            <div className="muted builder-breakdown">
              Invested {currency(preview.total_allocated)} of {currency(preview.starting_cash)}
            </div>
          </section>

          <p className="muted builder-disclaimer">
            Historical and simulated probabilities only — not financial advice or guaranteed
            returns. Monte Carlo uses {preview.loss_probability.simulations.toLocaleString("en-IN")}{" "}
            seeded simulations.
          </p>
        </div>
      )}
    </aside>
  );
}
