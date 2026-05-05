import React, { useState, useEffect, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import {
  useGetForexSignals,
  getGetForexSignalsQueryKey,
  type PairResult,
  type ForexAction,
} from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshCcw, AlertCircle, Bell, BellOff, Clock } from "lucide-react";
import { getPairFlags, pairToSlug } from "@/lib/flags";

// ─── Sound ────────────────────────────────────────────────────────────────────

function playEntryBeep() {
  try {
    const ctx = new AudioContext();
    const times = [0, 0.18, 0.36];
    times.forEach((t) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.setValueAtTime(1047, ctx.currentTime + t);
      gain.gain.setValueAtTime(0.5, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.15);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.15);
    });
  } catch {}
}

function playWarnBeep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch {}
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function actionColor(action: ForexAction) {
  if (action === "BUY") return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
  if (action === "SELL") return "bg-red-500/15 text-red-400 border-red-500/30";
  return "bg-amber-500/15 text-amber-400 border-amber-500/30";
}

function fmtPrice(price: number, decimals: number) {
  return price.toFixed(decimals > 3 ? 4 : decimals);
}

// ─── Entry Timer ─────────────────────────────────────────────────────────────

interface EntryTimerProps {
  entryEpoch: number;
  expiry1m: string;
  expiry5m: string;
  soundEnabled: boolean;
}

