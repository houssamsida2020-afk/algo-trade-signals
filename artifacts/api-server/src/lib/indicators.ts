import {
  RSI,
  MACD,
  BollingerBands,
} from "technicalindicators";
import type { Kline } from "./binance.js";

export type SignalAction = "BUY" | "SELL" | "HOLD";

export interface IndicatorSignal {
  signal: SignalAction;
  reason: string;
}

export interface RSIResult {
  value: number;
  signal: IndicatorSignal;
}

export interface MACDResult {
  macd: number;
  signal: number;
  histogram: number;
  indicatorSignal: IndicatorSignal;
}

export interface BollingerResult {
  upper: number;
  middle: number;
  lower: number;
  price: number;
  percentB: number;
  signal: IndicatorSignal;
}

export interface IndicatorsOutput {
  rsi: RSIResult;
  macd: MACDResult;
  bollinger: BollingerResult;
}

export interface CompositeSignal {
  action: SignalAction;
  confidence: "LOW" | "MEDIUM" | "HIGH";
  votes: { buy: number; sell: number; hold: number };
  summary: string;
}

function computeRSI(closes: number[]): RSIResult {
  const period = 14;
  const values = RSI.calculate({ values: closes, period });
  if (!values.length) throw new Error("Not enough data for RSI");
  const value = values[values.length - 1]!;

  let signal: IndicatorSignal;
  if (value < 30) {
    signal = { signal: "BUY", reason: `RSI ${value.toFixed(2)} — oversold (< 30)` };
  } else if (value > 70) {
    signal = { signal: "SELL", reason: `RSI ${value.toFixed(2)} — overbought (> 70)` };
  } else {
    signal = { signal: "HOLD", reason: `RSI ${value.toFixed(2)} — neutral (30–70)` };
  }

  return { value, signal };
}

function computeMACD(closes: number[]): MACDResult {
  const results = MACD.calculate({
    values: closes,
    fastPeriod: 12,
    slowPeriod: 26,
    signalPeriod: 9,
    SimpleMAOscillator: false,
    SimpleMASignal: false,
  });

  if (!results.length) throw new Error("Not enough data for MACD");

  const last = results[results.length - 1]!;
  const macd = last.MACD ?? 0;
  const signal = last.signal ?? 0;
  const histogram = last.histogram ?? 0;

  const prev = results.length > 1 ? results[results.length - 2] : null;
  const prevHistogram = prev?.histogram ?? 0;

  let indicatorSignal: IndicatorSignal;
  if (histogram > 0 && prevHistogram <= 0) {
    indicatorSignal = { signal: "BUY", reason: "MACD histogram crossed above zero (bullish crossover)" };
  } else if (histogram < 0 && prevHistogram >= 0) {
    indicatorSignal = { signal: "SELL", reason: "MACD histogram crossed below zero (bearish crossover)" };
  } else if (macd > signal && histogram > 0) {
    indicatorSignal = { signal: "BUY", reason: `MACD (${macd.toFixed(4)}) above signal (${signal.toFixed(4)}) with positive momentum` };
  } else if (macd < signal && histogram < 0) {
    indicatorSignal = { signal: "SELL", reason: `MACD (${macd.toFixed(4)}) below signal (${signal.toFixed(4)}) with negative momentum` };
  } else {
    indicatorSignal = { signal: "HOLD", reason: `MACD histogram (${histogram.toFixed(4)}) near zero — no clear trend` };
  }

  return { macd, signal, histogram, indicatorSignal };
}

function computeBollinger(closes: number[]): BollingerResult {
  const period = 20;
  const stdDev = 2;
  const results = BollingerBands.calculate({ values: closes, period, stdDev });

  if (!results.length) throw new Error("Not enough data for Bollinger Bands");

  const last = results[results.length - 1]!;
  const upper = last.upper;
  const middle = last.middle;
  const lower = last.lower;
  const price = closes[closes.length - 1]!;

  const bandWidth = upper - lower;
  const percentB = bandWidth === 0 ? 0.5 : (price - lower) / bandWidth;

  let signal: IndicatorSignal;
  if (price <= lower) {
    signal = { signal: "BUY", reason: `Price (${price.toFixed(4)}) at or below lower band — oversold` };
  } else if (price >= upper) {
    signal = { signal: "SELL", reason: `Price (${price.toFixed(4)}) at or above upper band — overbought` };
  } else if (percentB < 0.2) {
    signal = { signal: "BUY", reason: `%B ${(percentB * 100).toFixed(1)}% — near lower band` };
  } else if (percentB > 0.8) {
    signal = { signal: "SELL", reason: `%B ${(percentB * 100).toFixed(1)}% — near upper band` };
  } else {
    signal = { signal: "HOLD", reason: `Price within bands (%B = ${(percentB * 100).toFixed(1)}%)` };
  }

  return { upper, middle, lower, price, percentB, signal };
}

export function computeIndicators(klines: Kline[]): IndicatorsOutput {
  const closes = klines.map((k) => k.close);
  return {
    rsi: computeRSI(closes),
    macd: computeMACD(closes),
    bollinger: computeBollinger(closes),
  };
}

export function computeCompositeSignal(indicators: IndicatorsOutput): CompositeSignal {
  const actions: SignalAction[] = [
    indicators.rsi.signal.signal,
    indicators.macd.indicatorSignal.signal,
    indicators.bollinger.signal.signal,
  ];

  const votes = { buy: 0, sell: 0, hold: 0 };
  for (const a of actions) {
    if (a === "BUY") votes.buy++;
    else if (a === "SELL") votes.sell++;
    else votes.hold++;
  }

  let action: SignalAction;
  let confidence: "LOW" | "MEDIUM" | "HIGH";

  const maxVotes = Math.max(votes.buy, votes.sell, votes.hold);
  if (maxVotes === 3) {
    confidence = "HIGH";
  } else if (maxVotes === 2) {
    confidence = "MEDIUM";
  } else {
    confidence = "LOW";
  }

  if (votes.buy >= votes.sell && votes.buy >= votes.hold) {
    action = "BUY";
  } else if (votes.sell >= votes.buy && votes.sell >= votes.hold) {
    action = "SELL";
  } else {
    action = "HOLD";
  }

  const reasons = [
    indicators.rsi.signal.reason,
    indicators.macd.indicatorSignal.reason,
    indicators.bollinger.signal.reason,
  ];

  const summary = `${action} signal with ${confidence} confidence (${votes.buy}B/${votes.sell}S/${votes.hold}H). ${reasons.join("; ")}.`;

  return { action, confidence, votes, summary };
}
