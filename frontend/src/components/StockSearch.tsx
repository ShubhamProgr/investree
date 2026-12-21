"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Search, X, Plus, ChevronUp, ChevronDown } from "lucide-react";

import { api, type Stock } from "@/lib/api";

interface Props {
  onAdd: (ticker: string) => void;
}

export default function StockSearch({ onAdd }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Stock[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const searchTimeout = useRef<number | null>(null);

  const handleSearch = useCallback((value: string) => {
    if (searchTimeout.current !== null) clearTimeout(searchTimeout.current);
    if (!value.trim()) {
      setResults([]);
      setHighlighted(-1);
      return;
    }
    setLoading(true);
    searchTimeout.current = window.setTimeout(() => {
      api
        .stocks(value.trim())
        .then((response) => {
          setResults(response.stocks);
          setHighlighted(0);
        })
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false));
    }, 250);
  }, []);

  const handleInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      setError(null);
      setQuery(event.target.value);
      handleSearch(event.target.value);
    },
    [handleSearch],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlighted((prev) => Math.min(prev + 1, results.length));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlighted((prev) => Math.max(prev - 1, -1));
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (highlighted >= 0 && highlighted < results.length) {
          const ticker = results[highlighted].ticker;
          onAdd(ticker);
          setQuery("");
          setResults([]);
          setHighlighted(-1);
        } else {
          const direct = query.trim().toUpperCase();
          if (/^[A-Z0-9.\-]{1,20}$/.test(direct)) {
            onAdd(direct);
            setQuery("");
            setResults([]);
            setHighlighted(-1);
          }
        }
      } else if (event.key === "Escape") {
        setResults([]);
        setHighlighted(-1);
      }
    },
    [query, results, highlighted, onAdd],
  );

  const direct = query.trim().toUpperCase();
  const canAddDirect =
    /^[A-Z0-9.\-]{1,20}$/.test(direct) && !results.some((stock) => stock.ticker === direct);

  useEffect(() => {
    if (inputRef.current && highlighted >= 0) {
      inputRef.current.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [highlighted]);

  return (
    <div>
      <div className="field">
        <label htmlFor="stock-search">Search supported stocks</label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
          <input
            ref={inputRef}
            id="stock-search"
            value={query}
            placeholder="e.g. RELIANCE.NS, TCS.NS, AAPL"
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            className="pl-9 pr-3 w-full py-2 px-3 border border-glass-border rounded-lg bg-glass-bg text-text outline-none focus:border-cyan transition-colors backdrop-blur-sm"
          />
        </div>
      </div>
      {error ? <div className="error" style={{ marginTop: 10 }}>{error}</div> : null}

      {(results.length > 0 || canAddDirect) && !loading ? (
        <div className="search-results">
          {results.map((stock, index) => (
            <div
              key={stock.ticker}
              className={`search-item cursor-pointer ${
                highlighted === index ? "bg-[rgba(6,182,212,0.2)] border-b-[rgba(6,182,212,0.4)]" : ""
              }`}
              onMouseEnter={() => setHighlighted(index)}
              onClick={() => {
                onAdd(stock.ticker);
                setQuery("");
                setResults([]);
                setHighlighted(-1);
              }}
            >
              <span className="ticker">{stock.ticker}</span>
              <Plus size={14} strokeWidth={2} className="text-muted" />
            </div>
          ))}
          {canAddDirect ? (
            <div
              className={`search-item cursor-pointer ${
                highlighted === results.length ? "bg-[rgba(6,182,212,0.2)]" : ""
              }`}
              onMouseEnter={() => setHighlighted(results.length)}
              onClick={() => {
                onAdd(direct);
                setQuery("");
                setResults([]);
                setHighlighted(-1);
              }}
            >
              <span>
                <span className="ticker">{direct}</span>{" "}
                <span className="muted">custom ticker</span>
              </span>
              <Plus size={14} strokeWidth={2} className="text-muted" />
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
