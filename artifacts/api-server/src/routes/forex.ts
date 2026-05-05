import { Router, type IRouter } from "express";
import { computeAllForexSignals, getCandlesForPair, getPairList } from "../lib/forex.js";

const router: IRouter = Router();

router.get("/forex/pairs", (_req, res) => {
  res.json(getPairList());
});

router.get("/forex/signals", async (req, res) => {
  try {
    const data = await computeAllForexSignals();
    res.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to compute forex signals";
    req.log.error({ err }, "Forex signal error");
    res.status(502).json({ error: "Bad Gateway", message });
  }
});

router.get("/forex/candles/:pair", async (req, res) => {
  const { pair } = req.params;
  const timeframe = (req.query["timeframe"] as string) || "1m";
  const count = Math.min(500, Math.max(50, Number(req.query["count"] ?? 200)));

  if (!["1m", "5m", "15m", "1h"].includes(timeframe)) {
    res.status(400).json({ error: "Bad Request", message: "Invalid timeframe" });
    return;
  }

  try {
    const data = await getCandlesForPair(pair, timeframe as "1m" | "5m" | "15m" | "1h", count);
    if (!data) {
      res.status(404).json({ error: "Not Found", message: `Pair ${pair} not found` });
      return;
    }
    res.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to get candles";
    req.log.error({ err }, "Forex candles error");
    res.status(502).json({ error: "Bad Gateway", message });
  }
});

export default router;
