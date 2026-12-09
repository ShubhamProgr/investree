"use client";

import type { CorrelationResponse } from "@/lib/api";
import { percent } from "@/lib/format";

interface Props {
  data: CorrelationResponse;
}

function cellStyle(value: number): React.CSSProperties {
  const magnitude = Math.min(1, Math.abs(value));
  const alpha = 0.12 + magnitude * 0.6;
  const background =
    value >= 0 ? `rgba(34, 197, 94, ${alpha})` : `rgba(244, 63, 94, ${alpha})`;
  const color = magnitude > 0.55 ? "#0b0f19" : "#f1f5f9";
  return { background, color };
}

export default function CorrelationHeatmap({ data }: Props) {
  const { tickers, matrix } = data.correlation;
  if (!tickers.length) {
    return <div className="empty">No correlation data available.</div>;
  }

  return (
    <div>
      <div style={{ overflowX: "auto" }}>
        <table className="heatmap">
          <thead>
            <tr>
              <th />
              {tickers.map((ticker) => (
                <th key={ticker}>{ticker}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((row, rowIndex) => (
              <tr key={tickers[rowIndex]}>
                <th>{tickers[rowIndex]}</th>
                {row.map((value, colIndex) => (
                  <td key={`${rowIndex}-${colIndex}`} className="cell" style={cellStyle(value)}>
                    {value.toFixed(2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid two" style={{ marginTop: 16 }}>
        <div>
          <h2>Annualised volatility</h2>
          <table>
            <thead>
              <tr>
                <th>Ticker</th>
                <th className="right">Volatility</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(data.annualised_volatility).map(([ticker, value]) => (
                <tr key={ticker}>
                  <td className="ticker">{ticker}</td>
                  <td className="right">{percent(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h2>Diversification</h2>
          {data.concentration ? (
            <table>
              <tbody>
                <tr>
                  <td className="muted">Effective holdings</td>
                  <td className="right">{data.concentration.effective_holdings.toFixed(2)}</td>
                </tr>
                <tr>
                  <td className="muted">Largest weight</td>
                  <td className="right">{percent(data.concentration.top_weight)}</td>
                </tr>
                <tr>
                  <td className="muted">Concentration (HHI)</td>
                  <td className="right">{data.concentration.hhi.toFixed(4)}</td>
                </tr>
                <tr>
                  <td className="muted">Avg. pairwise correlation</td>
                  <td className="right">
                    {data.average_pairwise_correlation === null ||
                    data.average_pairwise_correlation === undefined
                      ? "—"
                      : data.average_pairwise_correlation.toFixed(3)}
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <div className="empty">No concentration data.</div>
          )}
          <p className="sub" style={{ marginTop: 12 }}>
            Lower correlation and lower concentration generally indicate more diversified exposure.
            This is descriptive analysis, not investment advice.
          </p>
        </div>
      </div>
    </div>
  );
}
