"use client";

import type { PredictionsResponse } from "@/lib/api";
import { currency, percent } from "@/lib/format";

interface Props {
  data: PredictionsResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export default function PredictionPanel({ data, loading, error, onRefresh }: Props) {
  return (
    <section className="panel">
      <div className="row between">
        <div>
          <h2>Direction predictions</h2>
          <p className="sub">
            Random Forest classifier over the next {data?.horizon_days ?? 5} trading sessions. These
            are probabilities, not price targets.
          </p>
        </div>
        <button className="btn small" onClick={onRefresh} disabled={loading}>
          {loading ? <span className="spin" /> : "Refresh"}
        </button>
      </div>

      {error ? <div className="error">{error}</div> : null}

      {!data && !loading && !error ? (
        <div className="empty">No predictions available yet. Run the refresh job or train the model.</div>
      ) : null}

      {data ? (
        <>
          <div className="row muted" style={{ fontSize: 12, marginBottom: 10 }}>
            <span>Prediction date: {data.prediction_date}</span>
            <span>•</span>
            <span>Model: {data.model_version ?? "n/a"}</span>
          </div>
          {data.predictions.length === 0 ? (
            <div className="empty">No predictions in this batch.</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table>
                <thead>
                  <tr>
                    <th>Ticker</th>
                    <th>Direction</th>
                    <th>P(up)</th>
                    <th className="right">Last close</th>
                    <th className="right">As of</th>
                  </tr>
                </thead>
                <tbody>
                  {data.predictions.map((prediction) => (
                    <tr key={prediction.ticker}>
                      <td className="ticker">{prediction.ticker}</td>
                      <td>
                        <span className={`chip ${prediction.predicted_direction}`}>
                          {prediction.predicted_direction.toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <div className="prob">
                          <div className="prob-track">
                            <span style={{ width: `${Math.round(prediction.probability_up * 100)}%` }} />
                          </div>
                          <span className="muted">{percent(prediction.probability_up)}</span>
                        </div>
                      </td>
                      <td className="right">{currency(prediction.latest_close)}</td>
                      <td className="right muted">{prediction.as_of_date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.failures.length > 0 ? (
            <p className="sub" style={{ marginTop: 12 }}>
              {data.failures.length} ticker(s) could not be scored:{" "}
              {data.failures.map((failure) => failure.ticker).join(", ")}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
