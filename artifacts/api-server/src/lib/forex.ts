import { RSI, MACD, BollingerBands } from "technicalindicators";
import { fetchTDBatchPrices, fetchTDSeries } from "./twelvedata.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ForexKline {
  time: number; // Unix milliseconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type ForexAction = "BUY" | "SELL" | "HOLD";

export interface ForexSignal {
  action: ForexAction;
  confidence: number;
  reason: string;
}

export interface PairResult {
  pair: string;
  type: "otc" | "regular";
  price: number;
  decimals: number;
  signal1m: ForexSignal;
  signal5m: ForexSignal;
  candle: "bullish" | "bearish" | "doji";
  source: "live" | "simulated";
}

export interface ForexSignalsResponse {
  timestamp: string;
  nextEntry: string;
  entryEpoch: number;
  expiry1m: string;
  expiry5m: string;
  pairs: PairResult[];
}

// ─── Pair configuration ───────────────────────────────────────────────────────

interface PairConfig {
  pair: string;
  type: "otc" | "regular";
  tdSymbol: string;
  basePrice: number;
  decimals: number;
  volatilityPct: number;
}

const OTC_PAIRS: PairConfig[] = [
  { pair: "USD/BDT", type: "otc", tdSymbol: "USD/BDT", basePrice: 110.0,   decimals: 3, volatilityPct: 0.04 },
  { pair: "USD/COP", type: "otc", tdSymbol: "USD/COP", basePrice: 4100.0,  decimals: 2, volatilityPct: 0.06 },
  { pair: "USD/DZD", type: "otc", tdSymbol: "USD/DZD", basePrice: 134.5,   decimals: 3, volatilityPct: 0.03 },
  { pair: "USD/EGP", type: "otc", tdSymbol: "USD/EGP", basePrice: 50.5,    decimals: 3, volatilityPct: 0.05 },
  { pair: "USD/IDR", type: "otc", tdSymbol: "USD/IDR", basePrice: 15600.0, decimals: 2, volatilityPct: 0.07 },
  { pair: "USD/INR", type: "otc", tdSymbol: "USD/INR", basePrice: 83.5,    decimals: 4, volatilityPct: 0.04 },
  { pair: "USD/MXN", type: "otc", tdSymbol: "USD/MXN", basePrice: 17.2,    decimals: 4, volatilityPct: 0.09 },
  { pair: "USD/NGN", type: "otc", tdSymbol: "USD/NGN", basePrice: 1620.0,  decimals: 2, volatilityPct: 0.05 },
  { pair: "USD/PHP", type: "otc", tdSymbol: "USD/PHP", basePrice: 56.5,    decimals: 4, volatilityPct: 0.05 },
  { pair: "USD/PKR", type: "otc", tdSymbol: "USD/PKR", basePrice: 278.0,   decimals: 3, volatilityPct: 0.06 },
];

const REGULAR_PAIRS: PairConfig[] = [
  { pair: "AUD/CAD", type: "regular", tdSymbol: "AUD/CAD", basePrice: 0.9050,  decimals: 5, volatilityPct: 0.07 },
  { pair: "AUD/CHF", type: "regular", tdSymbol: "AUD/CHF", basePrice: 0.5850,  decimals: 5, volatilityPct: 0.07 },
  { pair: "AUD/JPY", type: "regular", tdSymbol: "AUD/JPY", basePrice: 96.50,   decimals: 3, volatilityPct: 0.08 },
  { pair: "AUD/USD", type: "regular", tdSymbol: "AUD/USD", basePrice: 0.6480,  decimals: 5, volatilityPct: 0.07 },
  { pair: "CAD/JPY", type: "regular", tdSymbol: "CAD/JPY", basePrice: 106.5,   decimals: 3, volatilityPct: 0.08 },
  { pair: "CHF/JPY", type: "regular", tdSymbol: "CHF/JPY", basePrice: 164.0,   decimals: 3, volatilityPct: 0.08 },
  { pair: "EUR/AUD", type: "regular", tdSymbol: "EUR/AUD", basePrice: 1.6500,  decimals: 5, volatilityPct: 0.08 },
  { pair: "EUR/CAD", type: "regular", tdSymbol: "EUR/CAD", basePrice: 1.4950,  decimals: 5, volatilityPct: 0.07 },
  { pair: "EUR/CHF", type: "regular", tdSymbol: "EUR/CHF", basePrice: 0.9650,  decimals: 5, volatilityPct: 0.06 },
  { pair: "EUR/GBP", type: "regular", tdSymbol: "EUR/GBP", basePrice: 0.8550,  decimals: 5, volatilityPct: 0.06 },
];

