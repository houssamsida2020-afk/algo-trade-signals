import axios from "axios";

const BINANCE_BASE = "https://api.binance.us";

export interface Kline {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
}

export async function fetchKlines(
  symbol: string,
  interval: string,
  limit: number,
): Promise<Kline[]> {
  const url = `${BINANCE_BASE}/api/v3/klines`;
  const response = await axios.get<unknown[][]>(url, {
    params: { symbol: symbol.toUpperCase(), interval, limit },
    timeout: 10_000,
  });

  return response.data.map((k) => ({
    openTime: k[0] as number,
    open: parseFloat(k[1] as string),
    high: parseFloat(k[2] as string),
    low: parseFloat(k[3] as string),
    close: parseFloat(k[4] as string),
    volume: parseFloat(k[5] as string),
    closeTime: k[6] as number,
  }));
}

export const POPULAR_SYMBOLS = [
  { symbol: "BTCUSDT", baseAsset: "BTC", quoteAsset: "USDT" },
  { symbol: "ETHUSDT", baseAsset: "ETH", quoteAsset: "USDT" },
  { symbol: "BNBUSDT", baseAsset: "BNB", quoteAsset: "USDT" },
  { symbol: "SOLUSDT", baseAsset: "SOL", quoteAsset: "USDT" },
  { symbol: "XRPUSDT", baseAsset: "XRP", quoteAsset: "USDT" },
  { symbol: "ADAUSDT", baseAsset: "ADA", quoteAsset: "USDT" },
  { symbol: "DOGEUSDT", baseAsset: "DOGE", quoteAsset: "USDT" },
  { symbol: "AVAXUSDT", baseAsset: "AVAX", quoteAsset: "USDT" },
  { symbol: "DOTUSDT", baseAsset: "DOT", quoteAsset: "USDT" },
  { symbol: "LINKUSDT", baseAsset: "LINK", quoteAsset: "USDT" },
  { symbol: "LTCUSDT", baseAsset: "LTC", quoteAsset: "USDT" },
  { symbol: "UNIUSDT", baseAsset: "UNI", quoteAsset: "USDT" },
  { symbol: "MATICUSDT", baseAsset: "MATIC", quoteAsset: "USDT" },
  { symbol: "ATOMUSDT", baseAsset: "ATOM", quoteAsset: "USDT" },
  { symbol: "NEARUSDT", baseAsset: "NEAR", quoteAsset: "USDT" },
];
