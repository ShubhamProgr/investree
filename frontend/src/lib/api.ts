export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:5000";

// When set, read-only prediction/model endpoints are served by API Gateway +
// Lambda instead of the Flask backend. Portfolios always stay in Flask/Supabase.
export const AWS_API_BASE = process.env.NEXT_PUBLIC_AWS_API_URL?.replace(/\/$/, "") || "";

// Optional shared key for user-specific Flask endpoints.
const API_KEY = process.env.NEXT_PUBLIC_API_KEY || "";

export interface Stock {
  ticker: string;
  symbol?: string;
  name?: string;
  industry?: string;
}

export interface Quote {
  ticker: string;
  symbol: string;
  name: string;
  industry: string;
  last_close: number;
  prev_close: number;
  day_change: number;
  day_change_pct: number;
  as_of_date: string;
}

export interface QuotesResponse {
  as_of_date: string;
  industries: string[];
  quotes: Quote[];
}

export interface HistoryRecord {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  adj_close: number;
  volume: number;
}

export interface Prediction {
  ticker: string;
  prediction_date: string;
  as_of_date: string;
  horizon_days: number;
  predicted_class: number;
  predicted_direction: "up" | "down";
  probability_up: number;
  probability_down: number;
  latest_close: number;
  model_version: string | null;
  data_timestamp: string;
}

export interface PredictionsResponse {
  prediction_date: string;
  generated_at: string;
  model_version: string | null;
  horizon_days: number;
  target_definition: string | null;
  predictions: Prediction[];
  failures: { ticker: string; error: string }[];
}

export interface Holding {
  id: string;
  ticker: string;
  allocation: number;
  entry_price: number;
  quantity: number;
  latest_price: number | null;
  current_value: number | null;
  profit_loss: number | null;
  profit_loss_pct: number | null;
  prev_close?: number | null;
  day_change?: number | null;
  day_change_pct?: number | null;
  weight?: number;
  name?: string;
  industry?: string;
  symbol?: string;
}

export interface HistoryPoint {
  date: string;
  holdings_value: number;
  cash: number;
  total_value: number;
}

export interface Portfolio {
  id: string;
  name: string;
  user_id: string;
  starting_cash: number;
  holdings: Holding[];
  holdings_value: number;
  total_cost: number;
  cash: number;
  total_value: number;
  profit_loss: number;
  profit_loss_pct: number;
  weights: Record<string, number>;
  day_change?: number;
  day_change_pct?: number;
  weight?: Record<string, number>;
  history: HistoryPoint[];
}

export interface CorrelationResponse {
  correlation: {
    tickers: string[];
    matrix: number[][];
  };
  annualised_volatility: Record<string, number>;
  concentration?: {
    hhi: number;
    top_weight: number;
    effective_holdings: number;
  };
  average_pairwise_correlation?: number | null;
}

interface CreatePortfolioPayload {
  user_id: string;
  name: string;
  starting_cash: number;
  allocations: { ticker: string; amount: number }[];
}

async function request<T>(path: string, init?: RequestInit, base = API_BASE): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(API_KEY ? { "X-API-Key": API_KEY } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  return data as T;
}

export const api = {
  health: () => request<{ status: string; storage: string; database: string }>("/api/health"),

  stocks: (query: string) =>
    request<{ stocks: Stock[] }>(`/api/stocks?q=${encodeURIComponent(query)}`),

  history: (ticker: string, period = "1y") => {
    const path = AWS_API_BASE
      ? `/history?ticker=${encodeURIComponent(ticker)}&period=${period}`
      : `/api/stocks/${encodeURIComponent(ticker)}/history?period=${period}`;
    return AWS_API_BASE
      ? request<{ ticker: string; records: HistoryRecord[] }>(path, undefined, AWS_API_BASE)
      : request<{ ticker: string; records: HistoryRecord[] }>(path);
  },

  quotes: (industry?: string) => {
    const suffix = industry ? `?industry=${encodeURIComponent(industry)}` : "";
    return AWS_API_BASE
      ? request<QuotesResponse>(`/quotes${suffix}`, undefined, AWS_API_BASE)
      : request<QuotesResponse>(`/api/quotes${suffix}`);
  },

  predictions: (date?: string) => {
    const suffix = date ? `?date=${date}` : "";
    return AWS_API_BASE
      ? request<PredictionsResponse>(`/predictions${suffix}`, undefined, AWS_API_BASE)
      : request<PredictionsResponse>(`/api/predictions${suffix}`);
  },

  model: () =>
    AWS_API_BASE
      ? request<Record<string, unknown>>("/model", undefined, AWS_API_BASE)
      : request<Record<string, unknown>>("/api/model"),

  listPortfolios: (userId: string) =>
    request<{ portfolios: { id: string; name: string }[] }>(
      `/api/portfolios?user_id=${encodeURIComponent(userId)}`,
    ),

  getPortfolio: (id: string) => request<Portfolio>(`/api/portfolios/${id}`),

  createPortfolio: (payload: CreatePortfolioPayload) =>
    request<Portfolio>("/api/portfolios", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  addHolding: (id: string, payload: { ticker: string; amount: number }) =>
    request<Portfolio>(`/api/portfolios/${id}/holdings`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteHolding: (id: string, holdingId: string) =>
    request<Portfolio>(`/api/portfolios/${id}/holdings/${holdingId}`, { method: "DELETE" }),

  deletePortfolio: (id: string) =>
    request<{ deleted: string }>(`/api/portfolios/${id}`, { method: "DELETE" }),

  correlation: (tickers: string[]) => {
    const suffix = `?tickers=${encodeURIComponent(tickers.join(","))}`;
    return AWS_API_BASE
      ? request<CorrelationResponse>(`/correlation${suffix}`, undefined, AWS_API_BASE)
      : request<CorrelationResponse>(`/api/analysis/correlation${suffix}`);
  },
};