export const ALL_PAIRS = [...OTC_PAIRS, ...REGULAR_PAIRS];

// ─── Live price cache (for signals grid) ─────────────────────────────────────
// Strategy: ALWAYS return cached prices immediately (never block a request).
// A background job refreshes prices every 60s using TwelveData batch calls.
// On first start the cache is empty → signals are simulated until first refresh.

interface PriceCache {
  prices: Map<string, number>; // tdSymbol → last real price
  refreshedAt: number;
}
const priceCache: PriceCache = { prices: new Map(), refreshedAt: 0 };
let refreshing = false;

/** Kick off a background price refresh; never awaited by callers. */
function triggerPriceRefresh(): void {
  if (refreshing) return;
  const staleMs = Date.now() - priceCache.refreshedAt;
  if (staleMs < 55_000) return; // fresh enough

  refreshing = true;
  const symbols = REGULAR_PAIRS.map((p) => p.tdSymbol);
  const chunkSize = 7; // 7 credits per call, well within 8/min limit

  // Sequential chunks so we never burst over the rate limit
  (async () => {
    for (let i = 0; i < symbols.length; i += chunkSize) {
      const chunk = symbols.slice(i, i + chunkSize);
      try {
        const prices = await fetchTDBatchPrices(chunk);
        for (const [sym, price] of prices) priceCache.prices.set(sym, price);
      } catch {
        // ignore; stale cache survives
      }
    }
    priceCache.refreshedAt = Date.now();
    refreshing = false;
  })().catch(() => { refreshing = false; });
}

/** Return cached prices immediately (non-blocking) and queue a background refresh. */
function getLivePrices(): Map<string, number> {
  triggerPriceRefresh();
  return priceCache.prices;
}

// Warm the cache at startup
triggerPriceRefresh();

// ─── Seeded PRNG (Mulberry32) ─────────────────────────────────────────────────

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── Simulation ───────────────────────────────────────────────────────────────
// `anchorPrice` seeds the simulation from the latest real price so OTC candles
// are realistic values (not drifted basePrice).

function simulate(config: PairConfig, count = 350, anchorPrice?: number): ForexKline[] {
  const startPrice = anchorPrice ?? config.basePrice;
  const minuteSeed = Math.floor(Date.now() / 60_000);
  const pairSeed = config.pair.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const rand = mulberry32(((minuteSeed * 7919 + pairSeed) * 6271) >>> 0);

  const cyclePeriod = 10 + (pairSeed % 16);
  const cyclePos = (minuteSeed + pairSeed) % (cyclePeriod * 2);
  const isTrendingUp = cyclePos < cyclePeriod;
  const cycleProgress = (cyclePos % cyclePeriod) / cyclePeriod;
  const trendStrength = Math.sin(cycleProgress * Math.PI);
  const bias = (isTrendingUp ? 1 : -1) * trendStrength * (config.volatilityPct / 100) * 1.6;

  const candles: ForexKline[] = [];
  let price = startPrice;
  const now = Date.now();

  for (let i = count - 1; i >= 0; i--) {
    const t = now - i * 60_000;
    const recency = i < 60 ? 1.4 : i < 150 ? 1.0 : 0.7;
    const noise = (rand() - 0.5) * (config.volatilityPct / 100) * 3.0;
    const chg = bias * recency + noise;
    const open = price;
    price = Math.max(price * (1 + chg), startPrice * 0.3);
    const bodySize = Math.abs(price - open);
    const upperWick = rand() * bodySize * 1.5;
    const lowerWick = rand() * bodySize * 1.5;
    const high = Math.max(open, price) + upperWick;
    const low = Math.min(open, price) - lowerWick;
    candles.push({ time: t, open, high, low, close: price, volume: Math.floor(rand() * 1_000_000 + 100_000) });
  }
  return candles;
}

