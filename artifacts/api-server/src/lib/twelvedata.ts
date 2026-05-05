import axios from "axios";
import type { ForexKline } from "./forex.js";

const TD_BASE = "https://api.twelvedata.com";

const TF_MAP: Record<string, string> = {
  "1m": "1min",
  "5m": "5min",
  "15m": "15min",
  "1h": "1h",
};

// ─── Strict token bucket: 7 req/min per API call (free plan = 8 credits/min) ──
// Each "consume(n)" spends n credits. We keep a global budget of 7/min.

class CreditBucket {
  private credits: number;
  private lastRefill: number;
  private readonly perMinute: number;

  constructor(perMinute: number) {
    this.perMinute = perMinute;
    this.credits = perMinute;
    this.lastRefill = Date.now();
  }

  private refill() {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    const added = (elapsed / 60_000) * this.perMinute;
    this.credits = Math.min(this.perMinute, this.credits + added);
    this.lastRefill = now;
  }

  async consume(n = 1): Promise<void> {
    this.refill();
    if (this.credits >= n) {
      this.credits -= n;
      return;
    }
    // Wait until enough credits are available
    const deficit = n - this.credits;
    const waitMs = Math.ceil((deficit / this.perMinute) * 60_000) + 500;
    await new Promise<void>((r) => setTimeout(r, waitMs));
    this.refill();
    this.credits = Math.max(0, this.credits - n);
  }
}

export const tdBucket = new CreditBucket(7);

// ─── Types ────────────────────────────────────────────────────────────────────

interface TDCandle {
  datetime: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume?: string;
}

interface TDTimeSeriesResponse {
  status?: string;
  code?: number;
  message?: string;
  values?: TDCandle[];
}

interface TDBatchPriceResponse {
  [symbol: string]: { price: string } | { code: number; message: string };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function apiKey(): string {
  const k = process.env["TWELVEDATA_API_KEY"];
  if (!k) throw new Error("TWELVEDATA_API_KEY is not configured");
  return k;
}

// TwelveData returns "YYYY-MM-DD HH:MM:SS" UTC for forex
function parseDT(dt: string): number {
  return new Date(dt.replace(" ", "T") + "Z").getTime();
}

// ─── Batch price fetch ────────────────────────────────────────────────────────
// Fetches up to `symbols.length` prices in ONE HTTP call.
// Each symbol costs 1 credit → pass chunks ≤ 7 at a time.

export async function fetchTDBatchPrices(symbols: string[]): Promise<Map<string, number>> {
  if (!symbols.length) return new Map();

  // Cost = number of symbols
  await tdBucket.consume(symbols.length);

  const url =
    `${TD_BASE}/price` +
    `?symbol=${encodeURIComponent(symbols.join(","))}` +
    `&apikey=${apiKey()}`;

  const res = await axios.get<TDBatchPriceResponse>(url, { timeout: 10_000 });
  const result = new Map<string, number>();

  // Single-symbol response: { price: "1.23" }
  // Multi-symbol response: { "EUR/USD": { price: "1.23" }, ... }
  const data = res.data as Record<string, unknown>;

  if (symbols.length === 1 && typeof (data as { price?: string }).price === "string") {
    const p = parseFloat((data as { price: string }).price);
    if (!isNaN(p)) result.set(symbols[0]!, p);
    return result;
  }

  for (const sym of symbols) {
    const entry = data[sym] as { price?: string } | undefined;
    if (entry?.price) {
      const p = parseFloat(entry.price);
      if (!isNaN(p)) result.set(sym, p);
    }
  }
  return result;
}

// ─── Time series fetch (single symbol) ───────────────────────────────────────
// Costs 1 credit per call regardless of outputsize.

export async function fetchTDSeries(
  symbol: string,
  timeframe: "1m" | "5m" | "15m" | "1h",
  outputsize: number,
): Promise<ForexKline[]> {
  await tdBucket.consume(1);

  const interval = TF_MAP[timeframe] ?? "1min";
  const url =
    `${TD_BASE}/time_series` +
    `?symbol=${encodeURIComponent(symbol)}` +
    `&interval=${interval}` +
    `&outputsize=${Math.min(outputsize, 500)}` +
    `&apikey=${apiKey()}`;

  const res = await axios.get<TDTimeSeriesResponse>(url, { timeout: 12_000 });

  if (res.data.status === "error" || !res.data.values?.length) {
    throw new Error(res.data.message ?? `TwelveData: no data for ${symbol}`);
  }

  // TwelveData returns newest-first → reverse to chronological
  return res.data.values
    .slice()
    .reverse()
    .map((v) => ({
      time: parseDT(v.datetime),
      open: parseFloat(v.open),
      high: parseFloat(v.high),
      low: parseFloat(v.low),
      close: parseFloat(v.close),
      volume: parseFloat(v.volume ?? "0") || 0,
    }));
}
