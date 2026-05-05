import React, { useState } from "react";
import {
  useListSymbols,
  useGetAnalysis,
  getGetAnalysisQueryKey,
  type GetAnalysisInterval,
  type FullAnalysis,
  type Sig,
} from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  RefreshCcw, AlertCircle, Activity, Clock,
  TrendingUp, TrendingDown, Minus, BarChart3, Globe,
} from "lucide-react";
import { format } from "date-fns";
import ForexPairs from "./ForexPairs";

const INTERVALS: GetAnalysisInterval[] = ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"];

// ── Signal helpers ────────────────────────────────────────────────────────────
function signalBg(s?: string) {
  if (s === "BUY") return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
  if (s === "SELL") return "bg-red-500/15 text-red-400 border-red-500/30";
  return "bg-amber-500/15 text-amber-400 border-amber-500/30";
}

function SignalBadge({ sig }: { sig: Sig }) {
  return (
    <Badge variant="outline" className={`text-[10px] font-bold tracking-widest px-2 py-0 h-5 ${signalBg(sig.signal)}`}>
      {sig.signal}
    </Badge>
  );
}

function SignalIcon({ s }: { s?: string }) {
  if (s === "BUY") return <TrendingUp className="w-3 h-3 text-emerald-400" />;
  if (s === "SELL") return <TrendingDown className="w-3 h-3 text-red-400" />;
  return <Minus className="w-3 h-3 text-amber-400" />;
}