// ─── Aggregation: 1m → Nm ─────────────────────────────────────────────────────

function aggregateKlines(klines: ForexKline[], factor: number): ForexKline[] {
  if (factor === 1) return klines;
  const out: ForexKline[] = [];
  for (let i = 0; i + factor - 1 < klines.length; i += factor) {
    const slice = klines.slice(i, i + factor);
    out.push({
      time: slice[0]!.time,
      open: slice[0]!.open,
      high: Math.max(...slice.map((c) => c.high)),
      low: Math.min(...slice.map((c) => c.low)),
      close: slice[factor - 1]!.close,
      volume: slice.reduce((s, c) => s + c.volume, 0),
    });
  }
  return out;
}

// ─── Signal computation ───────────────────────────────────────────────────────
// RSI < 30 = BUY | RSI > 70 = SELL
// MACD crossover above signal = BUY | below = SELL (histogram flip)
// BB lower touch (%B ≤ 0.05) = BUY | upper touch (%B ≥ 0.95) = SELL
// Confidence = fraction of agreeing indicators (33 / 67 / 100%)

function computeSignal(klines: ForexKline[]): ForexSignal {
  if (klines.length < 30) {
    return { action: "HOLD", confidence: 33, reason: "Insufficient data" };
  }
  const closes = klines.map((k) => k.close);

  // RSI(14)
  const rsiVals = RSI.calculate({ values: closes, period: 14 });
  const rsi = rsiVals.length ? rsiVals[rsiVals.length - 1]! : 50;
  const rsiAction: ForexAction = rsi < 30 ? "BUY" : rsi > 70 ? "SELL" : "HOLD";

  // MACD(12,26,9) — crossover detection via histogram sign flip
  let macdAction: ForexAction = "HOLD";
  let macdHist = 0;
  let macdHistPrev = 0;
  let crossover = false;
  if (closes.length >= 35) {
    const macdVals = MACD.calculate({
      values: closes,
      fastPeriod: 12,
      slowPeriod: 26,
      signalPeriod: 9,
      SimpleMAOscillator: false,
      SimpleMASignal: false,
    });
    const last = macdVals[macdVals.length - 1];
    const prev = macdVals[macdVals.length - 2];
    macdHist = last?.histogram ?? 0;
    macdHistPrev = prev?.histogram ?? 0;
    crossover = Math.sign(macdHist) !== Math.sign(macdHistPrev) && macdHistPrev !== 0;
    if (crossover) {
      macdAction = macdHist > 0 ? "BUY" : "SELL";
    } else {
      macdAction = macdHist > 0 ? "BUY" : macdHist < 0 ? "SELL" : "HOLD";
    }
  }

  // Bollinger Bands(20,2) — %B position
  let bbAction: ForexAction = "HOLD";
  let percentB = 0.5;
  if (closes.length >= 22) {
    const bbVals = BollingerBands.calculate({ values: closes, period: 20, stdDev: 2 });
    const bb = bbVals[bbVals.length - 1];
    if (bb) {
      const price = closes[closes.length - 1]!;
      const bw = bb.upper - bb.lower;
      percentB = bw === 0 ? 0.5 : (price - bb.lower) / bw;
      bbAction = percentB <= 0.05 ? "BUY" : percentB >= 0.95 ? "SELL" : "HOLD";
    }
  }

  const votes: ForexAction[] = [rsiAction, macdAction, bbAction];
  const buyVotes = votes.filter((v) => v === "BUY").length;
  const sellVotes = votes.filter((v) => v === "SELL").length;

  let action: ForexAction;
  let confidence: number;
  if (buyVotes >= 2) {
    action = "BUY";
    confidence = Math.round((buyVotes / 3) * 100);
  } else if (sellVotes >= 2) {
    action = "SELL";
    confidence = Math.round((sellVotes / 3) * 100);
  } else {
    action = "HOLD";
    confidence = 33;
  }

  const rsiLabel = rsi.toFixed(0);
  const bbLabel = `%B=${(percentB * 100).toFixed(0)}%`;
  const crossLabel = crossover ? "(X)" : "";
  const reason = `RSI(${rsiLabel}) ${rsiAction} · MACD${crossLabel} ${macdAction} · BB ${bbLabel} ${bbAction}`;
  return { action, confidence, reason };
}

