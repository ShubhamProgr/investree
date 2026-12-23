"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  api,
  type Portfolio,
  type PortfolioRiskPreview,
  type RiskHorizon,
  type StockCatalogItem,
  type StockCatalogResponse,
} from "@/lib/api";

import AllocationsPanel from "./AllocationsPanel";
import CombinedRiskPanel from "./CombinedRiskPanel";
import StockCatalogPanel from "./StockCatalogPanel";

export interface Allocation {
  ticker: string;
  amount: number;
}

interface Props {
  userId: string;
  onCreated: (portfolio: Portfolio) => void;
}

export default function CreatePortfolioView({ userId, onCreated }: Props) {
  const [name, setName] = useState("My first portfolio");
  const [startingCash, setStartingCash] = useState(100000);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [horizon, setHorizon] = useState<RiskHorizon>("5d");

  const [catalog, setCatalog] = useState<StockCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [riskPreview, setRiskPreview] = useState<PortfolioRiskPreview | null>(null);
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskError, setRiskError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const requestSeq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(null);
    api
      .stockCatalog({ horizon })
      .then((response) => {
        if (!cancelled) setCatalog(response);
      })
      .catch((err) => {
        if (!cancelled) {
          setCatalogError(err instanceof Error ? err.message : "Could not load stock catalog");
        }
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [horizon]);

  const positiveAllocations = useMemo(
    () => allocations.filter((item) => Number(item.amount) > 0),
    [allocations],
  );

  useEffect(() => {
    const seq = ++requestSeq.current;
    if (positiveAllocations.length === 0) {
      setRiskPreview(null);
      setRiskLoading(false);
      setRiskError(null);
      return;
    }
    setRiskLoading(true);
    setRiskError(null);
    const timer = window.setTimeout(() => {
      api
        .previewRisk({
          allocations: positiveAllocations.map((item) => ({
            ticker: item.ticker,
            amount: Number(item.amount),
          })),
          starting_cash: Math.max(Number(startingCash) || 0, 0),
          horizon,
        })
        .then((response) => {
          if (seq === requestSeq.current) setRiskPreview(response);
        })
        .catch((err) => {
          if (seq === requestSeq.current) {
            setRiskError(
              err instanceof Error ? err.message : "Could not compute portfolio risk",
            );
          }
        })
        .finally(() => {
          if (seq === requestSeq.current) setRiskLoading(false);
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [positiveAllocations, startingCash, horizon]);

  const stockMeta = useMemo(() => {
    const map: Record<string, StockCatalogItem> = {};
    catalog?.stocks.forEach((stock) => {
      map[stock.ticker] = stock;
    });
    return map;
  }, [catalog]);

  const addTicker = useCallback((ticker: string) => {
    const normalised = ticker.trim().toUpperCase();
    if (!normalised) return;
    setSubmitError(null);
    setAllocations((current) =>
      current.some((item) => item.ticker === normalised)
        ? current
        : [...current, { ticker: normalised, amount: 0 }],
    );
  }, []);

  const updateAmount = useCallback((ticker: string, amount: number) => {
    setSubmitError(null);
    setAllocations((current) =>
      current.map((item) => (item.ticker === ticker ? { ...item, amount } : item)),
    );
  }, []);

  const removeTicker = useCallback((ticker: string) => {
    setSubmitError(null);
    setAllocations((current) => current.filter((item) => item.ticker !== ticker));
  }, []);

  async function submit() {
    setSubmitError(null);
    if (allocations.length === 0) {
      setSubmitError("Add at least one stock.");
      return;
    }
    if (startingCash <= 0) {
      setSubmitError("Starting cash must be positive.");
      return;
    }
    const positive = allocations.filter((item) => Number(item.amount) > 0);
    if (positive.length === 0) {
      setSubmitError("Allocate some virtual money to at least one stock.");
      return;
    }
    const total = positive.reduce((sum, item) => sum + Number(item.amount), 0);
    if (total > startingCash) {
      setSubmitError("Allocations exceed the starting cash.");
      return;
    }
    setSubmitting(true);
    try {
      const portfolio = await api.createPortfolio({
        user_id: userId,
        name: name.trim() || "My Portfolio",
        starting_cash: startingCash,
        allocations: positive.map((item) => ({
          ticker: item.ticker,
          amount: Number(item.amount),
        })),
      });
      onCreated(portfolio);
      setAllocations([]);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not create portfolio");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="builder-heading">
        <div>
          <h2>Create Portfolio</h2>
          <p className="sub">
            Research stocks, inspect calculated risk probability, and watch live NumPy-computed
            combined risk update as you allocate virtual INR.
          </p>
        </div>
      </div>

      {submitError ? <div className="error">{submitError}</div> : null}

      <div className="builder-layout">
        <div className="builder-left grid" style={{ gap: 16 }}>
          <AllocationsPanel
            name={name}
            onNameChange={setName}
            startingCash={startingCash}
            onStartingCashChange={setStartingCash}
            allocations={allocations}
            stockMeta={stockMeta}
            onAmountChange={updateAmount}
            onRemove={removeTicker}
            onSubmit={() => void submit()}
            submitting={submitting}
            error={submitError}
          />
          <StockCatalogPanel
            catalog={catalog}
            loading={catalogLoading}
            error={catalogError}
            allocations={allocations}
            onAddTicker={addTicker}
          />
        </div>

        <div className="builder-right">
          <CombinedRiskPanel
            horizon={horizon}
            onHorizonChange={setHorizon}
            preview={riskPreview}
            loading={riskLoading}
            error={riskError}
            hasAllocations={positiveAllocations.length > 0}
          />
        </div>
      </div>
    </div>
  );
}
