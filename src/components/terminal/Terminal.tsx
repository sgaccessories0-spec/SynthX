"use client";

import { useEffect, useRef } from "react";
import type { Tool } from "@/lib/chart/drawings";
import { fmtPrice } from "@/lib/format";
import { useMarket, useWatchSymbols } from "@/lib/market-store";
import { beep } from "@/lib/sound";
import BottomPanel from "./BottomPanel";
import ChartPane from "./ChartPane";
import LeftToolbar from "./LeftToolbar";
import Modals from "./Modals";
import RightPanel from "./RightPanel";
import { TerminalProvider, useTerminal } from "./state";
import Toasts from "./Toasts";
import TopBar from "./TopBar";

const ALT_TOOLS: Record<string, Tool> = {
  KeyT: "trend",
  KeyA: "arrow",
  KeyH: "hline",
  KeyV: "vline",
  KeyR: "rect",
  KeyE: "ellipse",
  KeyF: "fib",
  KeyM: "measure",
  KeyX: "text",
  KeyL: "long",
  KeyO: "short",
};

/** Headless: fires price alerts when a live quote crosses the level. */
function AlertWatcher() {
  const t = useTerminal();
  const market = useMarket();
  const active = t.alerts.filter((a) => a.triggeredAt === null);
  useWatchSymbols(active.map((a) => a.symbol));
  const fired = useRef(new Set<string>());

  useEffect(() => {
    for (const a of active) {
      const q = market.quotes[a.symbol];
      if (!q || fired.current.has(a.id)) continue;
      const hit = a.dir === "above" ? q.price >= a.price : q.price <= a.price;
      if (!hit) continue;
      fired.current.add(a.id);
      t.triggerAlert(a.id);
      const s = t.symbolByCode(a.symbol);
      t.toast("info", `🔔 ${s.name} ${a.dir === "above" ? "rose to" : "fell to"} ${fmtPrice(a.price, s.decimals)}`);
      beep("alert");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [market]);

  return null;
}

function Layout() {
  const t = useTerminal();
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  });

  // Keep live quotes flowing for everything the user can see or trade.
  useWatchSymbols([
    t.symbol.symbol,
    ...t.watchlist,
    ...t.portfolio.positions.map((p) => p.symbol),
  ]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const cur = tRef.current;
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === "k") {
          e.preventDefault();
          cur.setModal("search");
        } else if (k === "z") {
          e.preventDefault();
          window.dispatchEvent(new Event(e.shiftKey ? "sx:redo" : "sx:undo"));
        } else if (k === "y") {
          e.preventDefault();
          window.dispatchEvent(new Event("sx:redo"));
        }
        return;
      }
      if (e.altKey) {
        const tool = ALT_TOOLS[e.code];
        if (tool) {
          e.preventDefault();
          cur.setTool(cur.tool === tool ? "cursor" : tool);
        } else if (e.code === "KeyI") {
          e.preventDefault();
          cur.setModal("indicators");
        } else if (e.code === "KeyP") {
          e.preventDefault();
          cur.setReplayMode(cur.replayMode === "off" ? "select" : "off");
        } else if (e.code === "KeyS") {
          e.preventDefault();
          window.dispatchEvent(new Event("sx:screenshot"));
        }
        return;
      }
      if (e.key === "?") {
        cur.setModal("shortcuts");
      } else if (e.key === "/") {
        e.preventDefault();
        cur.setModal("search");
      } else if (cur.replayMode === "active") {
        if (e.code === "Space") {
          e.preventDefault();
          window.dispatchEvent(new Event("sx:replay-toggle"));
        } else if (e.code === "ArrowRight" || e.code === "ArrowLeft") {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("sx:replay-step", { detail: e.code === "ArrowRight" ? 1 : -1 }));
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-dvh w-full select-none flex-col overflow-hidden bg-tv-bg text-tv-text">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <LeftToolbar />
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <ChartPane />
          </div>
          <BottomPanel />
        </main>
        <RightPanel />
      </div>
      <AlertWatcher />
      <Modals />
      <Toasts />
    </div>
  );
}

export default function Terminal() {
  return (
    <TerminalProvider>
      <Layout />
    </TerminalProvider>
  );
}