function candleType(klines: ForexKline[]): "bullish" | "bearish" | "doji" {
  if (!klines.length) return "doji";
  const last = klines[klines.length - 1]!;
  const body = Math.abs(last.close - last.open);
  const range = last.high - last.low;
  if (range === 0 || body / range < 0.1) return "doji";
  return last.close > last.open ? "bullish" : "bearish";
}

// ─── Entry time helpers ───────────────────────────────────────────────────────

function nextMinuteTime(): { nextEntry: string; entryEpoch: number; expiry1m: string; expiry5m: string } {
  const now = new Date();
  const next = new Date(now);
  next.setSeconds(0, 0);
  next.setMinutes(next.getMinutes() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const exp1 = new Date(next.getTime() + 60_000);
  const exp5 = new Date(next.getTime() + 5 * 60_000);
  return { nextEntry: fmt(next), entryEpoch: next.getTime(), expiry1m: fmt(exp1), expiry5m: fmt(exp5) };
}

// ─── Public: All signals (signals grid) ───────────────────────────────────────
// Strategy:
//   Regular pairs → 1 batch price call (7 symbols/call) for live price.
//                   Use simulated 1m candles anchored to live price for indicators.
//   OTC pairs     → always simulated (market closed). Anchored to batch price if available.

export async function computeAllForexSignals(): Promise<ForexSignalsResponse> {
  // Returns cached prices immediately — never blocks. Background refresh happens in triggerPriceRefresh().
  const livePrices = getLivePrices();

  const results = await Promise.all(
    ALL_PAIRS.map(async (config): Promise<PairResult> => {
      const livePrice = livePrices.get(config.tdSymbol);
      const source: "live" | "simulated" = livePrice && config.type === "regular" ? "live" : "simulated";

      // Simulate candles anchored to live price (or basePrice fallback)
      const klines1m = simulate(config, 200, livePrice);
      const klines5m = aggregateKlines(klines1m, 5);

      // For live price use real value; for simulated use last simulated close
      const price = livePrice ?? klines1m[klines1m.length - 1]?.close ?? config.basePrice;

      return {
        pair: config.pair,
        type: config.type,
        price,
        decimals: config.decimals,
        signal1m: computeSignal(klines1m),
        signal5m: computeSignal(klines5m),
        candle: candleType(klines1m),
        source,
      };
    }),
  );

  const { nextEntry, entryEpoch, expiry1m, expiry5m } = nextMinuteTime();
  return {
    timestamp: new Date().toISOString(),
    nextEntry,
    entryEpoch,
    expiry1m,
    expiry5m,
    pairs: results,
  };
}

export function getPairList() {
  return {
    otc: OTC_PAIRS.map((p) => ({ pair: p.pair, decimals: p.decimals })),
    regular: REGULAR_PAIRS.map((p) => ({ pair: p.pair, decimals: p.decimals })),
  };
}

// ─── Candle detail endpoint ───────────────────────────────────────────────────

export interface ForexCandlesResponse {
  pair: string;
  type: "otc" | "regular";
  timeframe: string;
  price: number;
  change: number;
  source: "live" | "simulated";
  candles: { time: number; open: number; high: number; low: number; close: number; volume: number }[];
  rsi: { time: number; value: number }[];
  macd: { time: number; macd: number; signal: number; histogram: number }[];
  signal1m: ForexSignal;
}

// Cache per `${pair}:${timeframe}` — 60s live, 30s simulated
const candleCache = new Map<string, { data: ForexCandlesResponse; expiresAt: number }>();

export async function getCandlesForPair(
  pairSlug: string,
  timeframe: "1m" | "5m" | "15m" | "1h",
  count: number,
): Promise<ForexCandlesResponse | null> {
  const pairName = pairSlug.replace(/-/g, "/");
  const config = ALL_PAIRS.find((p) => p.pair === pairName);
  if (!config) return null;

  const cacheKey = `${config.pair}:${timeframe}`;
  const hit = candleCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    const d = hit.data;
    return { ...d, candles: d.candles.slice(-count), rsi: d.rsi.slice(-count), macd: d.macd.slice(-count) };
  }

  let rawKlines: ForexKline[];
  let source: "live" | "simulated";

  if (config.type === "regular") {
    // 1 API credit for real candles in the requested timeframe
    try {
      rawKlines = await fetchTDSeries(config.tdSymbol, timeframe, Math.min(count + 50, 500));
      if (rawKlines.length < 20) throw new Error("Too few candles");
      source = "live";
    } catch {
      // Fallback: simulate anchored to last cached price
      const anchor = priceCache.prices.get(config.tdSymbol);
      const factors: Record<string, number> = { "1m": 1, "5m": 5, "15m": 15, "1h": 60 };
      const factor = factors[timeframe] ?? 1;
      const base = simulate(config, (count + 50) * factor, anchor);
      rawKlines = factor === 1 ? base : aggregateKlines(base, factor);
      source = "simulated";
    }
  } else {
    // OTC: simulate anchored to latest cached real OTC price if available
    const factors: Record<string, number> = { "1m": 1, "5m": 5, "15m": 15, "1h": 60 };
    const factor = factors[timeframe] ?? 1;
    // Try a one-shot price fetch for OTC anchor (best-effort, uses 1 credit)
    let anchor: number | undefined = priceCache.prices.get(config.tdSymbol);
    if (!anchor) {
      try {
        const prices = await fetchTDBatchPrices([config.tdSymbol]);
        anchor = prices.get(config.tdSymbol);
        if (anchor) priceCache.prices.set(config.tdSymbol, anchor);
      } catch {}
    }
    const base = simulate(config, (count + 50) * factor, anchor);
    rawKlines = factor === 1 ? base : aggregateKlines(base, factor);
    source = "simulated";
  }

  const sliced = rawKlines.slice(-count);
  const closes = sliced.map((k) => k.close);

  // RSI(14)
  const rsiRaw = RSI.calculate({ values: closes, period: 14 });
  const rsiOffset = closes.length - rsiRaw.length;
  const rsi = rsiRaw.map((v, i) => ({ time: sliced[i + rsiOffset]!.time / 1000, value: v }));

  // MACD(12,26,9)
  const macdRaw = MACD.calculate({
    values: closes,
    fastPeriod: 12,
    slowPeriod: 26,
    signalPeriod: 9,
    SimpleMAOscillator: false,
    SimpleMASignal: false,
  });
  const macdOffset = closes.length - macdRaw.length;
  const macd = macdRaw.map((v, i) => ({
    time: sliced[i + macdOffset]!.time / 1000,
    macd: v.MACD ?? 0,
    signal: v.signal ?? 0,
    histogram: v.histogram ?? 0,
  }));

  const price = sliced[sliced.length - 1]?.close ?? config.basePrice;
  const firstClose = sliced[0]?.close ?? price;
  const change = firstClose !== 0 ? ((price - firstClose) / firstClose) * 100 : 0;

  // Signal: use real candles if source=live, else simulate 150-bar for fast signal
  const signal1mKlines =
    source === "live" && timeframe === "1m"
      ? rawKlines.slice(-150)
      : simulate(config, 150, priceCache.prices.get(config.tdSymbol));
  const signal1m = computeSignal(signal1mKlines);

  const response: ForexCandlesResponse = {
    pair: config.pair,
    type: config.type,
    timeframe,
    price,
    change,
    source,
    candles: sliced.map((k) => ({
      time: k.time / 1000,
      open: k.open,
      high: k.high,
      low: k.low,
      close: k.close,
      volume: k.volume,
    })),
    rsi,
    macd,
    signal1m,
  };

  candleCache.set(cacheKey, {
    data: response,
    expiresAt: Date.now() + (source === "live" ? 60_000 : 30_000),
  });
  return response;
}
