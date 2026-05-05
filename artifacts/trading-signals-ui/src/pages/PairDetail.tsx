import React, { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useLocation } from "wouter";
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  useGetForexCandles,
  getGetForexCandlesQueryKey,
  type ForexAction,
} from "@workspace/api-client-react";
import { slugToPair, getPairFlags, pairToSlug } from "@/lib/flags";
import { Button } from "@/components/ui/button";
import { ArrowLeft, RefreshCcw, Activity, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";

// ─── Types ────────────────────────────────────────────────────────────────────

type TF = "1m" | "5m" | "15m" | "1h";
const TF_OPTIONS: TF[] = ["1m", "5m", "15m", "1h"];

// ─── Chart theme ──────────────────────────────────────────────────────────────

const DARK = "#09090b";
const GRID = "#18181b";
const TEXT = "#71717a";
const BORDER = "#27272a";
const GREEN = "#22c55e";
const RED = "#ef4444";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function actionColor(a: ForexAction) {
  if (a === "BUY") return "text-emerald-400";
  if (a === "SELL") return "text-red-400";
  return "text-amber-400";
}

function fmtPrice(p: number) {
  if (p >= 1000) return p.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(4);
  return p.toFixed(5);
}

// ─── Chart panel component ────────────────────────────────────────────────────

interface ChartPanelProps {
  label: string;
  height: number;
  divRef: React.RefObject<HTMLDivElement | null>;
  children?: React.ReactNode;
}

function ChartPanel({ label, height, divRef, children }: ChartPanelProps) {
  return (
    <div className="relative border border-border/40 rounded-lg overflow-hidden bg-[#09090b]">
      <div className="absolute top-2 left-3 z-10 text-[9px] font-bold tracking-widest text-muted-foreground/60 select-none pointer-events-none">
        {label}
      </div>
      <div ref={divRef} style={{ height }} />
      {children}
    </div>
  );
}

// ─── RSI level legend ─────────────────────────────────────────────────────────

function RsiLegend({ value }: { value?: number }) {
  if (value === undefined) return null;
  const color = value > 60 ? "text-red-400" : value < 40 ? "text-emerald-400" : "text-amber-400";
  return (
    <div className="absolute top-2 right-3 z-10 flex items-center gap-2 text-[10px] font-bold select-none pointer-events-none">
      <span className={color}>{value.toFixed(1)}</span>
      <span className="text-muted-foreground/40">· OB:60  OS:40</span>
    </div>
  );
}

// ─── MACD legend ──────────────────────────────────────────────────────────────

function MacdLegend({ macd, signal, hist }: { macd?: number; signal?: number; hist?: number }) {
  if (macd === undefined) return null;
  return (
    <div className="absolute top-2 right-3 z-10 flex items-center gap-2 text-[10px] font-bold select-none pointer-events-none">
      <span className="text-sky-400">MACD {macd.toFixed(4)}</span>
      <span className="text-amber-400">SIG {signal?.toFixed(4)}</span>
      <span className={hist && hist >= 0 ? "text-emerald-400" : "text-red-400"}>HIST {hist?.toFixed(4)}</span>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

type Params = { slug: string };

export default function PairDetail() {
  const { slug } = useParams<Params>();
  const [, navigate] = useLocation();
  const pairName = slugToPair(slug ?? "");
  const { base, quote } = getPairFlags(pairName);

  const [timeframe, setTimeframe] = useState<TF>("1m");

  // Chart DOM refs
  const mainRef = useRef<HTMLDivElement | null>(null);
  const rsiRef = useRef<HTMLDivElement | null>(null);
  const macdRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Chart + series instance refs (never triggers renders)
  const charts = useRef<{ main: IChartApi; rsi: IChartApi; macd: IChartApi } | null>(null);
  const series = useRef<{
    candle: ISeriesApi<"Candlestick">;
    rsiLine: ISeriesApi<"Line">;
    macdLine: ISeriesApi<"Line">;
    signalLine: ISeriesApi<"Line">;
    hist: ISeriesApi<"Histogram">;
  } | null>(null);

  // Legend state
  const [rsiVal, setRsiVal] = useState<number>();
  const [macdVals, setMacdVals] = useState<{ macd?: number; signal?: number; hist?: number }>({});

  const { data, isLoading, isFetching, refetch } = useGetForexCandles(
    slug ?? "",
    { timeframe, count: 200 },
    {
      query: {
        queryKey: getGetForexCandlesQueryKey(slug ?? "", { timeframe, count: 200 }),
        refetchInterval: 60_000,
        staleTime: 30_000,
        enabled: !!slug,
      },
    },
  );

  // ── Build charts (once) ───────────────────────────────────────────────────

  useEffect(() => {
    if (!mainRef.current || !rsiRef.current || !macdRef.current) return;

    const baseOpts = {
      layout: { background: { color: DARK }, textColor: TEXT, fontFamily: "monospace" },
      grid: { vertLines: { color: GRID }, horzLines: { color: GRID } },
      rightPriceScale: { borderColor: BORDER },
      handleScroll: true,
      handleScale: true,
    };

    const mainChart = createChart(mainRef.current, {
      ...baseOpts,
      height: 340,
      crosshair: { mode: 1 },
      timeScale: { borderColor: BORDER, visible: false },
    });

    const rsiChart = createChart(rsiRef.current, {
      ...baseOpts,
      height: 110,
      crosshair: { mode: 1 },
      timeScale: { borderColor: BORDER, visible: false },
    });

    const macdChart = createChart(macdRef.current, {
      ...baseOpts,
      height: 120,
      crosshair: { mode: 1 },
      timeScale: { borderColor: BORDER, timeVisible: true, secondsVisible: false },
    });

    // ── Series ──────────────────────────────────────────────────────────────

    const candle = mainChart.addSeries(CandlestickSeries, {
      upColor: GREEN,
      downColor: RED,
      borderUpColor: GREEN,
      borderDownColor: RED,
      wickUpColor: GREEN,
      wickDownColor: RED,
    });

    const rsiLine = rsiChart.addSeries(LineSeries, {
      color: "#f59e0b",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    rsiLine.applyOptions({
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
    });
    rsiLine.createPriceLine({ price: 60, color: "#ef4444", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "60" });
    rsiLine.createPriceLine({ price: 40, color: "#22c55e", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "40" });
    rsiLine.createPriceLine({ price: 50, color: "#52525b", lineWidth: 1, lineStyle: 3, axisLabelVisible: false, title: "" });

    const macdLine = macdChart.addSeries(LineSeries, {
      color: "#3b82f6",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    const signalLine = macdChart.addSeries(LineSeries, {
      color: "#f59e0b",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    const hist = macdChart.addSeries(HistogramSeries, {
      color: GREEN,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    charts.current = { main: mainChart, rsi: rsiChart, macd: macdChart };
    series.current = { candle, rsiLine, macdLine, signalLine, hist };

    // ── Crosshair hover legends ──────────────────────────────────────────────

    rsiChart.subscribeCrosshairMove((param) => {
      const v = param.seriesData.get(rsiLine);
      if (v && "value" in v) setRsiVal(v.value as number);
    });

    macdChart.subscribeCrosshairMove((param) => {
      const m = param.seriesData.get(macdLine);
      const s = param.seriesData.get(signalLine);
      const h = param.seriesData.get(hist);
      setMacdVals({
        macd: m && "value" in m ? (m.value as number) : undefined,
        signal: s && "value" in s ? (s.value as number) : undefined,
        hist: h && "value" in h ? (h.value as number) : undefined,
      });
    });

    // ── Time scale sync ─────────────────────────────────────────────────────

    let syncing = false;
    const syncRange = (from: IChartApi, to: IChartApi[]) => {
      from.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (syncing || !range) return;
        syncing = true;
        to.forEach((c) => c.timeScale().setVisibleLogicalRange(range));
        syncing = false;
      });
    };
    syncRange(mainChart, [rsiChart, macdChart]);
    syncRange(rsiChart, [mainChart, macdChart]);
    syncRange(macdChart, [mainChart, rsiChart]);

    // ── Resize ──────────────────────────────────────────────────────────────

    const ro = new ResizeObserver(() => {
      const w = wrapRef.current?.clientWidth ?? 0;
      if (w > 0) {
        mainChart.applyOptions({ width: w });
        rsiChart.applyOptions({ width: w });
        macdChart.applyOptions({ width: w });
      }
    });
    if (wrapRef.current) ro.observe(wrapRef.current);

    return () => {
      ro.disconnect();
      // Guard against React strict-mode double-invoke removing already-removed charts
      try { mainChart.remove(); } catch {}
      try { rsiChart.remove(); } catch {}
      try { macdChart.remove(); } catch {}
      charts.current = null;
      series.current = null;
    };
  }, []);

  // ── Populate data whenever fetch completes ────────────────────────────────

  useEffect(() => {
    if (!data || !series.current) return;
    const { candle, rsiLine, macdLine, signalLine, hist } = series.current;

    candle.setData(
      data.candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );

    rsiLine.setData(data.rsi.map((r) => ({ time: r.time as UTCTimestamp, value: r.value })));

    macdLine.setData(data.macd.map((m) => ({ time: m.time as UTCTimestamp, value: m.macd })));
    signalLine.setData(data.macd.map((m) => ({ time: m.time as UTCTimestamp, value: m.signal })));
    hist.setData(
      data.macd.map((m) => ({
        time: m.time as UTCTimestamp,
        value: m.histogram,
        color: m.histogram >= 0 ? "#16a34a" : "#dc2626",
      })),
    );

    // Zoom to last 50 candles so each bar is wide and clearly visible
    const len = data.candles.length;
    charts.current?.main.timeScale().setVisibleLogicalRange({
      from: Math.max(0, len - 50),
      to: len - 1,
    });

    // Seed legend with last values
    const lastRsi = data.rsi[data.rsi.length - 1];
    if (lastRsi) setRsiVal(lastRsi.value);
    const lastMacd = data.macd[data.macd.length - 1];
    if (lastMacd) setMacdVals({ macd: lastMacd.macd, signal: lastMacd.signal, hist: lastMacd.histogram });
  }, [data]);

  // ─────────────────────────────────────────────────────────────────────────────

  const signal = data?.signal1m;
  const isUp = signal?.action === "BUY";
  const isDown = signal?.action === "SELL";
  const change = data?.change ?? 0;

  const handleBack = useCallback(() => navigate("/"), [navigate]);

  return (
    <div className="min-h-screen bg-background font-mono flex flex-col">

      {/* ── Top bar ── */}
      <div className="sticky top-0 z-30 bg-background/95 backdrop-blur border-b border-border px-4 py-2.5">
        <div className="max-w-5xl mx-auto flex items-center gap-3 flex-wrap justify-between">

          {/* Left: back + pair info */}
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" className="h-8 px-2 gap-1.5 text-[10px] font-bold tracking-widest" onClick={handleBack}>
              <ArrowLeft className="w-3.5 h-3.5" />
              BACK
            </Button>
            <div className="h-5 w-px bg-border" />
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span style={{ fontSize: "15px", lineHeight: 1 }}>{base}</span>
                <span style={{ fontSize: "15px", lineHeight: 1 }}>{quote}</span>
                <span className="text-sm font-bold tracking-wider text-foreground">{pairName}</span>
                {data && (
                  <Badge variant="outline" className={`text-[9px] px-1.5 py-0 font-bold ${
                    data.type === "otc" ? "text-purple-400 border-purple-500/30 bg-purple-500/10" : "text-sky-400 border-sky-500/30 bg-sky-500/10"
                  }`}>
                    {data.type === "otc" ? "OTC" : "FX"}
                  </Badge>
                )}
                {data && (
                  <Badge variant="outline" className={`text-[9px] px-1.5 py-0 font-bold ${
                    data.source === "live"
                      ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10"
                      : "text-zinc-500 border-zinc-600/30 bg-zinc-800/20"
                  }`}>
                    {data.source === "live" ? "● LIVE" : "◌ SIM"}
                  </Badge>
                )}
              </div>
              {data && (
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs font-bold tabular-nums text-foreground">{fmtPrice(data.price)}</span>
                  <span className={`text-[10px] font-bold tabular-nums ${change >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {change >= 0 ? "+" : ""}{change.toFixed(2)}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right: timeframe selector + refresh + signal badge */}
          <div className="flex items-center gap-2">
            {signal && (
              <div className={`px-3 py-1 rounded border font-bold text-xs tracking-widest ${
                isUp ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400" :
                isDown ? "bg-red-500/10 border-red-500/30 text-red-400" :
                "bg-amber-500/10 border-amber-500/30 text-amber-400"
              }`}>
                {signal.action} · {signal.confidence}%
              </div>
            )}

            {/* Timeframe tabs */}
            <div className="flex border border-border rounded-md overflow-hidden text-[10px] font-bold tracking-widest">
              {TF_OPTIONS.map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeframe(tf)}
                  className={`px-3 py-1.5 transition-colors ${
                    timeframe === tf ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tf.toUpperCase()}
                </button>
              ))}
            </div>

            <Button variant="outline" size="sm" className="h-8 px-2.5" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCcw className={`w-3 h-3 ${isFetching ? "animate-spin" : ""}`} />
            </Button>

            {data && (
              <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <Clock className="w-3 h-3" />
                {new Date().toTimeString().slice(0, 8)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Chart area ── */}
      <div className="flex-1 max-w-5xl mx-auto w-full px-4 py-4 space-y-1.5">

        {isLoading && !data && (
          <div className="h-80 flex items-center justify-center border border-border rounded-xl bg-card/40">
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <Activity className="w-7 h-7 animate-pulse" />
              <span className="text-[10px] tracking-widest">LOADING CHART DATA…</span>
            </div>
          </div>
        )}

        <div className={`space-y-1.5 transition-opacity duration-300 ${isLoading && !data ? "opacity-0 pointer-events-none" : "opacity-100"}`}>

          {/* Main candlestick chart */}
          <div ref={wrapRef}>
            <ChartPanel label={`${pairName} · ${timeframe.toUpperCase()} CANDLESTICK`} height={340} divRef={mainRef} />

            {/* RSI */}
            <div className="relative mt-1.5">
              <ChartPanel label="RSI (14)" height={110} divRef={rsiRef}>
                <RsiLegend value={rsiVal} />
              </ChartPanel>
            </div>

            {/* MACD */}
            <div className="relative mt-1.5">
              <ChartPanel label="MACD (12, 26, 9)" height={120} divRef={macdRef}>
                <MacdLegend macd={macdVals.macd} signal={macdVals.signal} hist={macdVals.hist} />
              </ChartPanel>
            </div>
          </div>

          {/* Signal reason */}
          {signal && (
            <div className="text-[9px] text-muted-foreground/70 px-1">
              {signal.reason}
            </div>
          )}
        </div>
      </div>

      {/* ── Quotex-style UP/DOWN buttons ── */}
      <div className="sticky bottom-0 z-30 bg-background/95 backdrop-blur border-t border-border px-4 py-3">
        <div className="max-w-5xl mx-auto flex items-center gap-3">

          <div className="flex-1 grid grid-cols-2 gap-3">
            {/* UP button */}
            <button
              className={`flex items-center justify-center gap-3 py-4 rounded-xl font-bold text-sm tracking-widest transition-all duration-200 border-2 ${
                isUp
                  ? "bg-emerald-500 border-emerald-400 text-white shadow-[0_0_24px_rgba(34,197,94,0.5)] scale-[1.02]"
                  : "bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/50"
              }`}
            >
              <span className="text-2xl leading-none">▲</span>
              <div className="flex flex-col items-start">
                <span>UP</span>
                {isUp && <span className="text-[10px] font-normal opacity-80">{signal?.confidence}% confidence</span>}
              </div>
            </button>

            {/* DOWN button */}
            <button
              className={`flex items-center justify-center gap-3 py-4 rounded-xl font-bold text-sm tracking-widest transition-all duration-200 border-2 ${
                isDown
                  ? "bg-red-500 border-red-400 text-white shadow-[0_0_24px_rgba(239,68,68,0.5)] scale-[1.02]"
                  : "bg-red-500/10 border-red-500/30 text-red-400 hover:bg-red-500/20 hover:border-red-500/50"
              }`}
            >
              <div className="flex flex-col items-end">
                <span>DOWN</span>
                {isDown && <span className="text-[10px] font-normal opacity-80">{signal?.confidence}% confidence</span>}
              </div>
              <span className="text-2xl leading-none">▼</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
