"use client";

import { useEffect, useState } from "react";

import { api, type Stock } from "@/lib/api";

interface Props {
  onAdd: (ticker: string) => void;
}

export default function StockSearch({ onAdd }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Stock[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handle = setTimeout(() => {
      if (!query.trim()) {
        setResults([]);
        return;
      }
      setLoading(true);
      api
        .stocks(query.trim())
        .then((response) => setResults(response.stocks))
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(handle);
  }, [query]);

  const direct = query.trim().toUpperCase();
  const canAddDirect =
    /^[A-Z0-9.\-]{1,20}$/.test(direct) && !results.some((stock) => stock.ticker === direct);

  return (
    <div>
      <label htmlFor="stock-search">Search supported stocks</label>
      <input
        id="stock-search"
        value={query}
        placeholder="e.g. RELIANCE.NS, TCS.NS, AAPL"
        onChange={(event) => {
          setError(null);
          setQuery(event.target.value);
        }}
      />
      {error ? <div className="error" style={{ marginTop: 10 }}>{error}</div> : null}

      {results.length > 0 || canAddDirect ? (
        <div className="search-results">
          {results.map((stock) => (
            <div className="search-item" key={stock.ticker}>
              <span className="ticker">{stock.ticker}</span>
              <button className="btn small" onClick={() => onAdd(stock.ticker)}>
                Add
              </button>
            </div>
          ))}
          {canAddDirect ? (
            <div className="search-item">
              <span>
                <span className="ticker">{direct}</span>{" "}
                <span className="muted">custom ticker</span>
              </span>
              <button
                className="btn small"
                onClick={() => {
                  onAdd(direct);
                  setQuery("");
                }}
              >
                Add
              </button>
            </div>
          ) : null}
        </div>
      ) : loading ? (
        <p className="sub" style={{ marginTop: 10 }}>
          Searching…
        </p>
      ) : null}
    </div>
  );
}
