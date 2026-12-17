"use client";

import { useEffect, useSyncExternalStore } from "react";
import { feed } from "./feed";

export interface Quote {
  price: number;
  bid: number;
  ask: number;
  prev: number;
  dir: -1 | 0 | 1;
  epoch: number;
}

export interface DayStats {
  open: number;
  high: number;
  low: number;
  day: number; // UTC day number
}

interface MarketState {
  quotes: Record<string, Quote>;
  stats: Record<string, DayStats>;
  v: number;
}

const quotes: Record<string, Quote> = {};
const stats: Record<string, DayStats> = {};
let state: MarketState = { quotes, stats, v: 0 };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    state = { quotes, stats, v: state.v + 1 };
    listeners.forEach((l) => l());
  }, 100);
}

const refs = new Map<string, { count: number; unsub: () => void }>();

type TickListener = (tick: Record<string, unknown>) => void;
const tickListeners = new Map<string, Set<TickListener>>();

/** Raw per-tick callback (used by the chart in tick mode). */
export function addTickListener(symbol: string, cb: TickListener) {
  let set = tickListeners.get(symbol);
  if (!set) {
    set = new Set();
    tickListeners.set(symbol, set);
  }
  set.add(cb);
  return () => {
    set!.delete(cb);
  };
}

function onTick(symbol: string, t: Record<string, unknown>) {
  const price = Number(t.quote);
  if (!Number.isFinite(price)) return;
  tickListeners.get(symbol)?.forEach((cb) => cb(t));
  const bid = Number(t.bid ?? price);
  const ask = Number(t.ask ?? price);
  const epoch = Number(t.epoch);
  const old = quotes[symbol];
  const prev = old?.price ?? price;
  quotes[symbol] = {
    price,
    bid,
    ask,
    prev,
    dir: price > prev ? 1 : price < prev ? -1 : (old?.dir ?? 0),
    epoch,
  };
  const day = Math.floor(epoch / 86400);
  const st = stats[symbol];
  if (st) {
    if (st.day !== day) {
      stats[symbol] = { open: price, high: price, low: price, day };
    } else {
      if (price > st.high) st.high = price;
      if (price < st.low) st.low = price;
    }
  }
  emit();
}

async function loadStats(symbol: string) {
  try {
    const res = await feed.request({
      ticks_history: symbol,
      end: "latest",
      count: 1,
      style: "candles",
      granularity: 86400,
    });
    const c = res.candles?.[0];
    if (!c) return;
    const day = Math.floor(Number(c.epoch) / 86400);
    const q = quotes[symbol];
    stats[symbol] = {
      open: Number(c.open),
      high: Math.max(Number(c.high), q?.price ?? -Infinity),
      low: Math.min(Number(c.low), q?.price ?? Infinity),
      day,
    };
    emit();
  } catch {
    /* stats are optional */
  }
}

function watch(symbol: string) {
  const r = refs.get(symbol);
  if (r) {
    r.count++;
    return;
  }
  const unsub = feed.subscribe({ ticks: symbol }, (msg) => {
    if (msg.msg_type === "tick" && msg.tick) onTick(symbol, msg.tick);
  });
  refs.set(symbol, { count: 1, unsub });
  if (!stats[symbol]) void loadStats(symbol);
}

function unwatch(symbol: string) {
  const r = refs.get(symbol);
  if (!r) return;
  r.count--;
  if (r.count <= 0) {
    r.unsub();
    refs.delete(symbol);
  }
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const getSnapshot = () => state;
const serverSnapshot: MarketState = { quotes: {}, stats: {}, v: 0 };

/** Live quotes + daily stats for every symbol that is currently being watched. */
export function useMarket() {
  return useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);
}

/** Keeps a live tick subscription open for the given symbols while mounted. */
export function useWatchSymbols(symbols: string[]) {
  const key = [...new Set(symbols)].sort().join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    list.forEach(watch);
    return () => list.forEach(unwatch);
  }, [key]);
}
