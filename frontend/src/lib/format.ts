export function currency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export function percent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(2)}%`;
}

export function number(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

export function signedCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const formatted = currency(Math.abs(value));
  return value >= 0 ? `+${formatted}` : `-${formatted}`;
}

export function displaySymbol(ticker: string): string {
  return ticker.replace(/\.NS$/i, "");
}

export function compactCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const absolute = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (absolute >= 10000000) return `${sign}₹${(absolute / 10000000).toFixed(1)}Cr`;
  if (absolute >= 100000) return `${sign}₹${(absolute / 100000).toFixed(1)}L`;
  if (absolute >= 1000) return `${sign}₹${(absolute / 1000).toFixed(1)}K`;
  return `${sign}${currency(absolute)}`;
}

export function signedPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const pct = value * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
}

export function compactMarketCap(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const absolute = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (absolute >= 1e12) return `${sign}₹${(absolute / 1e12).toFixed(1)}L Cr`;
  if (absolute >= 1e7) {
    return `${sign}₹${Math.round(absolute / 1e7).toLocaleString("en-IN")} Cr`;
  }
  if (absolute >= 1e5) return `${sign}₹${(absolute / 1e5).toFixed(1)}L`;
  if (absolute >= 1e3) return `${sign}₹${(absolute / 1e3).toFixed(1)}K`;
  return currency(value);
}

export function formatRatio(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}