function EntryTimer({ entryEpoch, expiry1m, expiry5m, soundEnabled }: EntryTimerProps) {
  const [countdown, setCountdown] = useState(0);
  const [isEntry, setIsEntry] = useState(false);
  const warnedRef = useRef(false);
  const entryRef = useRef(false);

  useEffect(() => {
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((entryEpoch - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining === 30 && !warnedRef.current) {
        warnedRef.current = true;
        if (soundEnabled) playWarnBeep();
      }
      if (remaining === 0 && !entryRef.current) {
        entryRef.current = true;
        setIsEntry(true);
        if (soundEnabled) playEntryBeep();
        setTimeout(() => {
          setIsEntry(false);
          entryRef.current = false;
          warnedRef.current = false;
        }, 4000);
      }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [entryEpoch, soundEnabled]);

  const secs = countdown % 60;
  const mins = Math.floor(countdown / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  const isWarn = countdown <= 30 && countdown > 0;

  return (
    <div className={`flex flex-col items-center justify-center px-4 py-2 rounded-lg border transition-all duration-300 ${
      isEntry ? "bg-emerald-500/20 border-emerald-500 animate-pulse" :
      isWarn ? "bg-amber-500/10 border-amber-500/40" :
      "bg-card border-border"
    }`}>
      {isEntry ? (
        <div className="flex flex-col items-center">
          <span className="text-emerald-400 font-bold text-sm tracking-widest animate-bounce">🔔 ENTER NOW!</span>
          <span className="text-[10px] text-muted-foreground mt-0.5">Expiry 1M: {expiry1m} · 5M: {expiry5m}</span>
        </div>
      ) : (
        <div className="flex flex-col items-center">
          <span className={`font-bold text-sm tabular-nums ${isWarn ? "text-amber-400" : "text-foreground"}`}>
            ⏱ {pad(mins)}:{pad(secs)}
          </span>
          <span className="text-[10px] text-muted-foreground tracking-widest">
            ENTER {entryEpoch > Date.now() ? `AT ${new Date(entryEpoch).toTimeString().slice(0, 8)}` : "NOW"}
          </span>
        </div>
      )}
    </div>
  );
}

// ─── Pair Card ────────────────────────────────────────────────────────────────

function PairCard({ pair, onClick }: { pair: PairResult; onClick: () => void }) {
  const signal = pair.signal1m;
  const isBuy = signal.action === "BUY";
  const isSell = signal.action === "SELL";
  const { base, quote } = getPairFlags(pair.pair);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === "Enter" && onClick()}
      className={`relative flex flex-col rounded-xl border transition-all duration-300 overflow-hidden cursor-pointer hover:scale-[1.02] hover:shadow-lg active:scale-[0.99] select-none ${
        isBuy ? "border-emerald-500/40 bg-emerald-950/20 hover:border-emerald-500/70" :
        isSell ? "border-red-500/40 bg-red-950/20 hover:border-red-500/70" :
        "border-border bg-card hover:border-border/80"
      }`}
    >
      {/* Candle stripe */}
      <div className={`h-0.5 w-full ${pair.candle === "bullish" ? "bg-emerald-500" : pair.candle === "bearish" ? "bg-red-500" : "bg-amber-500"}`} />

      <div className="p-3 flex flex-col gap-2.5">
        {/* Header: flags + pair name + OTC/FX badge */}
        <div className="flex justify-between items-start">
          <div>
            <div className="font-bold text-sm tracking-wider text-foreground flex items-center gap-1">
              <span style={{ fontSize: "14px", lineHeight: 1 }}>{base}</span>
              <span style={{ fontSize: "14px", lineHeight: 1 }}>{quote}</span>
              <span>{pair.pair}</span>
            </div>
            <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
              {fmtPrice(pair.price, pair.decimals)}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Badge variant="outline" className={`text-[9px] font-bold tracking-widest px-1.5 py-0 ${
              pair.type === "otc" ? "text-purple-400 border-purple-500/30 bg-purple-500/10" : "text-sky-400 border-sky-500/30 bg-sky-500/10"
            }`}>
              {pair.type === "otc" ? "OTC" : "FX"}
            </Badge>
            <Badge variant="outline" className={`text-[8px] font-bold tracking-widest px-1 py-0 ${
              pair.source === "live"
                ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10"
                : "text-zinc-500 border-zinc-600/30 bg-zinc-800/20"
            }`}>
              {pair.source === "live" ? "● LIVE" : "◌ SIM"}
            </Badge>
          </div>
        </div>

        {/* Big UP / DOWN arrows */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className={`flex flex-col items-center justify-center py-4 rounded-lg border-2 transition-all duration-300 ${
            isBuy
              ? "bg-emerald-500 border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.4)]"
              : "bg-card border-border/40 opacity-30"
          }`}>
            <span className={`text-3xl leading-none ${isBuy ? "text-white" : "text-emerald-500/60"}`}>▲</span>
            <span className={`text-[10px] font-bold mt-1 tracking-widest ${isBuy ? "text-white" : "text-muted-foreground"}`}>UP</span>
          </div>
          <div className={`flex flex-col items-center justify-center py-4 rounded-lg border-2 transition-all duration-300 ${
            isSell
              ? "bg-red-500 border-red-400 shadow-[0_0_16px_rgba(239,68,68,0.4)]"
              : "bg-card border-border/40 opacity-30"
          }`}>
            <span className={`text-3xl leading-none ${isSell ? "text-white" : "text-red-500/60"}`}>▼</span>
            <span className={`text-[10px] font-bold mt-1 tracking-widest ${isSell ? "text-white" : "text-muted-foreground"}`}>DOWN</span>
          </div>
        </div>

        {/* Confidence bar */}
        <div className="space-y-1">
          <div className="flex justify-between items-center">
            <span className="text-[9px] text-muted-foreground tracking-widest">CONFIDENCE</span>
            <span className={`text-[10px] font-bold ${
              isBuy ? "text-emerald-400" : isSell ? "text-red-400" : "text-amber-400"
            }`}>{signal.confidence}%</span>
          </div>
          <div className="h-1 bg-secondary rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isBuy ? "bg-emerald-500" : isSell ? "bg-red-500" : "bg-amber-500"
              }`}
              style={{ width: `${signal.confidence}%` }}
            />
          </div>
        </div>

        {/* 1M / 5M badges */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className={`flex flex-col items-center p-1.5 rounded border ${actionColor(pair.signal1m.action)}`}>
            <span className="text-[9px] font-bold tracking-widest opacity-70">1 MIN</span>
            <span className="text-xs font-bold">{pair.signal1m.action}</span>
            <span className="text-[9px] opacity-70">{pair.signal1m.confidence}%</span>
          </div>
          <div className={`flex flex-col items-center p-1.5 rounded border ${actionColor(pair.signal5m.action)}`}>
            <span className="text-[9px] font-bold tracking-widest opacity-70">5 MIN</span>
            <span className="text-xs font-bold">{pair.signal5m.action}</span>
            <span className="text-[9px] opacity-70">{pair.signal5m.confidence}%</span>
          </div>
        </div>

        {/* Reason */}
        <p className="text-[9px] text-muted-foreground leading-snug border-t border-border/30 pt-1.5">
          {signal.reason}
        </p>
      </div>
    </div>
  );
}

// ─── Section header ───────────────────────────────────────────────────────────

function SectionHeader({ title, count, sub }: { title: string; count: number; sub: string }) {
  return (
    <div className="flex items-baseline gap-3 mb-3">
      <h2 className="text-xs font-bold tracking-widest text-foreground">{title}</h2>
      <span className="text-[10px] text-muted-foreground">{count} PAIRS</span>
      <span className="text-[10px] text-muted-foreground/60">{sub}</span>
    </div>
  );
}

// ─── Stats row ────────────────────────────────────────────────────────────────

function StatsRow({ pairs }: { pairs: PairResult[] }) {
  const buy = pairs.filter((p) => p.signal1m.action === "BUY").length;
  const sell = pairs.filter((p) => p.signal1m.action === "SELL").length;
  const hold = pairs.filter((p) => p.signal1m.action === "HOLD").length;
  const total = pairs.length;
  return (
    <div className="flex items-center gap-4 text-xs font-bold">
      <span className="text-emerald-400">{buy} BUY</span>
      <span className="text-[10px] text-muted-foreground/40">|</span>
      <span className="text-red-400">{sell} SELL</span>
      <span className="text-[10px] text-muted-foreground/40">|</span>
      <span className="text-amber-400">{hold} HOLD</span>
      <span className="text-[10px] text-muted-foreground/40">|</span>
      <span className="text-muted-foreground">{total} TOTAL</span>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ForexPairs() {
  const [, navigate] = useLocation();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [filter, setFilter] = useState<"all" | "otc" | "regular">("all");

  const {
    data: signals,
    isLoading,
    isFetching,
    refetch,
    error,
  } = useGetForexSignals({
    query: {
      queryKey: getGetForexSignalsQueryKey(),
      refetchInterval: 60_000,
      staleTime: 30_000,
    },
  });

  const handleSound = useCallback(() => setSoundEnabled((s) => !s), []);

  const otcPairs = signals?.pairs.filter((p) => p.type === "otc") ?? [];
  const regularPairs = signals?.pairs.filter((p) => p.type === "regular") ?? [];
  const allPairs = signals?.pairs ?? [];
  const displayOtc = filter === "regular" ? [] : otcPairs;
  const displayRegular = filter === "otc" ? [] : regularPairs;

  const handlePairClick = useCallback((pair: string) => {
    navigate(`/pair/${pairToSlug(pair)}`);
  }, [navigate]);

  return (
    <div className="min-h-screen bg-background font-mono text-sm">

      {/* ── Sticky top bar ── */}
      <div className="sticky top-0 z-30 bg-background/95 backdrop-blur border-b border-border px-4 py-2.5">
        <div className="max-w-[1600px] mx-auto flex flex-wrap gap-3 justify-between items-center">

          {/* Left: title + stats */}
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-widest text-foreground">OTC / FOREX SIGNALS</span>
              <Badge variant="outline" className="text-[9px] text-primary border-primary/30 bg-primary/10 px-1.5 py-0">LIVE</Badge>
            </div>
            {signals && <StatsRow pairs={allPairs} />}
          </div>

          {/* Center: entry timer */}
          {signals && (
            <EntryTimer
              entryEpoch={signals.entryEpoch}
              expiry1m={signals.expiry1m}
              expiry5m={signals.expiry5m}
              soundEnabled={soundEnabled}
            />
          )}

          {/* Right: controls */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex border border-border rounded-md overflow-hidden text-[10px] font-bold tracking-widest">
              {(["all", "otc", "regular"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-3 py-1.5 transition-colors ${filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {f === "all" ? "ALL" : f === "otc" ? "OTC" : "FX"}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" className="h-8 text-[10px] px-2.5" onClick={handleSound}>
              {soundEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3 text-muted-foreground" />}
            </Button>
            <Button variant="outline" size="sm" className="h-8 text-[10px] px-2.5" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCcw className={`w-3 h-3 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
            {signals?.timestamp && (
              <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <Clock className="w-3 h-3" />
                {new Date(signals.timestamp).toTimeString().slice(0, 8)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="max-w-[1600px] mx-auto px-4 py-4 space-y-6">
        {error && (
          <div className="flex items-center gap-3 p-4 bg-destructive/10 border border-destructive/30 rounded-md text-destructive text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Failed to load signals: {error.message}</span>
          </div>
        )}

        {isLoading && !signals && (
          <div className="h-60 flex items-center justify-center border border-border rounded-xl bg-card/40">
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <RefreshCcw className="w-6 h-6 animate-spin" />
              <span className="text-[10px] tracking-widest">FETCHING LIVE SIGNALS…</span>
            </div>
          </div>
        )}

        {signals && (
          <>
            {displayOtc.length > 0 && (
              <section>
                <SectionHeader title="OTC PAIRS" count={displayOtc.length} sub="Over-the-counter — simulated feed" />
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {displayOtc.map((p) => (
                    <PairCard key={p.pair} pair={p} onClick={() => handlePairClick(p.pair)} />
                  ))}
                </div>
              </section>
            )}

            {displayRegular.length > 0 && (
              <section>
                <SectionHeader title="FOREX PAIRS" count={displayRegular.length} sub="Live exchange data" />
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {displayRegular.map((p) => (
                    <PairCard key={p.pair} pair={p} onClick={() => handlePairClick(p.pair)} />
                  ))}
                </div>
              </section>
            )}

            <div className="flex flex-wrap gap-4 items-center p-3 bg-card border border-border/50 rounded-lg text-[10px] text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>NEXT ENTRY: <span className="text-foreground font-bold">{signals.nextEntry}</span></span>
              </div>
              <div>EXPIRY 1M: <span className="text-foreground font-bold">{signals.expiry1m}</span></div>
              <div>EXPIRY 5M: <span className="text-foreground font-bold">{signals.expiry5m}</span></div>
              <div className="ml-auto opacity-60">Click any pair to open chart · Signals refresh every 60s</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