function fmt(n: number, digits = 4) {
  if (Math.abs(n) >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (Math.abs(n) >= 1) return n.toFixed(Math.min(digits, 4));
  return n.toFixed(digits);
}

// ── Reusable indicator card ───────────────────────────────────────────────────
interface IndicatorCardProps { name: string; sig: Sig; children: React.ReactNode }
function IndicatorCard({ name, sig, children }: IndicatorCardProps) {
  return (
    <Card className="bg-card border-border hover:border-border/80 transition-colors">
      <CardHeader className="pb-2 pt-3 px-4">
        <CardTitle className="text-[10px] tracking-widest text-muted-foreground flex justify-between items-center">
          <span>{name}</span>
          <SignalBadge sig={sig} />
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-3 space-y-2">
        {children}
        <p className="text-[10px] text-muted-foreground leading-tight border-t border-border/40 pt-2">{sig.reason}</p>
      </CardContent>
    </Card>
  );
}

function Row({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-[10px] text-muted-foreground">{label}</span>
      <span className={`text-xs font-bold tabular-nums ${accent ?? "text-foreground"}`}>{value}</span>
    </div>
  );
}

function GaugeBar({ value, min = 0, max = 100, lowThreshold, highThreshold, color }: {
  value: number; min?: number; max?: number; lowThreshold?: number; highThreshold?: number; color?: string;
}) {
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  const barColor = color ?? (value <= (lowThreshold ?? 30) ? "bg-emerald-500" : value >= (highThreshold ?? 70) ? "bg-red-500" : "bg-amber-500");
  return (
    <div className="relative h-1.5 bg-secondary rounded-full overflow-hidden">
      {lowThreshold !== undefined && (
        <div className="absolute top-0 bottom-0 z-10 w-px bg-border/60" style={{ left: `${((lowThreshold - min) / (max - min)) * 100}%` }} />
      )}
      {highThreshold !== undefined && (
        <div className="absolute top-0 bottom-0 z-10 w-px bg-border/60" style={{ left: `${((highThreshold - min) / (max - min)) * 100}%` }} />
      )}
      <div className={`h-full transition-all duration-500 ${barColor}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

// ── Trend cards ────────────────────────────────────────────────────────────────
function TrendCards({ trend }: { trend: FullAnalysis["trend"] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
      <IndicatorCard name="ALLIGATOR" sig={trend.alligator.signal}>
        <Row label="JAW (13)" value={fmt(trend.alligator.jaw)} />
        <Row label="TEETH (8)" value={fmt(trend.alligator.teeth)} />
        <Row label="LIPS (5)" value={fmt(trend.alligator.lips)} />
      </IndicatorCard>
      <IndicatorCard name="BOLLINGER BANDS" sig={trend.bollingerBands.signal}>
        <Row label="UPPER" value={fmt(trend.bollingerBands.upper)} />
        <Row label="MIDDLE" value={fmt(trend.bollingerBands.middle)} />
        <Row label="LOWER" value={fmt(trend.bollingerBands.lower)} />
        <GaugeBar value={trend.bollingerBands.percentB * 100} min={0} max={100} lowThreshold={20} highThreshold={80} />
        <Row label="%B" value={`${(trend.bollingerBands.percentB * 100).toFixed(1)}%`} />
      </IndicatorCard>
      <IndicatorCard name="ENVELOPES" sig={trend.envelopes.signal}>
        <Row label="UPPER" value={fmt(trend.envelopes.upper)} />
        <Row label="MIDDLE" value={fmt(trend.envelopes.middle)} />
        <Row label="LOWER" value={fmt(trend.envelopes.lower)} />
        <Row label="FACTOR" value={`±${(trend.envelopes.factor * 100).toFixed(1)}%`} />
      </IndicatorCard>
      <IndicatorCard name="FRACTAL" sig={trend.fractal.signal}>
        <Row label="BULLISH" value={trend.fractal.bullish ? "YES ↑" : "NO"} accent={trend.fractal.bullish ? "text-emerald-400" : undefined} />
        <Row label="BEARISH" value={trend.fractal.bearish ? "YES ↓" : "NO"} accent={trend.fractal.bearish ? "text-red-400" : undefined} />
      </IndicatorCard>
      <IndicatorCard name="ICHIMOKU CLOUD" sig={trend.ichimoku.signal}>
        <Row label="TENKAN" value={fmt(trend.ichimoku.tenkan)} />
        <Row label="KIJUN" value={fmt(trend.ichimoku.kijun)} />
        <Row label="SENKOU A" value={fmt(trend.ichimoku.senkouA)} />
        <Row label="SENKOU B" value={fmt(trend.ichimoku.senkouB)} />
        <Row label="CLOUD" value={trend.ichimoku.cloudColor.toUpperCase()} accent={trend.ichimoku.cloudColor === "bullish" ? "text-emerald-400" : "text-red-400"} />
      </IndicatorCard>
      <IndicatorCard name="KELTNER CHANNEL" sig={trend.keltnerChannel.signal}>
        <Row label="UPPER" value={fmt(trend.keltnerChannel.upper)} />
        <Row label="MIDDLE" value={fmt(trend.keltnerChannel.middle)} />
        <Row label="LOWER" value={fmt(trend.keltnerChannel.lower)} />
      </IndicatorCard>
      <IndicatorCard name="DONCHIAN CHANNEL" sig={trend.donchianChannel.signal}>
        <Row label="UPPER" value={fmt(trend.donchianChannel.upper)} />
        <Row label="MIDDLE" value={fmt(trend.donchianChannel.middle)} />
        <Row label="LOWER" value={fmt(trend.donchianChannel.lower)} />
      </IndicatorCard>
      <IndicatorCard name="SUPERTREND" sig={trend.supertrend.signal}>
        <Row label="VALUE" value={fmt(trend.supertrend.value)} />
        <Row label="DIRECTION" value={trend.supertrend.direction.toUpperCase()} accent={trend.supertrend.direction === "up" ? "text-emerald-400" : "text-red-400"} />
      </IndicatorCard>
      <IndicatorCard name="MOVING AVERAGES" sig={trend.movingAverages.signal}>
        <Row label="SMA 20" value={fmt(trend.movingAverages.sma20)} />
        <Row label="SMA 50" value={fmt(trend.movingAverages.sma50)} />
        <Row label="EMA 20" value={fmt(trend.movingAverages.ema20)} />
        <Row label="EMA 50" value={fmt(trend.movingAverages.ema50)} />
        <Row label="WMA 20" value={fmt(trend.movingAverages.wma20)} />
      </IndicatorCard>
      <IndicatorCard name="PARABOLIC SAR" sig={trend.parabolicSAR.signal}>
        <Row label="VALUE" value={fmt(trend.parabolicSAR.value)} />
        <Row label="TREND" value={trend.parabolicSAR.trend.toUpperCase()} accent={trend.parabolicSAR.trend === "up" ? "text-emerald-400" : "text-red-400"} />
      </IndicatorCard>
      <IndicatorCard name="ZIG ZAG" sig={trend.zigZag.signal}>
        <Row label="LAST PIVOT" value={fmt(trend.zigZag.lastPivot)} />
        <Row label="TYPE" value={trend.zigZag.pivotType.toUpperCase()} accent={trend.zigZag.pivotType === "low" ? "text-emerald-400" : "text-red-400"} />
        <Row label="CHANGE" value={`${trend.zigZag.percentChange.toFixed(2)}%`} />
      </IndicatorCard>
    </div>
  );
}

// ── Oscillator cards ──────────────────────────────────────────────────────────
function OscillatorCards({ osc }: { osc: FullAnalysis["oscillators"] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
      <IndicatorCard name="ADX" sig={osc.adx.signal}>
        <Row label="ADX" value={osc.adx.adx.toFixed(2)} />
        <GaugeBar value={osc.adx.adx} min={0} max={60} color="bg-primary" />
        <Row label="+DI" value={osc.adx.plusDI.toFixed(2)} accent="text-emerald-400" />
        <Row label="-DI" value={osc.adx.minusDI.toFixed(2)} accent="text-red-400" />
      </IndicatorCard>
      <IndicatorCard name="AROON" sig={osc.aroon.signal}>
        <Row label="UP" value={osc.aroon.up.toFixed(1)} accent="text-emerald-400" />
        <GaugeBar value={osc.aroon.up} lowThreshold={30} highThreshold={70} color="bg-emerald-500" />
        <Row label="DOWN" value={osc.aroon.down.toFixed(1)} accent="text-red-400" />
        <GaugeBar value={osc.aroon.down} lowThreshold={30} highThreshold={70} color="bg-red-500" />
        <Row label="OSC" value={osc.aroon.oscillator.toFixed(1)} accent={osc.aroon.oscillator > 0 ? "text-emerald-400" : "text-red-400"} />
      </IndicatorCard>
      <IndicatorCard name="AWESOME OSCILLATOR" sig={osc.awesomeOscillator.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.awesomeOscillator.value > 0 ? "text-emerald-400" : "text-red-400"}>
            {osc.awesomeOscillator.value > 0 ? "+" : ""}{fmt(osc.awesomeOscillator.value)}
          </span>
        </div>
      </IndicatorCard>
      <IndicatorCard name="BEARS / BULLS POWER" sig={osc.bearsPower.signal.signal === "SELL" ? osc.bearsPower.signal : osc.bullsPower.signal}>
        <Row label="BEARS" value={fmt(osc.bearsPower.value)} accent={osc.bearsPower.value < 0 ? "text-red-400" : "text-emerald-400"} />
        <Row label="BULLS" value={fmt(osc.bullsPower.value)} accent={osc.bullsPower.value > 0 ? "text-emerald-400" : "text-red-400"} />
      </IndicatorCard>
      <IndicatorCard name="CCI" sig={osc.cci.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.cci.value > 100 ? "text-red-400" : osc.cci.value < -100 ? "text-emerald-400" : "text-foreground"}>
            {osc.cci.value.toFixed(2)}
          </span>
        </div>
        <GaugeBar value={osc.cci.value} min={-200} max={200} lowThreshold={-100} highThreshold={100} />
      </IndicatorCard>
      <IndicatorCard name="DEMARKER" sig={osc.demarker.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.demarker.value < 0.3 ? "text-emerald-400" : osc.demarker.value > 0.7 ? "text-red-400" : "text-foreground"}>
            {osc.demarker.value.toFixed(3)}
          </span>
        </div>
        <GaugeBar value={osc.demarker.value * 100} lowThreshold={30} highThreshold={70} />
      </IndicatorCard>
      <IndicatorCard name="ATR (14)" sig={osc.atr.signal}>
        <Row label="VALUE" value={fmt(osc.atr.value)} />
      </IndicatorCard>
      <IndicatorCard name="MACD" sig={osc.macd.signal}>
        <Row label="MACD" value={fmt(osc.macd.macd)} />
        <Row label="SIGNAL" value={fmt(osc.macd.signalLine)} />
        <Row label="HISTOGRAM" value={(osc.macd.histogram > 0 ? "+" : "") + fmt(osc.macd.histogram)} accent={osc.macd.histogram > 0 ? "text-emerald-400" : "text-red-400"} />
      </IndicatorCard>
      <IndicatorCard name="MOMENTUM" sig={osc.momentum.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.momentum.value > 0 ? "text-emerald-400" : osc.momentum.value < 0 ? "text-red-400" : "text-foreground"}>
            {osc.momentum.value > 0 ? "+" : ""}{fmt(osc.momentum.value)}
          </span>
        </div>
      </IndicatorCard>
      <IndicatorCard name="RSI (14)" sig={osc.rsi.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.rsi.value < 30 ? "text-emerald-400" : osc.rsi.value > 70 ? "text-red-400" : "text-foreground"}>
            {osc.rsi.value.toFixed(2)}
          </span>
        </div>
        <GaugeBar value={osc.rsi.value} lowThreshold={30} highThreshold={70} />
        <div className="flex justify-between text-[9px] text-muted-foreground"><span>0</span><span>30</span><span>70</span><span>100</span></div>
      </IndicatorCard>
      <IndicatorCard name="RATE OF CHANGE" sig={osc.rateOfChange.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.rateOfChange.value > 0 ? "text-emerald-400" : "text-red-400"}>
            {osc.rateOfChange.value > 0 ? "+" : ""}{osc.rateOfChange.value.toFixed(2)}%
          </span>
        </div>
      </IndicatorCard>
      <IndicatorCard name="STOCHASTIC" sig={osc.stochastic.signal}>
        <Row label="%K" value={osc.stochastic.k.toFixed(2)} />
        <GaugeBar value={osc.stochastic.k} lowThreshold={20} highThreshold={80} />
        <Row label="%D" value={osc.stochastic.d.toFixed(2)} />
        <GaugeBar value={osc.stochastic.d} lowThreshold={20} highThreshold={80} />
      </IndicatorCard>
      <IndicatorCard name="SCHAFF TREND CYCLE" sig={osc.schaffTrendCycle.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.schaffTrendCycle.value < 25 ? "text-emerald-400" : osc.schaffTrendCycle.value > 75 ? "text-red-400" : "text-foreground"}>
            {osc.schaffTrendCycle.value.toFixed(2)}
          </span>
        </div>
        <GaugeBar value={osc.schaffTrendCycle.value} lowThreshold={25} highThreshold={75} />
      </IndicatorCard>
      <IndicatorCard name="VORTEX" sig={osc.vortex.signal}>
        <Row label="VI+" value={osc.vortex.viPlus.toFixed(3)} accent="text-emerald-400" />
        <Row label="VI-" value={osc.vortex.viMinus.toFixed(3)} accent="text-red-400" />
      </IndicatorCard>
      <IndicatorCard name="VOLUME OSCILLATOR" sig={osc.volumeOscillator.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.volumeOscillator.value > 0 ? "text-emerald-400" : "text-red-400"}>
            {osc.volumeOscillator.value > 0 ? "+" : ""}{osc.volumeOscillator.value.toFixed(2)}%
          </span>
        </div>
      </IndicatorCard>
      <IndicatorCard name="WILLIAMS %R" sig={osc.williamsR.signal}>
        <div className="text-2xl font-bold tabular-nums">
          <span className={osc.williamsR.value < -80 ? "text-emerald-400" : osc.williamsR.value > -20 ? "text-red-400" : "text-foreground"}>
            {osc.williamsR.value.toFixed(2)}
          </span>
        </div>
        <GaugeBar value={osc.williamsR.value} min={-100} max={0} lowThreshold={-80} highThreshold={-20} />
      </IndicatorCard>
      <IndicatorCard name="WEIS WAVES" sig={osc.weisWaves.signal}>
        <Row label="DIRECTION" value={osc.weisWaves.direction.toUpperCase()} accent={osc.weisWaves.direction === "up" ? "text-emerald-400" : "text-red-400"} />
        <Row label="WAVE VOL" value={`${(osc.weisWaves.wave / 1_000_000).toFixed(2)}M`} />
      </IndicatorCard>
    </div>
  );
}

// ── Vote meter ────────────────────────────────────────────────────────────────
function VoteMeter({ buy, sell, hold, total }: { buy: number; sell: number; hold: number; total: number }) {
  const buyPct = (buy / total) * 100;
  const holdPct = (hold / total) * 100;
  const sellPct = (sell / total) * 100;
  return (
    <div className="space-y-2">
      <div className="flex h-2 rounded-full overflow-hidden gap-px">
        <div className="bg-emerald-500 transition-all duration-700" style={{ width: `${buyPct}%` }} />
        <div className="bg-amber-500 transition-all duration-700" style={{ width: `${holdPct}%` }} />
        <div className="bg-red-500 transition-all duration-700" style={{ width: `${sellPct}%` }} />
      </div>
      <div className="flex justify-between text-[10px] font-bold">
        <span className="text-emerald-400">{buy} BUY ({buyPct.toFixed(0)}%)</span>
        <span className="text-amber-400">{hold} HOLD ({holdPct.toFixed(0)}%)</span>
        <span className="text-red-400">{sell} SELL ({sellPct.toFixed(0)}%)</span>
      </div>
    </div>
  );
}

// ── Crypto Analysis panel ─────────────────────────────────────────────────────
function CryptoAnalysis() {
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [interval, setInterval] = useState<GetAnalysisInterval>("1h");

  const { data: symbolsData, isLoading: isLoadingSymbols } = useListSymbols();
  const { data: analysis, isLoading, isFetching, refetch, error } = useGetAnalysis(symbol, { interval }, {
    query: {
      enabled: !!symbol,
      queryKey: getGetAnalysisQueryKey(symbol, { interval }),
      refetchInterval: 60_000,
    },
  });

  const action = analysis?.summary.action;

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap gap-2 items-center">
        <Select value={symbol} onValueChange={setSymbol} disabled={isLoadingSymbols}>
          <SelectTrigger className="w-[140px] h-8 text-xs font-bold bg-card border-border">
            <SelectValue placeholder="Symbol" />
          </SelectTrigger>
          <SelectContent>
            {symbolsData?.symbols.map((s) => (
              <SelectItem key={s.symbol} value={s.symbol} className="font-mono text-xs">{s.symbol}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={interval} onValueChange={(v) => setInterval(v as GetAnalysisInterval)}>
          <SelectTrigger className="w-[90px] h-8 text-xs font-bold bg-card border-border">
            <SelectValue placeholder="TF" />
          </SelectTrigger>
          <SelectContent>
            {INTERVALS.map((tf) => (
              <SelectItem key={tf} value={tf} className="font-mono text-xs">{tf}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" className="h-8 text-xs px-3" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCcw className={`w-3 h-3 mr-1.5 ${isFetching ? "animate-spin" : ""}`} />
          {isFetching ? "LOADING" : "REFRESH"}
        </Button>
        {analysis?.timestamp && (
          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <Clock className="w-3 h-3" />
            {format(new Date(analysis.timestamp), "HH:mm:ss")}
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-3 p-4 bg-destructive/10 border border-destructive/30 rounded-md text-destructive text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Failed to fetch analysis: {error.message}</span>
        </div>
      )}

      {isLoading && !analysis && (
        <div className="h-[300px] flex items-center justify-center border border-border rounded-lg bg-card/40">
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <Activity className="w-8 h-8 animate-pulse" />
            <span className="text-xs tracking-widest">COMPUTING 29 INDICATORS…</span>
          </div>
        </div>
      )}

      {analysis && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <Card className="md:col-span-3 bg-card border-border">
              <CardContent className="p-4 space-y-1">
                <div className="text-[10px] tracking-widest text-muted-foreground">{symbol}</div>
                <div className="text-3xl font-bold tracking-tighter tabular-nums">
                  ${analysis.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="text-[10px] text-muted-foreground">{interval.toUpperCase()} CHART</div>
              </CardContent>
            </Card>
            <Card className="md:col-span-9 bg-card border-border">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    <div className={`text-3xl font-bold tracking-widest flex items-center gap-2 ${
                      action === "BUY" ? "text-emerald-400" : action === "SELL" ? "text-red-400" : "text-amber-400"
                    }`}>
                      <SignalIcon s={action} />
                      {action}
                    </div>
                    <Badge variant="outline" className={`text-xs font-bold ${
                      analysis.summary.confidence === "HIGH" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" :
                      analysis.summary.confidence === "MEDIUM" ? "bg-amber-500/10 text-amber-400 border-amber-500/30" :
                      "bg-red-500/10 text-red-400 border-red-500/30"
                    }`}>
                      {analysis.summary.confidence}
                    </Badge>
                  </div>
                  <span className="text-[10px] text-muted-foreground tracking-widest">{analysis.summary.totalIndicators} INDICATORS</span>
                </div>
                <VoteMeter buy={analysis.summary.votes.buy} hold={analysis.summary.votes.hold} sell={analysis.summary.votes.sell} total={analysis.summary.totalIndicators} />
                <p className="text-[10px] text-muted-foreground leading-relaxed">{analysis.summary.summary}</p>
              </CardContent>
            </Card>
          </div>

          <Tabs defaultValue="trend" className="space-y-4">
            <TabsList className="bg-card border border-border h-9 p-0.5">
              <TabsTrigger value="trend" className="h-8 px-6 text-xs font-bold tracking-widest data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                TREND (11)
              </TabsTrigger>
              <TabsTrigger value="oscillators" className="h-8 px-6 text-xs font-bold tracking-widest data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                OSCILLATORS (18)
              </TabsTrigger>
            </TabsList>
            <TabsContent value="trend" className="mt-0"><TrendCards trend={analysis.trend} /></TabsContent>
            <TabsContent value="oscillators" className="mt-0"><OscillatorCards osc={analysis.oscillators} /></TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

// ── Root page ─────────────────────────────────────────────────────────────────
export default function Home() {
  return (
    <div className="min-h-screen bg-background font-mono text-sm">
      <Tabs defaultValue="pairs" className="flex flex-col min-h-screen">
        {/* Top nav */}
        <header className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b border-border px-4 py-2">
          <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Activity className="w-5 h-5 text-primary shrink-0" />
              <span className="text-sm font-bold tracking-widest text-foreground">SIGNAL TERMINAL</span>
            </div>
            <TabsList className="bg-card border border-border h-8 p-0.5 gap-0.5">
              <TabsTrigger value="pairs" className="h-7 px-4 text-[10px] font-bold tracking-widest gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Globe className="w-3 h-3" />
                OTC / FOREX
              </TabsTrigger>
              <TabsTrigger value="analysis" className="h-7 px-4 text-[10px] font-bold tracking-widest gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <BarChart3 className="w-3 h-3" />
                CRYPTO 29
              </TabsTrigger>
            </TabsList>
          </div>
        </header>

        <TabsContent value="pairs" className="flex-1 mt-0 p-0">
          <ForexPairs />
        </TabsContent>

        <TabsContent value="analysis" className="flex-1 mt-0">
          <div className="max-w-[1600px] mx-auto px-4 py-5">
            <CryptoAnalysis />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
