"use client";

import {
  Bell,
  ChevronsRight,
  Copy,
  Minus,
  Pause,
  Play,
  RotateCcw,
  Rewind,
  StepBack,
  StepForward,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { ChartController, type LegendInfo, type Level } from "@/lib/chart/controller";
import {
  DrawingManager,
  loadDrawings,
  saveDrawings,
  type Drawing,
} from "@/lib/chart/drawings";
import { feed, type FeedMessage } from "@/lib/feed";
import { fmtMoney, fmtPrice, fmtSigned, fmtUtcClock, pad2 } from "@/lib/format";
import { addTickListener, useMarket } from "@/lib/market-store";
import type { OrderType } from "@/lib/trading-config";
import type { Bar } from "@/lib/types";
import FavoritesBar from "./FavoritesBar";
import PositionToolbar from "./PositionToolbar";
import QtyInput from "./QtyInput";
import { useAccount, useTerminal } from "./state";
import { MenuItem, Spinner, SymbolBadge, cn } from "./ui";

const UP = "#089981";
const DOWN = "#f23645";
const SWATCHES = ["#ffffff", "#f23645", "#089981", "#ff9800", "#9c27b0", "#f0b90b"];
const SPEEDS = [
  { label: "0.5x", ms: 2000 },
  { label: "1x", ms: 1000 },
  { label: "3x", ms: 350 },
  { label: "7x", ms: 150 },
  { label: "10x", ms: 70 },
];

interface ReplayTrade {
  id: number;
  side: "buy" | "sell";
  qty: number;
  entry: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function parseBars(msg: FeedMessage): Bar[] {
  if (Array.isArray(msg.candles)) {
    return msg.candles.map((c: any) => ({
      time: Number(c.epoch),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
    }));
  }
  if (msg.history?.prices) {
    const { prices, times } = msg.history as { prices: number[]; times: number[] };
    const out: Bar[] = [];
    for (let i = 0; i < prices.length; i++) {
      const t = Number(times[i]);
      const p = Number(prices[i]);
      const bar = { time: t, open: p, high: p, low: p, close: p };
      if (out.length && out[out.length - 1].time === t) out[out.length - 1] = bar;
      else out.push(bar);
    }
    return out;
  }
  return [];
}

function fmtCountdown(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}

/** Candle close countdown rendered under the last-price label. */
function Countdown({
  ctrlRef,
  seconds,
}: {
  ctrlRef: RefObject<ChartController | null>;
  seconds: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let lastText = "";
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const ctrl = ctrlRef.current;
      const node = el.current;
      if (!node) return;
      if (!ctrl || !ctrl.main || !ctrl.bars.length) {
        node.style.display = "none";
        return;
      }
      const last = ctrl.bars[ctrl.bars.length - 1];
      const y = ctrl.main.priceToCoordinate(last.close);
      if (y === null) {
        node.style.display = "none";
        return;
      }
      node.style.display = "block";
      node.style.width = `${ctrl.chart.priceScale("right").width()}px`;
      node.style.transform = `translateY(${y + 11}px)`;
      const rem = seconds - (Math.floor(Date.now() / 1000) % seconds);
      const text = fmtCountdown(rem);
      if (text !== lastText) {
        node.textContent = text;
        lastText = text;
      }
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [ctrlRef, seconds]);
  return (
    <div
      ref={el}
      style={{ display: "none" }}
      className="pointer-events-none absolute right-0 top-0 z-10 bg-[#1c1c1c] text-center text-[11px] font-semibold leading-[18px] text-white"
    />
  );
}

export default function ChartPane() {
  const t = useTerminal();
  const acct = useAccount();
  const market = useMarket();
  const { symbol, interval, chartType, indicators } = t;
  const replayActive = t.replayMode === "active";

  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<ChartController | null>(null);
  const dmRef = useRef<DrawingManager | null>(null);
  const [ready, setReady] = useState(false);
  const [legend, setLegend] = useState<LegendInfo | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [atEnd, setAtEnd] = useState(true);
  const [selected, setSelected] = useState<Drawing | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [nonce, setNonce] = useState(0);
  const [history, setHistory] = useState({ undo: false, redo: false });
  const [savedTick, setSavedTick] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number; price: number; time: number | null } | null>(null);

  // replay
  const replayRef = useRef<{ all: Bar[]; idx: number } | null>(null);
  const [rp, setRp] = useState({ playing: false, speed: 1, idx: 0, total: 0 });
  const [rTrades, setRTrades] = useState<ReplayTrade[]>([]);
  const [rRealized, setRRealized] = useState(0);
  const startReplayRef = useRef<(time: number) => void>(() => {});

  const genRef = useRef(0);
  const loadingMore = useRef(false);
  const exhausted = useRef(false);
  const loadMoreRef = useRef<() => void>(() => {});
  const symbolRef = useRef(symbol.symbol);
  symbolRef.current = symbol.symbol;
  const latest = useRef({
    quantity: t.quantity,
    symbol: symbol.symbol,
    setTool: t.setTool,
    replayMode: t.replayMode,
    setReplayMode: t.setReplayMode,
  });
  const lastLevels = useRef("");

  useEffect(() => {
    latest.current = {
      quantity: t.quantity,
      symbol: symbol.symbol,
      setTool: t.setTool,
      replayMode: t.replayMode,
      setReplayMode: t.setReplayMode,
    };
  });

  const feedStatus = useSyncExternalStore(feed.onStatus, feed.getStatus, () => "closed" as const);

  // ------------------------------------------------------------- create chart
  useEffect(() => {
    const el = wrapRef.current!;
    const ctrl = new ChartController(el);
    ctrl.onLegend = setLegend;
    ctrl.onRange = (r) => {
      if (!r) return;
      setAtEnd(r.to >= ctrl.bars.length - 3);
      if (r.from < 25) loadMoreRef.current();
    };
    const dm = new DrawingManager({
      chart: ctrl.chart,
      container: el,
      getSeries: () => ctrl.main,
      getBars: () => ctrl.bars,
      getDecimals: () => ctrl.decimals,
      getQty: () => latest.current.quantity,
    });
    dm.onChange = (list) => {
      saveDrawings(symbolRef.current, list);
      setSavedTick((n) => n + 1);
    };
    dm.onHistoryChange = setHistory;
    dm.onSelect = setSelected;
    dm.onToolDone = () => {
      latest.current.setTool("cursor");
      if (latest.current.replayMode === "select") latest.current.setReplayMode("off");
    };
    dm.onReplayPick = (time) => startReplayRef.current(time);
    ctrlRef.current = ctrl;
    dmRef.current = dm;
    setReady(true);

    const onCtx = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const size = ctrl.chart.paneSize(0);
      if (x < 0 || y < 0 || x > size.width || y > size.height) return;
      e.preventDefault();
      const price = ctrl.priceAt(y);
      if (price === null) return;
      const lg = ctrl.chart.timeScale().coordinateToLogical(x);
      let time: number | null = null;
      if (lg !== null && ctrl.bars.length) {
        const i = Math.min(ctrl.bars.length - 1, Math.max(0, Math.round(lg)));
        time = ctrl.bars[i].time;
      }
      setMenu({
        x: Math.max(4, Math.min(x, el.clientWidth - 252)),
        y: Math.max(4, Math.min(y, el.clientHeight - 270)),
        price,
        time,
      });
    };
    el.addEventListener("contextmenu", onCtx);

    const shot = () => {
      const canvas = ctrl.screenshot();
      canvas.toBlob((blob) => {
        if (!blob) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${latest.current.symbol}-chart.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      });
    };
    const reset = () => ctrl.resetView();
    const undo = () => dm.undo();
    const redo = () => dm.redo();
    window.addEventListener("sx:undo", undo);
    window.addEventListener("sx:redo", redo);
    window.addEventListener("sx:screenshot", shot);
    window.addEventListener("sx:reset-view", reset);
    return () => {
      el.removeEventListener("contextmenu", onCtx);
      window.removeEventListener("sx:undo", undo);
      window.removeEventListener("sx:redo", redo);
      window.removeEventListener("sx:screenshot", shot);
      window.removeEventListener("sx:reset-view", reset);
      dm.dispose();
      ctrl.destroy();
      ctrlRef.current = null;
      dmRef.current = null;
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // close the context menu on any outside interaction
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof MouseEvent && menuRef.current?.contains(e.target as Node)) return;
      setMenu(null);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("wheel", close, { passive: true });
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("wheel", close);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);

  // ------------------------------------------------------------- older history
  const loadMore = useCallback(async () => {
    const ctrl = ctrlRef.current;
    if (!ctrl || replayRef.current) return;
    if (loadingMore.current || exhausted.current || ctrl.bars.length === 0) return;
    const gen = genRef.current;
    loadingMore.current = true;
    try {
      const first = ctrl.bars[0].time;
      const res = await feed.request({
        ticks_history: symbol.symbol,
        end: first,
        count: 1500,
        style: interval.ticks ? "ticks" : "candles",
        ...(interval.ticks ? {} : { granularity: interval.granularity }),
      });
      if (gen !== genRef.current) return;
      const older = parseBars(res).filter((b) => b.time < first);
      if (older.length < 3) exhausted.current = true;
      else ctrl.prependBars(older);
    } catch {
      setTimeout(() => {
        loadingMore.current = false;
      }, 4000);
      return;
    }
    loadingMore.current = false;
  }, [symbol.symbol, interval]);

  useEffect(() => {
    loadMoreRef.current = () => void loadMore();
  }, [loadMore]);

  // ------------------------------------------------------------- live data
  useEffect(() => {
    const ctrl = ctrlRef.current;
    if (!ready || !ctrl) return;
    if (replayActive) return; // replay drives the chart; live feed stays paused
    const gen = ++genRef.current;
    exhausted.current = false;
    loadingMore.current = false;
    setStatus("loading");
    setError("");
    ctrl.setTickMode(!!interval.ticks);
    ctrl.setBars([]);
    let first = true;

    const finishInitialLoad = () => {
      if (first) {
        first = false;
        ctrl.chart.timeScale().resetTimeScale();
        ctrl.scrollToRealtime();
      }
      setStatus("ready");
    };

    // Tick mode: one-shot history + live ticks from the shared quote stream
    // (the feed refuses a second tick subscription for the same symbol).
    if (interval.ticks) {
      let cancelled = false;
      let loaded = false;
      const buffer: Bar[] = [];
      const push = (k: Record<string, unknown>) => {
        const p = Number(k.quote);
        const bar = { time: Number(k.epoch), open: p, high: p, low: p, close: p };
        if (loaded) ctrl.updateBar(bar);
        else buffer.push(bar);
      };
      const stopTicks = addTickListener(symbol.symbol, push);
      feed
        .request({ ticks_history: symbol.symbol, end: "latest", count: 1500, style: "ticks" })
        .then((msg) => {
          if (cancelled || gen !== genRef.current) return;
          if (typeof msg.pip_size === "number") ctrl.setDecimals(msg.pip_size);
          ctrl.setBars(parseBars(msg));
          loaded = true;
          buffer.forEach((b) => ctrl.updateBar(b));
          finishInitialLoad();
        })
        .catch((err: Error) => {
          if (cancelled || gen !== genRef.current) return;
          setStatus("error");
          setError(err.message || "Could not load this market");
        });
      return () => {
        cancelled = true;
        stopTicks();
      };
    }

    const request = {
      ticks_history: symbol.symbol,
      end: "latest",
      count: 1500,
      style: "candles",
      granularity: interval.granularity,
    };

    // If this chart never comes back (feed hiccup), resubscribe automatically.
    const watchdog = setTimeout(() => {
      if (gen === genRef.current && first) setNonce((n) => n + 1);
    }, 12000);

    const unsub = feed.subscribe(request, (msg) => {
      if (gen !== genRef.current) return;
      if (msg.error) {
        setStatus("error");
        setError(msg.error.message || "Could not load this market");
        return;
      }
      switch (msg.msg_type) {
        case "candles":
        case "history": {
          if (typeof msg.pip_size === "number") ctrl.setDecimals(msg.pip_size);
          ctrl.setBars(parseBars(msg));
          clearTimeout(watchdog);
          finishInitialLoad();
          break;
        }
        case "ohlc": {
          const o = msg.ohlc;
          if (!o) break;
          ctrl.updateBar({
            time: Number(o.open_time),
            open: Number(o.open),
            high: Number(o.high),
            low: Number(o.low),
            close: Number(o.close),
          });
          break;
        }
      }
    });
    return () => {
      clearTimeout(watchdog);
      unsub();
    };
  }, [ready, symbol.symbol, interval, nonce, replayActive]);

  useEffect(() => {
    const ctrl = ctrlRef.current;
    if (!ready || !ctrl) return;
    ctrl.setDecimals(symbol.decimals);
    ctrl.setWatermark(symbol.name, interval.label);
  }, [ready, symbol.name, symbol.decimals, interval.label]);

  useEffect(() => {
    if (ready) ctrlRef.current?.setChartType(chartType);
  }, [ready, chartType]);

  useEffect(() => {
    if (ready) ctrlRef.current?.setIndicators(indicators);
  }, [ready, indicators]);

  useEffect(() => {
    if (ready) ctrlRef.current?.setScaleMode(t.scaleMode);
  }, [ready, t.scaleMode]);

  useEffect(() => {
    if (ready) ctrlRef.current?.setGrid(t.showGrid);
  }, [ready, t.showGrid]);

  useEffect(() => {
    if (ready) ctrlRef.current?.setAppearance(t.appearance);
  }, [ready, t.appearance]);

  // ------------------------------------------------------------- replay engine
  const step = useCallback((dir: 1 | -1) => {
    const r = replayRef.current;
    const ctrl = ctrlRef.current;
    if (!r || !ctrl) return false;
    if (dir > 0) {
      if (r.idx >= r.all.length - 1) return false;
      r.idx++;
      ctrl.updateBar(r.all[r.idx]);
    } else {
      if (r.idx <= 1) return false;
      r.idx--;
      ctrl.setBars(r.all.slice(0, r.idx + 1));
    }
    setRp((s) => ({ ...s, idx: r.idx }));
    return true;
  }, []);

  useEffect(() => {
    startReplayRef.current = (time: number) => {
      const ctrl = ctrlRef.current;
      if (!ctrl) return;
      const all = ctrl.bars.slice();
      if (all.length < 5) {
        t.toast("info", "Not enough loaded history to start a replay yet.");
        return;
      }
      let idx = 0;
      for (let i = 0; i < all.length; i++) {
        if (all[i].time <= time) idx = i;
        else break;
      }
      if (idx >= all.length - 2) {
        t.toast("info", "Pick an earlier bar so there is history left to replay.");
        return;
      }
      replayRef.current = { all, idx };
      ctrl.setBars(all.slice(0, idx + 1));
      ctrl.scrollToRealtime();
      setRp((s) => ({ playing: false, speed: s.speed, idx, total: all.length }));
      setRTrades([]);
      setRRealized(0);
      t.setTool("cursor");
      t.setReplayMode("active");
    };
  });

  // auto-play timer
  useEffect(() => {
    if (!replayActive || !rp.playing) return;
    const id = setInterval(() => {
      if (!step(1)) {
        setRp((s) => ({ ...s, playing: false }));
        t.toast("info", "Replay reached the latest bar.");
      }
    }, SPEEDS[rp.speed].ms);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayActive, rp.playing, rp.speed, step]);

  // clean up replay state whenever the mode leaves "active"
  useEffect(() => {
    if (t.replayMode !== "active" && replayRef.current) {
      replayRef.current = null;
      setRp((s) => ({ ...s, playing: false }));
    }
  }, [t.replayMode]);

  // switching market / timeframe ends the replay
  useEffect(() => {
    if (replayRef.current) {
      latest.current.setReplayMode("off");
      t.toast("info", "Replay stopped — market or timeframe changed.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol.symbol, interval.id]);

  // picking a drawing tool cancels "select start bar"
  useEffect(() => {
    if (t.replayMode === "select" && t.tool !== "cursor") t.setReplayMode("off");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.tool]);

  // keyboard hooks (Space / arrows) dispatched from the global shortcut handler
  useEffect(() => {
    const toggle = () => {
      if (latest.current.replayMode === "active") setRp((s) => ({ ...s, playing: !s.playing }));
    };
    const stepEv = (e: Event) => {
      if (latest.current.replayMode !== "active") return;
      setRp((s) => ({ ...s, playing: false }));
      step(((e as CustomEvent<number>).detail ?? 1) > 0 ? 1 : -1);
    };
    window.addEventListener("sx:replay-toggle", toggle);
    window.addEventListener("sx:replay-step", stepEv);
    return () => {
      window.removeEventListener("sx:replay-toggle", toggle);
      window.removeEventListener("sx:replay-step", stepEv);
    };
  }, [step]);

  const replayPrice =
    replayActive && replayRef.current ? (replayRef.current.all[rp.idx]?.close ?? null) : null;
  const replayBar = replayActive && replayRef.current ? replayRef.current.all[rp.idx] : null;

  const placeReplayTrade = (side: "buy" | "sell") => {
    if (replayPrice === null) return;
    setRTrades((l) => [...l, { id: Date.now() + l.length, side, qty: t.quantity, entry: replayPrice }]);
  };
  const replayOpenPnl =
    replayPrice === null
      ? 0
      : rTrades.reduce(
          (s, tr) => s + (tr.side === "buy" ? replayPrice - tr.entry : tr.entry - replayPrice) * tr.qty,
          0,
        );
  const closeAllReplay = () => {
    setRRealized((r) => r + replayOpenPnl);
    setRTrades([]);
  };

  // ------------------------------------------------------------- drawings
  useEffect(() => {
    if (ready) dmRef.current?.setDrawings(loadDrawings(symbol.symbol), symbol.symbol);
  }, [ready, symbol.symbol]);
  useEffect(() => {
    dmRef.current?.setTool(t.replayMode === "select" ? "replay" : t.tool);
  }, [ready, t.tool, t.replayMode]);
  useEffect(() => {
    if (dmRef.current) dmRef.current.magnet = t.magnet;
  }, [ready, t.magnet]);
  useEffect(() => {
    dmRef.current?.setVisible(t.drawingsVisible);
  }, [ready, t.drawingsVisible]);
  const firstClear = useRef(true);
  useEffect(() => {
    if (firstClear.current) {
      firstClear.current = false;
      return;
    }
    dmRef.current?.clearAll();
  }, [t.clearTick]);

  // ------------------------------------------------------------- price lines
  const levels = useMemo<Level[]>(() => {
    const out: Level[] = [];
    if (replayActive) {
      for (const tr of rTrades) {
        const pnl =
          replayPrice === null
            ? null
            : (tr.side === "buy" ? replayPrice - tr.entry : tr.entry - replayPrice) * tr.qty;
        out.push({
          id: `r${tr.id}`,
          price: tr.entry,
          title: `${tr.side === "buy" ? "Long" : "Short"} ${tr.qty}${pnl !== null ? `  ${fmtSigned(pnl)}` : ""}`,
          color: pnl === null ? "#ffffff" : pnl >= 0 ? UP : DOWN,
        });
      }
      return out;
    }
    for (const p of t.portfolio.positions) {
      if (p.symbol !== symbol.symbol) continue;
      const dir = p.side === "buy" ? "Long" : "Short";
      if (p.status === "open" && p.entryPrice !== null) {
        const pnl = acct.pnl[p.id];
        out.push({
          id: `e${p.id}`,
          price: p.entryPrice,
          title: `${dir} ${p.quantity}${pnl != null ? `  ${fmtSigned(pnl)}` : ""}`,
          color: pnl == null ? "#ffffff" : pnl >= 0 ? UP : DOWN,
        });
        if (p.stopLoss) out.push({ id: `s${p.id}`, price: p.stopLoss, title: "SL", color: DOWN, dashed: true });
        if (p.takeProfit) out.push({ id: `t${p.id}`, price: p.takeProfit, title: "TP", color: UP, dashed: true });
      } else if (p.status === "pending" && p.triggerPrice !== null) {
        out.push({
          id: `p${p.id}`,
          price: p.triggerPrice,
          title: `${p.orderType} ${p.side} ${p.quantity}`,
          color: "#ff9800",
          dashed: true,
        });
      }
    }
    for (const a of t.alerts) {
      if (a.symbol === symbol.symbol && a.triggeredAt === null) {
        out.push({ id: `a${a.id}`, price: a.price, title: "Alert", color: "#f0b90b", dashed: true });
      }
    }
    return out;
  }, [t.portfolio.positions, t.alerts, acct.pnl, symbol.symbol, replayActive, rTrades, replayPrice]);

  useEffect(() => {
    const key = JSON.stringify(levels);
    if (key === lastLevels.current) return;
    lastLevels.current = key;
    ctrlRef.current?.setLevels(levels);
  }, [levels, ready]);

  // ------------------------------------------------------------- render
  const bar = legend?.bar ?? null;
  const change = bar && legend?.prevClose != null ? bar.close - legend.prevClose : null;
  const changePct = change !== null && legend?.prevClose ? (change / legend.prevClose) * 100 : null;
  const up = bar ? bar.close >= bar.open : true;
  const col = up ? "text-tv-up" : "text-tv-down";
  const d = symbol.decimals;
  const lastClose =
    market.quotes[symbol.symbol]?.price ?? ctrlRef.current?.bars.at(-1)?.close ?? menu?.price ?? 0;

  const sendPositionToTicket = (dr: Drawing) => {
    const [e, tg, st] = dr.points;
    const side = dr.type === "long" ? "buy" : "sell";
    const q = market.quotes[symbol.symbol];
    const ref = q ? (side === "buy" ? q.ask : q.bid) : lastClose;
    let type: OrderType = "market";
    if (Math.abs(e.price - ref) > ref * 0.0001) {
      type = side === "buy" ? (e.price < ref ? "limit" : "stop") : e.price > ref ? "limit" : "stop";
    }
    t.prefillTicket({
      side,
      type,
      price: Number(e.price.toFixed(d)),
      stopLoss: Number(st.price.toFixed(d)),
      takeProfit: Number(tg.price.toFixed(d)),
    });
    t.toast("info", `Order ticket filled from your ${dr.type} position — review it, then submit.`);
  };

  const chartMenuItems = menu && (
    <div
      ref={menuRef}
      style={{ left: menu.x, top: menu.y }}
      className="pop-in absolute z-30 w-[248px] overflow-hidden rounded-lg border border-tv-border bg-tv-panel py-1 text-[13px] shadow-2xl shadow-black"
    >
      <div className="tabular px-3 py-1.5 text-[11px] uppercase tracking-wide text-tv-muted">
        Price {fmtPrice(menu.price, d)}
      </div>
      <MenuItem
        onClick={() => {
          t.addAlert(symbol.symbol, Number(menu.price.toFixed(d)), lastClose);
          setMenu(null);
        }}
      >
        <Bell className="h-4 w-4 text-tv-muted" /> Add alert at {fmtPrice(menu.price, d)}
      </MenuItem>
      {!replayActive &&
        (menu.price < lastClose
          ? ([
              ["buy", "limit", "Buy limit", "text-tv-up"],
              ["sell", "stop", "Sell stop", "text-tv-down"],
            ] as const)
          : ([
              ["sell", "limit", "Sell limit", "text-tv-down"],
              ["buy", "stop", "Buy stop", "text-tv-up"],
            ] as const)
        ).map(([side, type, label, tone]) => (
          <MenuItem
            key={label}
            onClick={() => {
              t.prefillTicket({ side, type, price: Number(menu.price.toFixed(d)) });
              setMenu(null);
            }}
          >
            <span className={cn("w-4 text-center font-bold", tone)}>{side === "buy" ? "▲" : "▼"}</span>
            {label} @ {fmtPrice(menu.price, d)}
          </MenuItem>
        ))}
      <MenuItem
        onClick={() => {
          dmRef.current?.addDrawing({
            type: "hline",
            points: [{ time: ctrlRef.current?.bars.at(-1)?.time ?? 0, price: menu.price }],
            color: "#ff9800",
            width: 1,
          });
          setMenu(null);
        }}
      >
        <Minus className="h-4 w-4 text-tv-muted" /> Add horizontal line
      </MenuItem>
      {menu.time !== null && !replayActive && (
        <MenuItem
          onClick={() => {
            startReplayRef.current(menu.time!);
            setMenu(null);
          }}
        >
          <Rewind className="h-4 w-4 text-tv-muted" /> Replay from this bar
        </MenuItem>
      )}
      <div className="my-1 h-px bg-tv-border" />
      <MenuItem
        onClick={() => {
          void navigator.clipboard?.writeText(menu.price.toFixed(d));
          t.toast("info", "Price copied");
          setMenu(null);
        }}
      >
        <Copy className="h-4 w-4 text-tv-muted" /> Copy price
      </MenuItem>
      <MenuItem
        onClick={() => {
          ctrlRef.current?.resetView();
          setMenu(null);
        }}
      >
        <RotateCcw className="h-4 w-4 text-tv-muted" /> Reset chart view
      </MenuItem>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-tv-bg">
      <div className="relative min-h-0 flex-1">
        <div ref={wrapRef} className="absolute inset-0 overflow-hidden" />

        {!replayActive && !interval.ticks && <Countdown ctrlRef={ctrlRef} seconds={interval.granularity} />}

        {/* legend + quick trade */}
        <div className="pointer-events-none absolute left-3 top-2 z-10 flex max-w-[calc(100%-90px)] flex-col items-start gap-1.5 text-[12px]">
          <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex items-center gap-2 font-medium text-white">
              <SymbolBadge symbol={symbol} size={18} />
              <span className="text-[13px]">{symbol.name}</span>
              <span className="text-tv-muted">· {interval.short}</span>
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  replayActive
                    ? "bg-tv-orange"
                    : feedStatus === "open"
                      ? "pulse-dot bg-tv-up"
                      : "bg-tv-orange",
                )}
                title={replayActive ? "Replay" : feedStatus === "open" ? "Live" : "Reconnecting"}
              />
              {replayActive && (
                <span className="rounded bg-tv-orange/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-tv-orange">
                  Replay
                </span>
              )}
            </span>
            {bar && (
              <span className={cn("tabular flex flex-wrap gap-x-2.5", col)}>
                {!interval.ticks && (
                  <>
                    <span><span className="text-tv-muted">O</span> {fmtPrice(bar.open, d)}</span>
                    <span><span className="text-tv-muted">H</span> {fmtPrice(bar.high, d)}</span>
                    <span><span className="text-tv-muted">L</span> {fmtPrice(bar.low, d)}</span>
                  </>
                )}
                <span><span className="text-tv-muted">{interval.ticks ? "Price" : "C"}</span> {fmtPrice(bar.close, d)}</span>
                {change !== null && (
                  <span>
                    {fmtSigned(change, d)} ({changePct !== null ? `${changePct >= 0 ? "+" : "−"}${Math.abs(changePct).toFixed(2)}%` : ""})
                  </span>
                )}
              </span>
            )}
          </div>

          <QuickTrade
            replay={
              replayActive
                ? { price: replayPrice, onTrade: placeReplayTrade }
                : null
            }
          />

          {legend?.indicators.map((ind) => (
            <div key={ind.id} className="group pointer-events-auto flex items-center gap-2 tabular">
              <span className="text-tv-text">{ind.label}</span>
              {ind.values.map((v, i) => (
                <span key={i} style={{ color: ind.color }}>{v}</span>
              ))}
              <button
                onClick={() => t.removeIndicator(ind.id)}
                className="hidden rounded p-0.5 text-tv-muted hover:bg-tv-hover hover:text-white group-hover:block"
                title="Remove indicator"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <FavoritesBar history={history} />

        {/* drawing style toolbar */}
        {selected && (selected.type === "long" || selected.type === "short") && (
          <PositionToolbar
            drawing={selected}
            dm={dmRef.current}
            decimals={d}
            qty={t.quantity}
            onSend={() => sendPositionToTicket(selected)}
          />
        )}
        {selected && selected.type !== "long" && selected.type !== "short" && (
          <div className="pop-in absolute right-24 top-[84px] z-20 flex items-center gap-1 rounded-lg border border-tv-border bg-tv-panel p-1 shadow-xl shadow-black/40">
            {SWATCHES.map((c) => (
              <button
                key={c}
                onClick={() => dmRef.current?.updateSelected({ color: c })}
                className={cn(
                  "h-5 w-5 rounded-full border-2",
                  selected.color === c ? "border-white ring-1 ring-black" : "border-transparent",
                )}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
              />
            ))}
            <label
              title="Custom colour"
              className="relative h-5 w-5 cursor-pointer overflow-hidden rounded-full border-2 border-tv-border"
              style={{ background: "conic-gradient(#f23645, #f0b90b, #2ecc71, #26c6da, #b388ff, #ff5c8a, #f23645)" }}
            >
              <input
                type="color"
                value={selected.color}
                onChange={(e) => dmRef.current?.updateSelected({ color: e.target.value })}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                aria-label="Custom colour"
              />
            </label>
            <span className="mx-1 h-5 w-px bg-tv-border" />
            {[1, 2, 3, 4].map((w) => (
              <button
                key={w}
                onClick={() => dmRef.current?.updateSelected({ width: w })}
                className={cn(
                  "flex h-6 w-7 items-center justify-center rounded hover:bg-tv-hover",
                  selected.width === w && "bg-tv-hover",
                )}
                aria-label={`Line width ${w}`}
              >
                <span className="block w-4 rounded bg-tv-text" style={{ height: w }} />
              </button>
            ))}
            <span className="mx-1 h-5 w-px bg-tv-border" />
            <button
              onClick={() => dmRef.current?.deleteSelected()}
              className="flex h-6 w-7 items-center justify-center rounded text-tv-muted hover:bg-tv-hover hover:text-tv-down"
              title="Delete drawing (Del)"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* replay: choose start bar */}
        {t.replayMode === "select" && (
          <div className="pop-in absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-tv-border bg-tv-panel px-4 py-2 text-[12px] text-white shadow-2xl shadow-black">
            <Rewind className="h-4 w-4" />
            Click a bar on the chart to start the replay
            <button
              onClick={() => t.setReplayMode("off")}
              className="rounded-full border border-tv-border px-2.5 py-0.5 font-semibold hover:bg-tv-hover"
            >
              Cancel
            </button>
          </div>
        )}

        {/* replay: transport controls */}
        {replayActive && (
          <div className="pop-in absolute bottom-4 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-tv-border bg-tv-panel px-2 py-1.5 shadow-2xl shadow-black">
            <span className="flex items-center gap-1.5 pl-2 pr-1 text-[12px] font-bold text-white">
              <Rewind className="h-4 w-4" /> Replay
            </span>
            <span className="mx-1 h-5 w-px bg-tv-border" />
            <button
              onClick={() => step(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-tv-hover"
              title="Previous bar (←)"
            >
              <StepBack className="h-4 w-4" />
            </button>
            <button
              onClick={() => setRp((s) => ({ ...s, playing: !s.playing }))}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white text-black hover:bg-accent-hover"
              title="Play / pause (Space)"
            >
              {rp.playing ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="h-4 w-4" fill="currentColor" />}
            </button>
            <button
              onClick={() => {
                setRp((s) => ({ ...s, playing: false }));
                step(1);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-tv-hover"
              title="Next bar (→)"
            >
              <StepForward className="h-4 w-4" />
            </button>
            <button
              onClick={() => setRp((s) => ({ ...s, speed: (s.speed + 1) % SPEEDS.length }))}
              className="h-8 min-w-12 rounded-md px-2 text-[12px] font-semibold hover:bg-tv-hover"
              title="Replay speed"
            >
              {SPEEDS[rp.speed].label}
            </button>
            <span className="mx-1 h-5 w-px bg-tv-border" />
            <span className="tabular px-1 text-[11px] text-tv-muted">
              {replayBar ? new Date(replayBar.time * 1000).toISOString().slice(5, 16).replace("T", " ") : ""} UTC ·{" "}
              {rp.idx + 1}/{rp.total}
            </span>
            <span className="mx-1 h-5 w-px bg-tv-border" />
            <span className="tabular px-1 text-[12px]">
              <span className="text-tv-muted">Open </span>
              <b className={replayOpenPnl >= 0 ? "text-tv-up" : "text-tv-down"}>{fmtMoney(replayOpenPnl, true)}</b>
              <span className="ml-2 text-tv-muted">Realised </span>
              <b className={rRealized >= 0 ? "text-tv-up" : "text-tv-down"}>{fmtMoney(rRealized, true)}</b>
            </span>
            {rTrades.length > 0 && (
              <button
                onClick={closeAllReplay}
                className="h-7 rounded-md border border-tv-border px-2 text-[11px] font-semibold hover:bg-tv-hover"
              >
                Close {rTrades.length}
              </button>
            )}
            <span className="mx-1 h-5 w-px bg-tv-border" />
            <button
              onClick={() => t.setReplayMode("off")}
              className="flex h-8 items-center gap-1 rounded-md px-2 text-[12px] font-semibold hover:bg-tv-hover"
              title="Back to live data"
            >
              <X className="h-4 w-4" /> Exit
            </button>
          </div>
        )}

        {chartMenuItems}

        {/* states */}
        {status === "loading" && !replayActive && (
          <LoadingState name={symbol.name} onRetry={() => setNonce((n) => n + 1)} />
        )}
        {status === "error" && !replayActive && (
          <div className="absolute inset-0 z-10 flex items-center justify-center">
            <div className="max-w-sm rounded-lg border border-tv-border bg-tv-panel px-5 py-4 text-center shadow-xl">
              <WifiOff className="mx-auto mb-2 h-6 w-6 text-tv-orange" />
              <div className="mb-1 font-semibold text-white">Can’t load this market</div>
              <div className="mb-3 text-[12px] text-tv-muted">{error}</div>
              <button
                onClick={() => {
                  feed.reconnect();
                  setNonce((n) => n + 1);
                }}
                className="rounded-md bg-accent px-4 py-1.5 font-semibold text-black hover:bg-accent-hover"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {!atEnd && status === "ready" && !replayActive && (
          <button
            onClick={() => ctrlRef.current?.scrollToRealtime()}
            className="absolute bottom-9 right-[76px] z-10 flex h-8 w-8 items-center justify-center rounded-full border border-tv-border bg-tv-panel text-tv-text shadow-lg hover:bg-tv-hover"
            title="Jump to latest"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* footer strip */}
      <div className="flex h-6 shrink-0 items-center justify-between border-t border-tv-border bg-tv-bg px-3 text-[11px] text-tv-muted">
        <span className="flex items-center gap-1.5">
          {replayActive ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-tv-orange" /> Replay mode — live data paused
            </>
          ) : feedStatus === "open" ? (
                          <>
                <span className="h-1.5 w-1.5 rounded-full bg-tv-up" />
                <span className="hidden sm:inline">Live market data</span>
              </>
          ) : (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-tv-orange" /> Reconnecting…
              <button onClick={() => feed.reconnect()} className="text-white hover:underline">
                retry now
              </button>
            </>
          )}
        </span>
        <span className="flex items-center gap-3">
          <span
            key={savedTick}
            className={cn(
              "pop-in flex items-center gap-1",
              savedTick > 0 ? "text-tv-up" : "text-tv-muted",
            )}
            title="Drawings, colours and positions autosave to this device, per market"
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", savedTick > 0 ? "bg-tv-up" : "bg-tv-muted")} />
            <span className="hidden sm:inline">{savedTick > 0 ? "Autosaved" : "Autosave on"}</span>
          </span>
          <span className="tabular">{fmtUtcClock(now)} (UTC)</span>
          <span className="flex items-center gap-0.5">
            <button
              onClick={() => t.setScaleMode(t.scaleMode === "percent" ? "normal" : "percent")}
              className={cn("rounded px-1.5 py-0.5 hover:bg-tv-hover hover:text-white", t.scaleMode === "percent" && "bg-tv-hover text-white")}
              title="Percentage scale"
            >
              %
            </button>
            <button
              onClick={() => t.setScaleMode(t.scaleMode === "log" ? "normal" : "log")}
              className={cn("rounded px-1.5 py-0.5 hover:bg-tv-hover hover:text-white", t.scaleMode === "log" && "bg-tv-hover text-white")}
              title="Logarithmic scale"
            >
              log
            </button>
            <button
              onClick={() => ctrlRef.current?.resetView()}
              className="rounded px-1.5 py-0.5 hover:bg-tv-hover hover:text-white"
              title="Auto-fit & reset view"
            >
              auto
            </button>
          </span>
        </span>
      </div>
    </div>
  );
}

/** Shown while a chart is loading; offers a manual retry once it takes too long. */
function LoadingState({ name, onRetry }: { name: string; onRetry: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(id);
  }, [name]);
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <div className="flex flex-col items-center gap-2 rounded-lg border border-tv-border bg-tv-panel/95 px-5 py-4 text-tv-muted shadow-xl">
        <div className="flex items-center gap-3">
          <Spinner /> Loading {name}…
        </div>
        {slow && (
          <button
            onClick={onRetry}
            className="pointer-events-auto rounded-md border border-tv-border px-3 py-1 text-[12px] font-semibold text-white hover:bg-tv-hover"
          >
            Taking too long? Retry
          </button>
        )}
      </div>
    </div>
  );
}

function QuickTrade({
  replay,
}: {
  replay: { price: number | null; onTrade: (side: "buy" | "sell") => void } | null;
}) {
  const t = useTerminal();
  const market = useMarket();
  const q = market.quotes[t.symbol.symbol];
  const d = t.symbol.decimals;
  const sell = replay ? replay.price : (q?.bid ?? null);
  const buy = replay ? replay.price : (q?.ask ?? null);
  const go = (side: "buy" | "sell") => {
    if (replay) {
      replay.onTrade(side);
      return;
    }
    void t.submitOrder({
      symbol: t.symbol.symbol,
      symbolName: t.symbol.name,
      side,
      orderType: "market",
      quantity: t.quantity,
    });
  };
  return (
    <div className="pointer-events-auto flex w-fit items-stretch overflow-hidden rounded-md border border-tv-border bg-tv-panel/95 text-white shadow-lg shadow-black/30">
      <button
        onClick={() => go("sell")}
        disabled={sell === null}
        className="flex min-w-[88px] flex-col items-start bg-tv-down/90 px-2.5 py-1 leading-tight transition-colors hover:bg-tv-down disabled:opacity-50"
      >
        <span className="text-[10px] font-semibold uppercase tracking-wide opacity-90">
          {replay ? "Sell (sim)" : "Sell"}
        </span>
        <span className="tabular text-[13px] font-semibold">{sell !== null ? fmtPrice(sell, d) : "—"}</span>
      </button>
      <QtyInput value={t.quantity} onChange={t.setQuantity} compact className="rounded-none border-0 border-x border-tv-border" />
      <button
        onClick={() => go("buy")}
        disabled={buy === null}
        className="flex min-w-[88px] flex-col items-end bg-tv-up px-2.5 py-1 leading-tight transition-colors hover:bg-[#0aab8f] disabled:opacity-50"
      >
        <span className="text-[10px] font-semibold uppercase tracking-wide opacity-90">
          {replay ? "Buy (sim)" : "Buy"}
        </span>
        <span className="tabular text-[13px] font-semibold">{buy !== null ? fmtPrice(buy, d) : "—"}</span>
      </button>
    </div>
  );
}

