import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { fetchKlines, POPULAR_SYMBOLS } from "../lib/binance.js";
import { computeIndicators, computeCompositeSignal } from "../lib/indicators.js";

const router: IRouter = Router();

const QuerySchema = z.object({
  interval: z
    .enum(["1m","3m","5m","15m","30m","1h","2h","4h","6h","8h","12h","1d","3d","1w","1M"])
    .default("1h"),
  limit: z.coerce.number().int().min(50).max(500).default(100),
});

router.get("/signals/symbols", (_req, res) => {
  res.json({ symbols: POPULAR_SYMBOLS });
});

router.get("/signals/:symbol", async (req, res) => {
  const symbol = req.params.symbol?.toUpperCase();
  if (!symbol) {
    res.status(400).json({ error: "Bad Request", message: "symbol is required" });
    return;
  }

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Bad Request", message: parsed.error.message });
    return;
  }

  const { interval, limit } = parsed.data;

  let klines;
  try {
    klines = await fetchKlines(symbol, interval, limit);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upstream request failed";
    req.log.error({ err, symbol, interval }, "Binance fetch error");
    res.status(502).json({ error: "Bad Gateway", message });
    return;
  }

  if (klines.length < 50) {
    res.status(400).json({ error: "Bad Request", message: "Insufficient candle data returned from Binance" });
    return;
  }

  let indicators;
  try {
    indicators = computeIndicators(klines);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Indicator computation failed";
    req.log.error({ err }, "Indicator error");
    res.status(400).json({ error: "Computation Error", message });
    return;
  }

  const composite = computeCompositeSignal(indicators);
  const price = klines[klines.length - 1]!.close;
  const timestamp = new Date(klines[klines.length - 1]!.closeTime).toISOString();

  res.json({
    symbol,
    interval,
    timestamp,
    price,
    action: composite.action,
    confidence: composite.confidence,
    votes: composite.votes,
    summary: composite.summary,
    indicators: {
      symbol,
      interval,
      timestamp,
      rsi: indicators.rsi,
      macd: indicators.macd,
      bollinger: indicators.bollinger,
    },
  });
});

router.get("/signals/:symbol/indicators", async (req, res) => {
  const symbol = req.params.symbol?.toUpperCase();
  if (!symbol) {
    res.status(400).json({ error: "Bad Request", message: "symbol is required" });
    return;
  }

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Bad Request", message: parsed.error.message });
    return;
  }

  const { interval, limit } = parsed.data;

  let klines;
  try {
    klines = await fetchKlines(symbol, interval, limit);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upstream request failed";
    req.log.error({ err, symbol, interval }, "Binance fetch error");
    res.status(502).json({ error: "Bad Gateway", message });
    return;
  }

  if (klines.length < 50) {
    res.status(400).json({ error: "Bad Request", message: "Insufficient candle data returned from Binance" });
    return;
  }

  let indicators;
  try {
    indicators = computeIndicators(klines);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Indicator computation failed";
    req.log.error({ err }, "Indicator error");
    res.status(400).json({ error: "Computation Error", message });
    return;
  }

  const timestamp = new Date(klines[klines.length - 1]!.closeTime).toISOString();

  res.json({
    symbol,
    interval,
    timestamp,
    rsi: indicators.rsi,
    macd: indicators.macd,
    bollinger: indicators.bollinger,
  });
});

export default router;
