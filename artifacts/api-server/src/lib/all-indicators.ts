import {
  RSI, MACD, BollingerBands,
  ADX, ATR, TrueRange,
  ROC, PSAR, Stochastic, WilliamsR,
  CCI, AwesomeOscillator,
  SMA, EMA, WMA,
  IchimokuCloud, KeltnerChannels,
  Highest, Lowest,
} from "technicalindicators";
import type { Kline } from "./binance.js";

export type SignalAction = "BUY" | "SELL" | "HOLD";

export interface Sig {
  signal: SignalAction;
  reason: string;
}

function sig(action: SignalAction, reason: string): Sig {
  return { signal: action, reason };
}

function last<T>(arr: T[]): T {
  return arr[arr.length - 1]!;
}

function prev<T>(arr: T[]): T | undefined {
  return arr.length >= 2 ? arr[arr.length - 2] : undefined;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function smma(values: number[], period: number): number[] {
  // Smoothed MA = EMA with alpha = 1/period
  if (values.length < period) return [];
  const result: number[] = [];
  let sum = values.slice(0, period).reduce((a, b) => a + b, 0);
  result.push(sum / period);
  for (let i = period; i < values.length; i++) {
    result.push((result[result.length - 1]! * (period - 1) + values[i]!) / period);
  }
  return result;
}

function ema(values: number[], period: number): number[] {
  return EMA.calculate({ values, period });
}

function sma(values: number[], period: number): number[] {
  return SMA.calculate({ values, period });
}

// ─── TREND INDICATORS ───────────────────────────────────────────────────────

export interface AlligatorResult {
  jaw: number; teeth: number; lips: number; signal: Sig;
}

function computeAlligator(closes: number[]): AlligatorResult {
  const jaw = smma(closes, 13);
  const teeth = smma(closes, 8);
  const lips = smma(closes, 5);
  const j = last(jaw); const t = last(teeth); const l = last(lips);
  let s: Sig;
  if (l > t && t > j) s = sig("BUY", `Alligator open upward: lips(${l.toFixed(4)}) > teeth(${t.toFixed(4)}) > jaw(${j.toFixed(4)})`);
  else if (j > t && t > l) s = sig("SELL", `Alligator open downward: jaw(${j.toFixed(4)}) > teeth(${t.toFixed(4)}) > lips(${l.toFixed(4)})`);
  else s = sig("HOLD", `Alligator sleeping — lines intertwined`);
  return { jaw: j, teeth: t, lips: l, signal: s };
}

export interface EnvelopesResult {
  upper: number; middle: number; lower: number; factor: number; signal: Sig;
}

function computeEnvelopes(closes: number[], period = 20, factor = 0.025): EnvelopesResult {
  const mas = sma(closes, period);
  const middle = last(mas);
  const upper = middle * (1 + factor);
  const lower = middle * (1 - factor);
  const price = last(closes);
  let s: Sig;
  if (price >= upper) s = sig("SELL", `Price(${price.toFixed(4)}) above upper envelope(${upper.toFixed(4)})`);
  else if (price <= lower) s = sig("BUY", `Price(${price.toFixed(4)}) below lower envelope(${lower.toFixed(4)})`);
  else s = sig("HOLD", `Price within envelopes`);
  return { upper, middle, lower, factor, signal: s };
}

export interface FractalResult {
  bullish: boolean; bearish: boolean; signal: Sig;
}

function computeFractal(highs: number[], lows: number[]): FractalResult {
  const n = highs.length;
  if (n < 5) return { bullish: false, bearish: false, signal: sig("HOLD", "Not enough data for Fractal") };
  // Check the bar 2 positions from end (most recent confirmed fractal)
  const i = n - 3;
  const bullish = lows[i]! < lows[i - 1]! && lows[i]! < lows[i - 2]! && lows[i]! < lows[i + 1]! && lows[i]! < lows[i + 2]!;
  const bearish = highs[i]! > highs[i - 1]! && highs[i]! > highs[i - 2]! && highs[i]! > highs[i + 1]! && highs[i]! > highs[i + 2]!;
  let s: Sig;
  if (bullish && !bearish) s = sig("BUY", "Bullish fractal formed — potential price floor");
  else if (bearish && !bullish) s = sig("SELL", "Bearish fractal formed — potential price ceiling");
  else if (bullish && bearish) s = sig("HOLD", "Both fractal types detected — indecision");
  else s = sig("HOLD", "No recent fractal signal");
  return { bullish, bearish, signal: s };
}

export interface IchimokuResult {
  tenkan: number; kijun: number; senkouA: number; senkouB: number;
  chikou: number; cloudColor: "bullish" | "bearish"; signal: Sig;
}

function computeIchimoku(highs: number[], lows: number[], closes: number[]): IchimokuResult {
  const results = IchimokuCloud.calculate({
    high: highs, low: lows,
    conversionPeriod: 9, basePeriod: 26,
    spanPeriod: 52, displacement: 26,
  });
  const r = last(results);
  const price = last(closes);
  const tenkan = r.conversion;
  const kijun = r.base;
  const senkouA = r.spanA;
  const senkouB = r.spanB;
  // chikou = current close vs close 26 periods ago
  const chikou = closes.length >= 26 ? closes[closes.length - 26]! : closes[0]!;
  const cloudColor = senkouA >= senkouB ? "bullish" : "bearish";
  let s: Sig;
  if (price > senkouA && price > senkouB && cloudColor === "bullish" && tenkan > kijun)
    s = sig("BUY", `Price above bullish cloud, Tenkan > Kijun`);
  else if (price < senkouA && price < senkouB && cloudColor === "bearish" && tenkan < kijun)
    s = sig("SELL", `Price below bearish cloud, Tenkan < Kijun`);
  else
    s = sig("HOLD", `Price inside/near cloud — consolidation`);
  return { tenkan, kijun, senkouA, senkouB, chikou, cloudColor, signal: s };
}

export interface KeltnerResult {
  upper: number; middle: number; lower: number; signal: Sig;
}

function computeKeltner(highs: number[], lows: number[], closes: number[]): KeltnerResult {
  const results = KeltnerChannels.calculate({
    high: highs, low: lows, close: closes,
    maPeriod: 20, atrPeriod: 10, multiplier: 2, useSMA: false,
  });
  const r = last(results);
  const price = last(closes);
  let s: Sig;
  if (price >= r.upper) s = sig("SELL", `Price at/above Keltner upper band (${r.upper.toFixed(4)})`);
  else if (price <= r.lower) s = sig("BUY", `Price at/below Keltner lower band (${r.lower.toFixed(4)})`);
  else s = sig("HOLD", `Price within Keltner Channel`);
  return { upper: r.upper, middle: r.middle, lower: r.lower, signal: s };
}

export interface DonchianResult {
  upper: number; middle: number; lower: number; signal: Sig;
}

function computeDonchian(highs: number[], lows: number[], closes: number[], period = 20): DonchianResult {
  const slice_h = highs.slice(-period);
  const slice_l = lows.slice(-period);
  const upper = Math.max(...slice_h);
  const lower = Math.min(...slice_l);
  const middle = (upper + lower) / 2;
  const price = last(closes);
  let s: Sig;
  if (price >= upper) s = sig("BUY", `Price at Donchian upper (breakout): ${price.toFixed(4)}`);
  else if (price <= lower) s = sig("SELL", `Price at Donchian lower (breakdown): ${price.toFixed(4)}`);
  else s = sig("HOLD", `Price within Donchian Channel (%: ${(((price - lower) / (upper - lower)) * 100).toFixed(1)})`);
  return { upper, middle, lower, signal: s };
}

export interface SupertrendResult {
  value: number; direction: "up" | "down"; signal: Sig;
}

function computeSupertrend(highs: number[], lows: number[], closes: number[], period = 10, multiplier = 3): SupertrendResult {
  const trueRanges = TrueRange.calculate({ high: highs, low: lows, close: closes });
  const atrVals = smma(trueRanges, period);
  // Align ATR with klines (TrueRange drops first point)
  const offset = closes.length - atrVals.length;
  let direction: "up" | "down" = "up";
  let st = 0;
  for (let i = 0; i < atrVals.length; i++) {
    const idx = i + offset;
    const hl2 = (highs[idx]! + lows[idx]!) / 2;
    const basicUpper = hl2 + multiplier * atrVals[i]!;
    const basicLower = hl2 - multiplier * atrVals[i]!;
    if (i === 0) { st = basicLower; direction = "up"; continue; }
    const prevClose = closes[idx - 1]!;
    const prevSt = st;
    if (direction === "up") {
      st = Math.max(basicLower, prevClose > prevSt ? basicLower : prevSt);
      if (closes[idx]! < st) { direction = "down"; st = basicUpper; }
    } else {
      st = Math.min(basicUpper, prevClose < prevSt ? basicUpper : prevSt);
      if (closes[idx]! > st) { direction = "up"; st = basicLower; }
    }
  }
  const s = direction === "up"
    ? sig("BUY", `Supertrend bullish — support at ${st.toFixed(4)}`)
    : sig("SELL", `Supertrend bearish — resistance at ${st.toFixed(4)}`);
  return { value: st, direction, signal: s };
}

export interface MovingAveragesResult {
  sma20: number; sma50: number; ema20: number; ema50: number; wma20: number; signal: Sig;
}

function computeMovingAverages(closes: number[]): MovingAveragesResult {
  const s20 = last(sma(closes, 20));
  const s50 = last(sma(closes, 50));
  const e20 = last(ema(closes, 20));
  const e50 = last(ema(closes, 50));
  const w20 = last(WMA.calculate({ values: closes, period: 20 }));
  const price = last(closes);
  const bullCount = [price > s20, price > s50, price > e20, price > e50, e20 > e50].filter(Boolean).length;
  let s: Sig;
  if (bullCount >= 4) s = sig("BUY", `Price above key MAs — bullish alignment (${bullCount}/5 bull signals)`);
  else if (bullCount <= 1) s = sig("SELL", `Price below key MAs — bearish alignment (${5 - bullCount}/5 bear signals)`);
  else s = sig("HOLD", `Mixed MA alignment (${bullCount}/5 bull)`);
  return { sma20: s20, sma50: s50, ema20: e20, ema50: e50, wma20: w20, signal: s };
}

export interface PSARResult {
  value: number; trend: "up" | "down"; signal: Sig;
}

function computePSAR(highs: number[], lows: number[]): PSARResult {
  const results = PSAR.calculate({
    high: highs, low: lows, step: 0.02, max: 0.2,
  });
  const value = last(results);
  // PSAR below price = uptrend, above = downtrend
  const price = lows[lows.length - 1]!;
  const trend = value < lows[lows.length - 1]! ? "up" : "down";
  const s = trend === "up"
    ? sig("BUY", `Parabolic SAR (${value.toFixed(4)}) below price — uptrend`)
    : sig("SELL", `Parabolic SAR (${value.toFixed(4)}) above price — downtrend`);
  return { value, trend, signal: s };
}

export interface ZigZagResult {
  lastPivot: number; pivotType: "high" | "low"; percentChange: number; signal: Sig;
}

function computeZigZag(highs: number[], lows: number[], threshold = 0.05): ZigZagResult {
  let lastPivotHigh = highs[0]!;
  let lastPivotLow = lows[0]!;
  let pivotType: "high" | "low" = "high";
  let lastPivot = highs[0]!;
  for (let i = 1; i < highs.length; i++) {
    if (pivotType === "high") {
      if (lows[i]! < lastPivotHigh * (1 - threshold)) {
        pivotType = "low"; lastPivotLow = lows[i]!; lastPivot = lows[i]!;
      } else if (highs[i]! > lastPivotHigh) {
        lastPivotHigh = highs[i]!; lastPivot = highs[i]!;
      }
    } else {
      if (highs[i]! > lastPivotLow * (1 + threshold)) {
        pivotType = "high"; lastPivotHigh = highs[i]!; lastPivot = highs[i]!;
      } else if (lows[i]! < lastPivotLow) {
        lastPivotLow = lows[i]!; lastPivot = lows[i]!;
      }
    }
  }
  const currentPrice = lows[lows.length - 1]!;
  const percentChange = Math.abs((currentPrice - lastPivot) / lastPivot) * 100;
  const s = pivotType === "low"
    ? sig("BUY", `Zig Zag: last pivot was a low (${lastPivot.toFixed(4)}) — potential upswing (${percentChange.toFixed(2)}% from pivot)`)
    : sig("SELL", `Zig Zag: last pivot was a high (${lastPivot.toFixed(4)}) — potential downswing (${percentChange.toFixed(2)}% from pivot)`);
  return { lastPivot, pivotType, percentChange, signal: s };
}

// ─── OSCILLATOR INDICATORS ───────────────────────────────────────────────────

export interface ADXResult {
  adx: number; plusDI: number; minusDI: number; signal: Sig;
}

function computeADX(highs: number[], lows: number[], closes: number[]): ADXResult {
  const results = ADX.calculate({ high: highs, low: lows, close: closes, period: 14 });
  const r = last(results);
  const adxVal = r.adx; const pdi = r.pdi; const mdi = r.mdi;
  let s: Sig;
  if (adxVal > 25 && pdi > mdi) s = sig("BUY", `ADX ${adxVal.toFixed(2)} strong trend — +DI(${pdi.toFixed(2)}) > -DI(${mdi.toFixed(2)})`);
  else if (adxVal > 25 && mdi > pdi) s = sig("SELL", `ADX ${adxVal.toFixed(2)} strong trend — -DI(${mdi.toFixed(2)}) > +DI(${pdi.toFixed(2)})`);
  else s = sig("HOLD", `ADX ${adxVal.toFixed(2)} < 25 — weak/no trend`);
  return { adx: adxVal, plusDI: pdi, minusDI: mdi, signal: s };
}

export interface AroonResult {
  up: number; down: number; oscillator: number; signal: Sig;
}

function computeAroon(highs: number[], lows: number[], period = 14): AroonResult {
  const sliceH = highs.slice(-period - 1);
  const sliceL = lows.slice(-period - 1);
  let highIdx = 0, lowIdx = 0;
  for (let i = 1; i < sliceH.length; i++) {
    if (sliceH[i]! >= sliceH[highIdx]!) highIdx = i;
    if (sliceL[i]! <= sliceL[lowIdx]!) lowIdx = i;
  }
  const barsFromHigh = period - highIdx;
  const barsFromLow = period - lowIdx;
  const up = ((period - barsFromHigh) / period) * 100;
  const down = ((period - barsFromLow) / period) * 100;
  const oscillator = up - down;
  let s: Sig;
  if (up > 70 && down < 30) s = sig("BUY", `Aroon Up(${up.toFixed(1)}) dominant — strong bullish`);
  else if (down > 70 && up < 30) s = sig("SELL", `Aroon Down(${down.toFixed(1)}) dominant — strong bearish`);
  else if (oscillator > 50) s = sig("BUY", `Aroon oscillator(${oscillator.toFixed(1)}) bullish`);
  else if (oscillator < -50) s = sig("SELL", `Aroon oscillator(${oscillator.toFixed(1)}) bearish`);
  else s = sig("HOLD", `Aroon oscillator(${oscillator.toFixed(1)}) — indecision`);
  return { up, down, oscillator, signal: s };
}

export interface AwesomeOscillatorResult {
  value: number; signal: Sig;
}

function computeAwesomeOscillator(highs: number[], lows: number[]): AwesomeOscillatorResult {
  const results = AwesomeOscillator.calculate({ high: highs, low: lows, fastPeriod: 5, slowPeriod: 34 });
  const value = last(results);
  const prevValue = prev(results) ?? 0;
  let s: Sig;
  if (value > 0 && prevValue < 0) s = sig("BUY", `AO crossed above zero — bullish momentum shift`);
  else if (value < 0 && prevValue > 0) s = sig("SELL", `AO crossed below zero — bearish momentum shift`);
  else if (value > 0 && value > prevValue) s = sig("BUY", `AO positive and rising (${value.toFixed(4)})`);
  else if (value < 0 && value < prevValue) s = sig("SELL", `AO negative and falling (${value.toFixed(4)})`);
  else s = sig("HOLD", `AO (${value.toFixed(4)}) — no clear signal`);
  return { value, signal: s };
}

export interface PowerResult {
  value: number; signal: Sig;
}

function computeBearsBullsPower(highs: number[], lows: number[], closes: number[]): { bears: PowerResult; bulls: PowerResult } {
  const emaVals = ema(closes, 13);
  const emaLast = last(emaVals);
  const bearsValue = last(lows) - emaLast;
  const bullsValue = last(highs) - emaLast;
  const bearsSig = bearsValue < 0
    ? sig("SELL", `Bears Power(${bearsValue.toFixed(4)}) negative — bears in control`)
    : sig("BUY", `Bears Power(${bearsValue.toFixed(4)}) positive — bulls weakening bears`);
  const bullsSig = bullsValue > 0
    ? sig("BUY", `Bulls Power(${bullsValue.toFixed(4)}) positive — bulls in control`)
    : sig("SELL", `Bulls Power(${bullsValue.toFixed(4)}) negative — bears weakening bulls`);
  return {
    bears: { value: bearsValue, signal: bearsSig },
    bulls: { value: bullsValue, signal: bullsSig },
  };
}

export interface CCIResult {
  value: number; signal: Sig;
}

function computeCCI(highs: number[], lows: number[], closes: number[]): CCIResult {
  const results = CCI.calculate({ high: highs, low: lows, close: closes, period: 20 });
  const value = last(results);
  let s: Sig;
  if (value > 100) s = sig("SELL", `CCI ${value.toFixed(2)} > +100 — overbought`);
  else if (value < -100) s = sig("BUY", `CCI ${value.toFixed(2)} < -100 — oversold`);
  else s = sig("HOLD", `CCI ${value.toFixed(2)} within ±100 — neutral`);
  return { value, signal: s };
}

export interface DemarkerResult {
  value: number; signal: Sig;
}

function computeDemarker(highs: number[], lows: number[], period = 14): DemarkerResult {
  const deMax: number[] = [];
  const deMin: number[] = [];
  for (let i = 1; i < highs.length; i++) {
    deMax.push(Math.max(highs[i]! - highs[i - 1]!, 0));
    deMin.push(Math.max(lows[i - 1]! - lows[i]!, 0));
  }
  if (deMax.length < period) return { value: 0.5, signal: sig("HOLD", "Not enough data for DeMarker") };
  const smaMax = last(sma(deMax, period));
  const smaMin = last(sma(deMin, period));
  const value = smaMax / (smaMax + smaMin);
  let s: Sig;
  if (value < 0.3) s = sig("BUY", `DeMarker ${value.toFixed(3)} < 0.3 — oversold`);
  else if (value > 0.7) s = sig("SELL", `DeMarker ${value.toFixed(3)} > 0.7 — overbought`);
  else s = sig("HOLD", `DeMarker ${value.toFixed(3)} — neutral zone`);
  return { value, signal: s };
}

export interface ATRResult {
  value: number; signal: Sig;
}

function computeATR(highs: number[], lows: number[], closes: number[]): ATRResult {
  const results = ATR.calculate({ high: highs, low: lows, close: closes, period: 14 });
  const value = last(results);
  const price = last(closes);
  const atrPercent = (value / price) * 100;
  let s: Sig;
  if (atrPercent > 3) s = sig("HOLD", `ATR ${value.toFixed(4)} (${atrPercent.toFixed(2)}% of price) — high volatility`);
  else if (atrPercent < 0.5) s = sig("HOLD", `ATR ${value.toFixed(4)} (${atrPercent.toFixed(2)}% of price) — low volatility`);
  else s = sig("HOLD", `ATR ${value.toFixed(4)} (${atrPercent.toFixed(2)}% of price) — moderate volatility`);
  return { value, signal: s };
}

export interface MomentumResult {
  value: number; signal: Sig;
}

function computeMomentum(closes: number[], period = 14): MomentumResult {
  if (closes.length < period + 1) return { value: 0, signal: sig("HOLD", "Not enough data for Momentum") };
  const value = last(closes) - closes[closes.length - period - 1]!;
  const prevValue = closes[closes.length - 2]! - closes[closes.length - period - 2]!;
  let s: Sig;
  if (value > 0 && prevValue <= 0) s = sig("BUY", `Momentum crossed above zero (${value.toFixed(4)})`);
  else if (value < 0 && prevValue >= 0) s = sig("SELL", `Momentum crossed below zero (${value.toFixed(4)})`);
  else if (value > 0) s = sig("BUY", `Momentum positive (${value.toFixed(4)})`);
  else if (value < 0) s = sig("SELL", `Momentum negative (${value.toFixed(4)})`);
  else s = sig("HOLD", `Momentum near zero`);
  return { value, signal: s };
}

export interface RSIResult {
  value: number; signal: Sig;
}

function computeRSI(closes: number[]): RSIResult {
  const values = RSI.calculate({ values: closes, period: 14 });
  const value = last(values);
  let s: Sig;
  if (value < 30) s = sig("BUY", `RSI ${value.toFixed(2)} — oversold (< 30)`);
  else if (value > 70) s = sig("SELL", `RSI ${value.toFixed(2)} — overbought (> 70)`);
  else s = sig("HOLD", `RSI ${value.toFixed(2)} — neutral (30–70)`);
  return { value, signal: s };
}

export interface ROCResult {
  value: number; signal: Sig;
}

function computeROC(closes: number[]): ROCResult {
  const results = ROC.calculate({ values: closes, period: 14 });
  const value = last(results);
  const prevVal = prev(results) ?? 0;
  let s: Sig;
  if (value > 0 && prevVal <= 0) s = sig("BUY", `ROC crossed above zero (+${value.toFixed(2)}%) — bullish`);
  else if (value < 0 && prevVal >= 0) s = sig("SELL", `ROC crossed below zero (${value.toFixed(2)}%) — bearish`);
  else if (value > 5) s = sig("BUY", `ROC +${value.toFixed(2)}% — strong upward momentum`);
  else if (value < -5) s = sig("SELL", `ROC ${value.toFixed(2)}% — strong downward momentum`);
  else s = sig("HOLD", `ROC ${value.toFixed(2)}% — moderate`);
  return { value, signal: s };
}

export interface MACDResult {
  macd: number; signalLine: number; histogram: number; signal: Sig;
}

function computeMACD(closes: number[]): MACDResult {
  const results = MACD.calculate({
    values: closes, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9,
    SimpleMAOscillator: false, SimpleMASignal: false,
  });
  const r = last(results);
  const macd = r.MACD ?? 0;
  const signalLine = r.signal ?? 0;
  const histogram = r.histogram ?? 0;
  const prevR = prev(results);
  const prevHist = prevR?.histogram ?? 0;
  let s: Sig;
  if (histogram > 0 && prevHist <= 0) s = sig("BUY", "MACD histogram crossed above zero (bullish crossover)");
  else if (histogram < 0 && prevHist >= 0) s = sig("SELL", "MACD histogram crossed below zero (bearish crossover)");
  else if (macd > signalLine && histogram > 0) s = sig("BUY", `MACD(${macd.toFixed(4)}) above signal — positive momentum`);
  else if (macd < signalLine && histogram < 0) s = sig("SELL", `MACD(${macd.toFixed(4)}) below signal — negative momentum`);
  else s = sig("HOLD", `MACD histogram(${histogram.toFixed(4)}) near zero`);
  return { macd, signalLine, histogram, signal: s };
}

export interface BollingerResult {
  upper: number; middle: number; lower: number; percentB: number; bandwidth: number; signal: Sig;
}

function computeBollinger(closes: number[]): BollingerResult {
  const results = BollingerBands.calculate({ values: closes, period: 20, stdDev: 2 });
  const r = last(results);
  const price = last(closes);
  const bw = r.upper - r.lower;
  const percentB = bw === 0 ? 0.5 : (price - r.lower) / bw;
  const bandwidth = (bw / r.middle) * 100;
  let s: Sig;
  if (price <= r.lower || percentB < 0.2) s = sig("BUY", `Price near lower BB (%B=${(percentB * 100).toFixed(1)}%)`);
  else if (price >= r.upper || percentB > 0.8) s = sig("SELL", `Price near upper BB (%B=${(percentB * 100).toFixed(1)}%)`);
  else s = sig("HOLD", `Price within Bollinger Bands (%B=${(percentB * 100).toFixed(1)}%)`);
  return { upper: r.upper, middle: r.middle, lower: r.lower, percentB, bandwidth, signal: s };
}

export interface StochasticResult {
  k: number; d: number; signal: Sig;
}

function computeStochastic(highs: number[], lows: number[], closes: number[]): StochasticResult {
  const results = Stochastic.calculate({ high: highs, low: lows, close: closes, period: 14, signalPeriod: 3 });
  const r = last(results);
  const k = r.k; const d = r.d;
  let s: Sig;
  if (k < 20 && d < 20 && k > d) s = sig("BUY", `Stochastic oversold: K(${k.toFixed(2)}) crossed above D(${d.toFixed(2)}) < 20`);
  else if (k > 80 && d > 80 && k < d) s = sig("SELL", `Stochastic overbought: K(${k.toFixed(2)}) crossed below D(${d.toFixed(2)}) > 80`);
  else if (k < 20) s = sig("BUY", `Stochastic K(${k.toFixed(2)}) oversold`);
  else if (k > 80) s = sig("SELL", `Stochastic K(${k.toFixed(2)}) overbought`);
  else s = sig("HOLD", `Stochastic K(${k.toFixed(2)}) D(${d.toFixed(2)}) — neutral`);
  return { k, d, signal: s };
}

export interface SchaffResult {
  value: number; signal: Sig;
}

function computeSchaffTrendCycle(closes: number[]): SchaffResult {
  // MACD line = EMA(23) - EMA(50)
  const fastEma = ema(closes, 23);
  const slowEma = ema(closes, 50);
  const len = Math.min(fastEma.length, slowEma.length);
  if (len < 30) return { value: 50, signal: sig("HOLD", "Not enough data for STC") };
  const macdLine: number[] = [];
  for (let i = 0; i < len; i++) {
    macdLine.push(fastEma[fastEma.length - len + i]! - slowEma[slowEma.length - len + i]!);
  }
  // Stochastic of MACD (period 10)
  function stochOf(series: number[], period: number): number[] {
    const result: number[] = [];
    for (let i = period - 1; i < series.length; i++) {
      const slice = series.slice(i - period + 1, i + 1);
      const hi = Math.max(...slice); const lo = Math.min(...slice);
      result.push(hi === lo ? 0 : ((series[i]! - lo) / (hi - lo)) * 100);
    }
    return result;
  }
  const stc1 = stochOf(macdLine, 10);
  // EMA(3) smoothing
  const stc1_smooth = ema(stc1, 3);
  const stc2 = stochOf(stc1_smooth, 10);
  const stc2_smooth = ema(stc2, 3);
  if (!stc2_smooth.length) return { value: 50, signal: sig("HOLD", "STC computation incomplete") };
  const value = last(stc2_smooth);
  let s: Sig;
  if (value < 25) s = sig("BUY", `STC ${value.toFixed(2)} — oversold (< 25)`);
  else if (value > 75) s = sig("SELL", `STC ${value.toFixed(2)} — overbought (> 75)`);
  else s = sig("HOLD", `STC ${value.toFixed(2)} — neutral`);
  return { value, signal: s };
}

export interface VortexResult {
  viPlus: number; viMinus: number; signal: Sig;
}

function computeVortex(highs: number[], lows: number[], closes: number[], period = 14): VortexResult {
  const trVals = TrueRange.calculate({ high: highs, low: lows, close: closes });
  const n = Math.min(highs.length - 1, trVals.length);
  if (n < period) return { viPlus: 1, viMinus: 1, signal: sig("HOLD", "Not enough data for Vortex") };
  let vmPlus = 0, vmMinus = 0, trSum = 0;
  for (let i = n - period; i < n; i++) {
    vmPlus += Math.abs(highs[i + 1]! - lows[i]!);
    vmMinus += Math.abs(lows[i + 1]! - highs[i]!);
    trSum += trVals[i]!;
  }
  const viPlus = trSum === 0 ? 1 : vmPlus / trSum;
  const viMinus = trSum === 0 ? 1 : vmMinus / trSum;
  let s: Sig;
  if (viPlus > viMinus && viPlus > 1.1) s = sig("BUY", `VI+ (${viPlus.toFixed(3)}) > VI- (${viMinus.toFixed(3)}) — bullish`);
  else if (viMinus > viPlus && viMinus > 1.1) s = sig("SELL", `VI- (${viMinus.toFixed(3)}) > VI+ (${viPlus.toFixed(3)}) — bearish`);
  else s = sig("HOLD", `Vortex balanced — VI+(${viPlus.toFixed(3)}) VI-(${viMinus.toFixed(3)})`);
  return { viPlus, viMinus, signal: s };
}

export interface VolumeOscillatorResult {
  value: number; signal: Sig;
}

function computeVolumeOscillator(volumes: number[]): VolumeOscillatorResult {
  if (volumes.length < 10) return { value: 0, signal: sig("HOLD", "Not enough data for Volume Oscillator") };
  const fastEmaVol = ema(volumes, 5);
  const slowEmaVol = ema(volumes, 10);
  const len = Math.min(fastEmaVol.length, slowEmaVol.length);
  const fast = fastEmaVol[fastEmaVol.length - 1]!;
  const slow = slowEmaVol[slowEmaVol.length - 1]!;
  const value = slow === 0 ? 0 : ((fast - slow) / slow) * 100;
  const prevFast = fastEmaVol[fastEmaVol.length - 2]!;
  const prevSlow = slowEmaVol[slowEmaVol.length - 2]!;
  const prevValue = prevSlow === 0 ? 0 : ((prevFast - prevSlow) / prevSlow) * 100;
  let s: Sig;
  if (value > 0 && prevValue <= 0) s = sig("BUY", `Volume Oscillator crossed positive (+${value.toFixed(2)}%) — rising volume`);
  else if (value < 0 && prevValue >= 0) s = sig("SELL", `Volume Oscillator crossed negative (${value.toFixed(2)}%) — falling volume`);
  else if (value > 5) s = sig("BUY", `Volume Oscillator +${value.toFixed(2)}% — strong buying volume`);
  else if (value < -5) s = sig("SELL", `Volume Oscillator ${value.toFixed(2)}% — strong selling volume`);
  else s = sig("HOLD", `Volume Oscillator ${value.toFixed(2)}% — balanced`);
  return { value, signal: s };
}

export interface WilliamsRResult {
  value: number; signal: Sig;
}

function computeWilliamsR(highs: number[], lows: number[], closes: number[]): WilliamsRResult {
  const results = WilliamsR.calculate({ high: highs, low: lows, close: closes, period: 14 });
  const value = last(results);
  let s: Sig;
  if (value < -80) s = sig("BUY", `Williams %R (${value.toFixed(2)}) — oversold (< -80)`);
  else if (value > -20) s = sig("SELL", `Williams %R (${value.toFixed(2)}) — overbought (> -20)`);
  else s = sig("HOLD", `Williams %R (${value.toFixed(2)}) — neutral`);
  return { value, signal: s };
}

export interface WeisWavesResult {
  wave: number; direction: "up" | "down"; signal: Sig;
}

function computeWeisWaves(closes: number[], volumes: number[]): WeisWavesResult {
  let direction: "up" | "down" = closes[1]! >= closes[0]! ? "up" : "down";
  let wave = volumes[0]!;
  for (let i = 1; i < closes.length; i++) {
    const currentDir: "up" | "down" = closes[i]! >= closes[i - 1]! ? "up" : "down";
    if (currentDir === direction) {
      wave += volumes[i]!;
    } else {
      wave = volumes[i]!;
      direction = currentDir;
    }
  }
  const s = direction === "up"
    ? sig("BUY", `Weis Wave: cumulative up volume ${(wave / 1_000_000).toFixed(2)}M — buying pressure`)
    : sig("SELL", `Weis Wave: cumulative down volume ${(wave / 1_000_000).toFixed(2)}M — selling pressure`);
  return { wave, direction, signal: s };
}

// ─── COMPOSITE SIGNAL ───────────────────────────────────────────────────────

export interface AllIndicatorsOutput {
  trend: {
    alligator: AlligatorResult;
    bollingerBands: BollingerResult;
    envelopes: EnvelopesResult;
    fractal: FractalResult;
    ichimoku: IchimokuResult;
    keltnerChannel: KeltnerResult;
    donchianChannel: DonchianResult;
    supertrend: SupertrendResult;
    movingAverages: MovingAveragesResult;
    parabolicSAR: PSARResult;
    zigZag: ZigZagResult;
  };
  oscillators: {
    adx: ADXResult;
    aroon: AroonResult;
    awesomeOscillator: AwesomeOscillatorResult;
    bearsPower: PowerResult;
    bullsPower: PowerResult;
    cci: CCIResult;
    demarker: DemarkerResult;
    atr: ATRResult;
    macd: MACDResult;
    momentum: MomentumResult;
    rsi: RSIResult;
    rateOfChange: ROCResult;
    stochastic: StochasticResult;
    schaffTrendCycle: SchaffResult;
    vortex: VortexResult;
    volumeOscillator: VolumeOscillatorResult;
    williamsR: WilliamsRResult;
    weisWaves: WeisWavesResult;
  };
}

export interface CompositeSignal {
  action: SignalAction;
  confidence: "LOW" | "MEDIUM" | "HIGH";
  votes: { buy: number; sell: number; hold: number };
  totalIndicators: number;
  summary: string;
}

function extractAllSignals(ind: AllIndicatorsOutput): SignalAction[] {
  return [
    ind.trend.alligator.signal.signal,
    ind.trend.bollingerBands.signal.signal,
    ind.trend.envelopes.signal.signal,
    ind.trend.fractal.signal.signal,
    ind.trend.ichimoku.signal.signal,
    ind.trend.keltnerChannel.signal.signal,
    ind.trend.donchianChannel.signal.signal,
    ind.trend.supertrend.signal.signal,
    ind.trend.movingAverages.signal.signal,
    ind.trend.parabolicSAR.signal.signal,
    ind.trend.zigZag.signal.signal,
    ind.oscillators.adx.signal.signal,
    ind.oscillators.aroon.signal.signal,
    ind.oscillators.awesomeOscillator.signal.signal,
    ind.oscillators.bearsPower.signal.signal,
    ind.oscillators.bullsPower.signal.signal,
    ind.oscillators.cci.signal.signal,
    ind.oscillators.demarker.signal.signal,
    ind.oscillators.macd.signal.signal,
    ind.oscillators.momentum.signal.signal,
    ind.oscillators.rsi.signal.signal,
    ind.oscillators.rateOfChange.signal.signal,
    ind.oscillators.stochastic.signal.signal,
    ind.oscillators.schaffTrendCycle.signal.signal,
    ind.oscillators.vortex.signal.signal,
    ind.oscillators.volumeOscillator.signal.signal,
    ind.oscillators.williamsR.signal.signal,
    ind.oscillators.weisWaves.signal.signal,
  ];
}

export function computeAllIndicators(klines: Kline[]): AllIndicatorsOutput {
  const closes = klines.map((k) => k.close);
  const highs = klines.map((k) => k.high);
  const lows = klines.map((k) => k.low);
  const volumes = klines.map((k) => k.volume);
  const powers = computeBearsBullsPower(highs, lows, closes);
  return {
    trend: {
      alligator: computeAlligator(closes),
      bollingerBands: computeBollinger(closes),
      envelopes: computeEnvelopes(closes),
      fractal: computeFractal(highs, lows),
      ichimoku: computeIchimoku(highs, lows, closes),
      keltnerChannel: computeKeltner(highs, lows, closes),
      donchianChannel: computeDonchian(highs, lows, closes),
      supertrend: computeSupertrend(highs, lows, closes),
      movingAverages: computeMovingAverages(closes),
      parabolicSAR: computePSAR(highs, lows),
      zigZag: computeZigZag(highs, lows),
    },
    oscillators: {
      adx: computeADX(highs, lows, closes),
      aroon: computeAroon(highs, lows),
      awesomeOscillator: computeAwesomeOscillator(highs, lows),
      bearsPower: powers.bears,
      bullsPower: powers.bulls,
      cci: computeCCI(highs, lows, closes),
      demarker: computeDemarker(highs, lows),
      atr: computeATR(highs, lows, closes),
      macd: computeMACD(closes),
      momentum: computeMomentum(closes),
      rsi: computeRSI(closes),
      rateOfChange: computeROC(closes),
      stochastic: computeStochastic(highs, lows, closes),
      schaffTrendCycle: computeSchaffTrendCycle(closes),
      vortex: computeVortex(highs, lows, closes),
      volumeOscillator: computeVolumeOscillator(volumes),
      williamsR: computeWilliamsR(highs, lows, closes),
      weisWaves: computeWeisWaves(closes, volumes),
    },
  };
}

export function computeCompositeFromAll(ind: AllIndicatorsOutput): CompositeSignal {
  const actions = extractAllSignals(ind);
  const totalIndicators = actions.length;
  const votes = { buy: 0, sell: 0, hold: 0 };
  for (const a of actions) {
    if (a === "BUY") votes.buy++;
    else if (a === "SELL") votes.sell++;
    else votes.hold++;
  }
  const max = Math.max(votes.buy, votes.sell, votes.hold);
  const ratio = max / totalIndicators;
  const confidence: "LOW" | "MEDIUM" | "HIGH" = ratio >= 0.7 ? "HIGH" : ratio >= 0.5 ? "MEDIUM" : "LOW";
  const action: SignalAction = votes.buy >= votes.sell && votes.buy >= votes.hold ? "BUY"
    : votes.sell >= votes.buy && votes.sell >= votes.hold ? "SELL"
    : "HOLD";
  const summary = `${action} (${confidence} confidence) — ${votes.buy}/${totalIndicators} BUY, ${votes.sell}/${totalIndicators} SELL, ${votes.hold}/${totalIndicators} HOLD across ${totalIndicators} indicators.`;
  return { action, confidence, votes, totalIndicators, summary };
}
