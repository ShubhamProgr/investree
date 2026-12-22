"use client";

import { useEffect, useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";

import { api, type Quote } from "@/lib/api";
import { displaySymbol, signedPercent } from "@/lib/format";

const FILTERS = [
  "All", "IT", "Banking & Finance", "Energy & Power", "Pharma & Healthcare",
  "Auto", "FMCG & Consumer", "Metals & Mining", "Infrastructure & Industrials",
  "Telecom & Chemicals",
];

interface Props {
  onSelectStock?: (ticker: string) => void;
}

export default function MarketTickerScreen({ onSelectStock }: Props) {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [industry, setIndustry] = useState("All");
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    api.quotes().then((result) => setQuotes(result.quotes)).catch(() => setQuotes([]));
  }, []);

  const filtered = useMemo(
    () => industry === "All" ? quotes : quotes.filter((quote) => quote.industry === industry),
    [quotes, industry],
  );

  return (
    <section className="market-ticker" aria-label="NSE market ticker">
      <div className="ticker-controls">
        <div className="ticker-filters" aria-label="Filter stocks by industry">
          {FILTERS.map((name) => (
            <button
              key={name}
              className={`ticker-filter ${industry === name ? "active" : ""}`}
              onClick={() => setIndustry(name)}
              aria-pressed={industry === name}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          className="ticker-pause"
          onClick={() => setPaused((value) => !value)}
          aria-label={paused ? "Play market ticker" : "Pause market ticker"}
        >
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
      </div>
      <div
        className={`ticker-viewport ${paused ? "paused" : ""}`}
        onMouseEnter={(event) => event.currentTarget.classList.add("paused")}
        onMouseLeave={(event) => event.currentTarget.classList.remove("paused")}
      >
        <div className="ticker-track">
          {[...filtered, ...filtered].map((quote, index) => {
            const positive = quote.day_change_pct > 0;
            const negative = quote.day_change_pct < 0;
            return (
              <button
                key={`${quote.ticker}-${index}`}
                className="ticker-card"
                onClick={() => onSelectStock?.(quote.ticker)}
              >
                <div className="ticker-card-head">
                  <strong>{displaySymbol(quote.symbol || quote.ticker)}</strong>
                  <span className="ticker-industry">{quote.industry}</span>
                </div>
                <div className="ticker-card-name">{quote.name}</div>
                <div className="ticker-card-values">
                  <span>₹{quote.last_close.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
                  <b className={positive ? "pos" : negative ? "neg" : "muted"}>
                    {signedPercent(quote.day_change_pct)}
                  </b>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
