"use client";

import { Bell, BellRing, Trash2, X } from "lucide-react";
import { useState } from "react";
import { fmtDateTime, fmtPrice } from "@/lib/format";
import { useMarket } from "@/lib/market-store";
import { useTerminal } from "./state";
import { SymbolBadge, cn, inputCls } from "./ui";

export default function AlertsPanel() {
  const t = useTerminal();
  const market = useMarket();
  const s = t.symbol;
  const q = market.quotes[s.symbol];
  const d = s.decimals;
  const [price, setPrice] = useState("");

  const create = () => {
    const p = Number(price);
    if (!Number.isFinite(p) || p <= 0 || !q) return;
    t.addAlert(s.symbol, p, q.price);
    setPrice("");
  };
  const offset = (pct: number) => {
    if (q) setPrice((q.price * (1 + pct / 100)).toFixed(d));
  };

  const active = t.alerts.filter((a) => a.triggeredAt === null);
  const done = t.alerts.filter((a) => a.triggeredAt !== null).reverse();

  const row = (a: (typeof t.alerts)[number], fired: boolean) => {
    const sym = t.symbolByCode(a.symbol);
    return (
      <div key={a.id} className={cn("flex items-center gap-2.5 border-b border-tv-border/50 px-3 py-2.5", fired && "opacity-60")}>
        <SymbolBadge symbol={sym} size={22} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-white">{sym.name}</div>
          <div className="tabular text-[12px] text-tv-muted">
            {a.dir === "above" ? "Rises to" : "Falls to"} <b className="text-white">{fmtPrice(a.price, sym.decimals)}</b>
            {fired && a.triggeredAt ? ` · fired ${fmtDateTime(new Date(a.triggeredAt).toISOString())}` : ""}
          </div>
        </div>
        <button
          onClick={() => t.removeAlert(a.id)}
          className="rounded p-1.5 text-tv-muted hover:bg-tv-hover hover:text-tv-down"
          title="Delete alert"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative flex h-11 shrink-0 items-center justify-between border-b border-tv-border pl-3 pr-9 md:pr-3">
        <button
          onClick={() => t.setRightTab(null)}
          aria-label="Close panel"
          className="absolute right-1.5 top-1.5 rounded p-1.5 text-tv-muted hover:bg-tv-hover hover:text-white md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 className="text-[13px] font-bold uppercase tracking-wide text-white">Alerts</h3>
        <span className="text-[11px] text-tv-muted">{active.length} active</span>
      </div>

      <div className="space-y-2.5 border-b border-tv-border p-3">
        <div className="flex items-center gap-2 text-[12px] text-tv-muted">
          <SymbolBadge symbol={s} size={18} />
          <span className="truncate text-white">{s.name}</span>
          <span className="tabular ml-auto">{q ? fmtPrice(q.price, d) : "—"}</span>
        </div>
        <input
          type="number"
          step="any"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && create()}
          placeholder="Alert price"
          className={inputCls}
        />
        <div className="flex gap-1.5">
          {[-1, -0.5, 0.5, 1].map((p) => (
            <button
              key={p}
              onClick={() => offset(p)}
              className="flex-1 rounded-md border border-tv-border py-1 text-[11px] font-semibold text-tv-text hover:bg-tv-hover"
            >
              {p > 0 ? "+" : "−"}
              {Math.abs(p)}%
            </button>
          ))}
        </div>
        <button
          onClick={create}
          disabled={!price || !q}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent py-2.5 text-[13px] font-bold text-black hover:bg-accent-hover disabled:opacity-50"
        >
          <Bell className="h-4 w-4" /> Create alert
        </button>
        <p className="text-[11px] leading-snug text-tv-muted">
          You’ll get a sound and a notification when the price crosses your level while the platform is open. You can
          also right-click the chart to add one.
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {t.alerts.length === 0 && (
          <div className="flex flex-col items-center gap-2 p-8 text-center text-[12px] text-tv-muted">
            <BellRing className="h-8 w-8 opacity-50" />
            No alerts yet.
          </div>
        )}
        {active.map((a) => row(a, false))}
        {done.length > 0 && (
          <div className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase text-tv-muted">Triggered</div>
        )}
        {done.map((a) => row(a, true))}
      </div>
    </div>
  );
}
