"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useMarket, type DayStats, type Quote } from "@/lib/market-store";
import { fmtPct, fmtPrice, fmtSigned } from "@/lib/format";
import { LEVERAGE, MIN_QTY } from "@/lib/trading-config";
import { useTerminal } from "./state";
import { SymbolBadge, cn } from "./ui";

const short = (name: string) => name.replace(/ Index$/, "");

function chg(q?: Quote, st?: DayStats) {
  if (!q || !st || !st.open) return null;
  const diff = q.price - st.open;
  return { diff, pct: (diff / st.open) * 100 };
}

export default function Watchlist() {
  const t = useTerminal();
  const market = useMarket();
  const [sort, setSort] = useState<{ key: "name" | "last" | "chg"; dir: 1 | -1 } | null>(null);

  const rows = useMemo(() => {
    if (!sort) return t.watchlist;
    const val = (code: string) => {
      const q = market.quotes[code];
      if (sort.key === "name") return t.symbolByCode(code).name;
      if (sort.key === "last") return q?.price ?? -Infinity;
      return chg(q, market.stats[code])?.pct ?? -Infinity;
    };
    return [...t.watchlist].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      const r =
        typeof va === "string"
          ? va.localeCompare(vb as string, undefined, { numeric: true })
          : (va as number) - (vb as number);
      return r * sort.dir;
    });
  }, [sort, t, market]);

  const head = (key: "name" | "last" | "chg", label: string, right?: boolean) => (
    <button
      onClick={() =>
        setSort((s) =>
          !s || s.key !== key ? { key, dir: key === "name" ? 1 : -1 } : s.dir === (key === "name" ? 1 : -1) ? { key, dir: (s.dir * -1) as 1 | -1 } : null,
        )
      }
      className={cn("flex items-center gap-0.5 uppercase hover:text-white", right && "justify-end", sort?.key === key && "text-white")}
    >
      {label}
      {sort?.key === key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
    </button>
  );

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
        <h3 className="text-[13px] font-bold uppercase tracking-wide text-white">Watchlist</h3>
        <button
          onClick={() => t.setModal("search-add")}
          className="flex h-7 w-7 items-center justify-center rounded-md text-tv-text hover:bg-tv-hover"
          title="Add symbol"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      <div className="grid shrink-0 grid-cols-[1fr_84px_60px] gap-1 border-b border-tv-border px-3 py-1.5 text-[11px] uppercase text-tv-muted">
        {head("name", "Symbol")}
        {head("last", "Last", true)}
        {head("chg", "Chg%", true)}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {t.watchlist.length === 0 && (
          <div className="p-6 text-center text-[12px] text-tv-muted">
            Your watchlist is empty.
            <button className="mt-2 block w-full text-accent hover:underline" onClick={() => t.setModal("search-add")}>
              Add a market
            </button>
          </div>
        )}
        {rows.map((code) => {
          const s = t.symbolByCode(code);
          const q = market.quotes[code];
          const c = chg(q, market.stats[code]);
          const active = code === t.symbol.symbol;
          return (
            <div
              key={code}
              onClick={() => t.setSymbol(code)}
              className={cn(
                "group relative grid cursor-pointer grid-cols-[1fr_84px_60px] items-center gap-1 border-l-2 px-3 py-[7px] text-[12.5px] hover:bg-tv-hover/70",
                active ? "border-accent bg-tv-hover/60" : "border-transparent",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <SymbolBadge symbol={s} size={22} />
                <span className="truncate text-[12px] font-semibold text-white">{short(s.name)}</span>
              </span>
              <span className="tabular text-right text-white">
                {q ? (
                  <span
                    key={q.epoch}
                    className={cn("rounded px-1", q.dir > 0 ? "flash-up" : q.dir < 0 ? "flash-down" : "")}
                  >
                    {fmtPrice(q.price, s.decimals)}
                  </span>
                ) : (
                  <span className="text-tv-muted">—</span>
                )}
              </span>
              <span className={cn("tabular text-right", c ? (c.diff >= 0 ? "text-tv-up" : "text-tv-down") : "text-tv-muted")}>
                {c ? fmtPct(c.pct) : "—"}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  t.toggleWatch(code);
                }}
                className="absolute right-1 top-1/2 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded bg-tv-panel text-tv-muted hover:text-white group-hover:flex"
                title="Remove from watchlist"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      <SymbolDetails />
    </div>
  );
}

function Row({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className="flex items-center justify-between py-[5px]">
      <span className="text-tv-muted">{label}</span>
      <span className={cn("tabular text-white", className)}>{value}</span>
    </div>
  );
}

function SymbolDetails() {
  const t = useTerminal();
  const market = useMarket();
  const s = t.symbol;
  const q = market.quotes[s.symbol];
  const st = market.stats[s.symbol];
  const c = chg(q, st);
  const d = s.decimals;
  const up = c ? c.diff >= 0 : true;

  return (
    <div className="shrink-0 border-t border-tv-border bg-tv-bg/60 px-3 pb-3 pt-3">
      <div className="mb-1 flex items-center gap-2">
        <SymbolBadge symbol={s} size={26} />
        <div className="min-w-0">
          <div className="truncate text-[14px] font-bold text-white">{s.name}</div>
          <div className="text-[11px] text-tv-muted">
            {s.symbol} · {s.group}
          </div>
        </div>
      </div>
      <div className="mb-2 flex items-baseline gap-2">
        <span className="tabular text-[26px] font-semibold leading-tight text-white">
          {q ? fmtPrice(q.price, d) : "—"}
        </span>
        {c && (
          <span className={cn("tabular text-[13px] font-medium", up ? "text-tv-up" : "text-tv-down")}>
            {fmtSigned(c.diff, d)} {fmtPct(c.pct)}
          </span>
        )}
      </div>
      <div className="divide-y divide-tv-border/60 text-[12px]">
        <Row label="Bid" value={q ? fmtPrice(q.bid, d) : "—"} className="text-tv-down" />
        <Row label="Ask" value={q ? fmtPrice(q.ask, d) : "—"} className="text-tv-up" />
        <Row label="Spread" value={q ? fmtPrice(q.ask - q.bid, d) : "—"} />
        <Row label="Day high" value={st ? fmtPrice(st.high, d) : "—"} />
        <Row label="Day low" value={st ? fmtPrice(st.low, d) : "—"} />
        <Row label="Leverage · min size" value={`1:${LEVERAGE} · ${MIN_QTY}`} />
      </div>
    </div>
  );
}
