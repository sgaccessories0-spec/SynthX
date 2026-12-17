"use client";

import { Check, Plus, Search, Star, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  APPEARANCE_PRESETS,
  COLOR_LABELS,
  DEFAULT_APPEARANCE,
  type Appearance,
  type AppearancePreset,
  type ColorKey,
} from "@/lib/appearance";
import { GROUP_ORDER, INDICATOR_CATALOG } from "@/lib/config";
import { fmtPct, fmtPrice } from "@/lib/format";
import { useMarket, useWatchSymbols } from "@/lib/market-store";
import { useTerminal } from "./state";
import { Field, Modal, Spinner, SymbolBadge, cn, inputCls } from "./ui";

const SWATCHES = ["#ffffff", "#ff9800", "#e91e63", "#26c6da", "#9c27b0", "#8bc34a", "#f23645", "#d9d9d9"];

// ------------------------------------------------------------------ symbol search
function SymbolSearch({ mode }: { mode: "select" | "add" }) {
  const t = useTerminal();
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("All");

  const groups = useMemo(
    () => ["All", ...GROUP_ORDER.filter((g) => t.symbols.some((s) => s.group === g))],
    [t.symbols],
  );
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return t.symbols.filter(
      (s) =>
        (group === "All" || s.group === group) &&
        (!needle || `${s.name} ${s.symbol} ${s.group}`.toLowerCase().includes(needle)),
    );
  }, [t.symbols, q, group]);

  const pick = (code: string) => {
    if (mode === "add") {
      t.toggleWatch(code);
    } else {
      t.setSymbol(code);
      t.setModal(null);
    }
  };

  return (
    <Modal
      title={mode === "add" ? "Add to watchlist" : "Symbol search"}
      onClose={() => t.setModal(null)}
      width={640}
    >
      <div className="space-y-3 border-b border-tv-border p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tv-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && list[0]) pick(list[0].symbol);
            }}
            placeholder="Search synthetic indices — e.g. Volatility 75, Boom, Jump…"
            className={cn(inputCls, "pl-9")}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g) => (
            <button
              key={g}
              onClick={() => setGroup(g)}
              className={cn(
                "rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                group === g
                  ? "border-accent bg-accent text-black"
                  : "border-tv-border text-tv-text hover:bg-tv-hover",
              )}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-[200px] flex-1 overflow-y-auto">
        {list.length === 0 && (
          <div className="p-10 text-center text-tv-muted">No markets match “{q}”.</div>
        )}
        {list.map((s) => {
          const starred = t.watchlist.includes(s.symbol);
          return (
            <div
              key={s.symbol}
              onClick={() => pick(s.symbol)}
              className="group flex cursor-pointer items-center gap-3 border-b border-tv-border/40 px-4 py-2.5 hover:bg-tv-hover"
            >
              <SymbolBadge symbol={s} size={28} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-white">{s.name}</div>
                <div className="text-[11px] text-tv-muted">{s.symbol}</div>
              </div>
              <span className="hidden text-[12px] text-tv-muted sm:block">{s.group}</span>
              {s.symbol === t.symbol.symbol && mode === "select" && (
                <Check className="h-4 w-4 text-accent" />
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  t.toggleWatch(s.symbol);
                }}
                className={cn(
                  "rounded p-1.5 hover:bg-tv-bg",
                  starred ? "text-tv-orange" : "text-tv-muted hover:text-white",
                )}
                title={starred ? "Remove from watchlist" : "Add to watchlist"}
              >
                <Star className="h-4 w-4" fill={starred ? "currentColor" : "none"} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="border-t border-tv-border px-4 py-2 text-[11px] text-tv-muted">
        {list.length} market{list.length === 1 ? "" : "s"} · Synthetic indices trade 24/7
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ indicators
function IndicatorsModal() {
  const t = useTerminal();
  return (
    <Modal title="Indicators" onClose={() => t.setModal(null)} width={600}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="border-b border-tv-border/60 px-4 pb-1 pt-3 text-[11px] font-semibold uppercase text-tv-muted">
          Available
        </div>
        {INDICATOR_CATALOG.map((c) => (
          <div
            key={c.type}
            className="flex items-center gap-3 border-b border-tv-border/40 px-4 py-2.5 hover:bg-tv-hover/50"
          >
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-white">{c.label}</div>
              <div className="text-[12px] text-tv-muted">
                {c.description} · {c.pane === "overlay" ? "on chart" : "separate pane"}
              </div>
            </div>
            <button
              onClick={() => t.addIndicator(c.type)}
              className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-[12px] font-semibold text-black hover:bg-accent-hover"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        ))}

        <div className="px-4 pb-1 pt-4 text-[11px] font-semibold uppercase text-tv-muted">
          On this chart ({t.indicators.length})
        </div>
        {t.indicators.length === 0 && (
          <div className="px-4 pb-5 text-[13px] text-tv-muted">No indicators yet — add one above.</div>
        )}
        {t.indicators.map((ind) => {
          const meta = INDICATOR_CATALOG.find((c) => c.type === ind.type)!;
          return (
            <div key={ind.id} className="flex flex-wrap items-center gap-3 border-t border-tv-border/40 px-4 py-2.5">
              <span className="h-3 w-3 rounded-full" style={{ background: ind.color }} />
              <span className="min-w-28 flex-1 font-medium text-white">{meta.label}</span>
              <label className="flex items-center gap-2 text-[12px] text-tv-muted">
                {ind.type === "macd" ? "Fast" : "Length"}
                <input
                  type="number"
                  min={2}
                  max={400}
                  value={ind.period}
                  onChange={(e) => {
                    const n = Math.round(Number(e.target.value));
                    if (n >= 2 && n <= 400) t.updateIndicator(ind.id, { period: n });
                  }}
                  className="w-16 rounded-md border border-tv-border bg-tv-bg px-2 py-1 text-center text-white outline-none focus:border-accent"
                />
              </label>
              {ind.type !== "macd" && ind.type !== "rsi" && (
                <div className="flex gap-1">
                  {SWATCHES.map((c) => (
                    <button
                      key={c}
                      onClick={() => t.updateIndicator(ind.id, { color: c })}
                      className={cn(
                        "h-4 w-4 rounded-full border-2",
                        ind.color === c ? "border-white" : "border-transparent",
                      )}
                      style={{ background: c }}
                      aria-label={`Colour ${c}`}
                    />
                  ))}
                </div>
              )}
              <button
                onClick={() => t.removeIndicator(ind.id)}
                className="rounded p-1.5 text-tv-muted hover:bg-tv-hover hover:text-tv-down"
                title="Remove"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ auth
function AuthModal({ initial }: { initial: "login" | "register" }) {
  const t = useTerminal();
  const [mode, setMode] = useState(initial);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await t.authenticate(mode, mode === "register" ? { name, email, password } : { email, password });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={mode === "login" ? "Sign in" : "Create your account"} onClose={() => t.setModal(null)} width={420}>
      <form onSubmit={submit} className="space-y-3.5 p-5">
        {mode === "register" && (
          <div className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-[12px] leading-relaxed text-tv-text">
            Every new account starts with <b className="text-white">$10,000</b> in virtual funds to practise
            trading synthetic indices — no deposit, no risk.
          </div>
        )}
        {mode === "register" && (
          <Field label="Name">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Your name" autoComplete="name" />
          </Field>
        )}
        <Field label="Email">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="you@example.com" autoComplete="email" autoFocus />
        </Field>
        <Field label="Password" hint={mode === "register" ? "At least 6 characters" : undefined}>
          <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} placeholder="••••••••" autoComplete={mode === "login" ? "current-password" : "new-password"} />
        </Field>
        {error && (
          <div className="flex items-start gap-2 rounded-md border border-tv-down/40 bg-tv-down/10 px-3 py-2 text-[12px] text-tv-down">
            <X className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
          </div>
        )}
        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent py-2.5 text-[14px] font-bold text-black hover:bg-accent-hover disabled:opacity-60"
        >
          {busy && <Spinner className="h-4 w-4 text-white" />}
          {mode === "login" ? "Sign in" : "Create account"}
        </button>
        <p className="text-center text-[12px] text-tv-muted">
          {mode === "login" ? "New here?" : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError("");
            }}
            className="font-semibold text-accent hover:underline"
          >
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ modify
function ModifyModal() {
  const t = useTerminal();
  const p = t.modifyTarget!;
  const s = t.symbolByCode(p.symbol);
  const [sl, setSl] = useState(p.stopLoss !== null ? String(p.stopLoss) : "");
  const [tp, setTp] = useState(p.takeProfit !== null ? String(p.takeProfit) : "");
  const [trigger, setTrigger] = useState(p.triggerPrice !== null ? String(p.triggerPrice) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await t.modifyPosition(p.id, {
        stopLoss: sl ? Number(sl) : null,
        takeProfit: tp ? Number(tp) : null,
        ...(p.status === "pending" ? { triggerPrice: Number(trigger) || null } : {}),
      });
      t.setModifyTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={p.status === "pending" ? "Edit pending order" : "Edit position"}
      onClose={() => t.setModifyTarget(null)}
      width={400}
    >
      <form onSubmit={submit} className="space-y-3.5 p-5">
        <div className="flex items-center gap-2.5">
          <SymbolBadge symbol={s} size={26} />
          <div>
            <div className="font-semibold text-white">{p.symbolName}</div>
            <div className="text-[12px] text-tv-muted">
              {p.side === "buy" ? "Long" : "Short"} {p.quantity} ·{" "}
              {p.status === "open"
                ? `entry ${fmtPrice(p.entryPrice, s.decimals)}`
                : `${p.orderType} @ ${fmtPrice(p.triggerPrice, s.decimals)}`}
            </div>
          </div>
        </div>
        {p.status === "pending" && (
          <Field label="Order price">
            <input type="number" step="any" value={trigger} onChange={(e) => setTrigger(e.target.value)} className={inputCls} />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Take profit">
            <input type="number" step="any" value={tp} onChange={(e) => setTp(e.target.value)} placeholder="None" className={inputCls} />
          </Field>
          <Field label="Stop loss">
            <input type="number" step="any" value={sl} onChange={(e) => setSl(e.target.value)} placeholder="None" className={inputCls} />
          </Field>
        </div>
        {error && (
          <div className="rounded-md border border-tv-down/40 bg-tv-down/10 px-3 py-2 text-[12px] text-tv-down">{error}</div>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={() => t.setModifyTarget(null)} className="flex-1 rounded-lg border border-tv-border py-2.5 font-semibold text-white hover:bg-tv-hover">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent py-2.5 font-bold text-black hover:bg-accent-hover disabled:opacity-60">
            {busy && <Spinner className="h-4 w-4 text-white" />} Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ screener
function Screener() {
  const t = useTerminal();
  const market = useMarket();
  useWatchSymbols(t.symbols.map((s) => s.symbol));
  const [q, setQ] = useState("");
  const [key, setKey] = useState<"name" | "last" | "chg">("chg");
  const [dir, setDir] = useState<1 | -1>(-1);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = t.symbols
      .filter((s) => !needle || `${s.name} ${s.symbol} ${s.group}`.toLowerCase().includes(needle))
      .map((s) => {
        const quote = market.quotes[s.symbol];
        const st = market.stats[s.symbol];
        const pct = quote && st?.open ? ((quote.price - st.open) / st.open) * 100 : null;
        return { s, quote, pct };
      });
    return list.sort((a, b) => {
      if (key === "name") return a.s.name.localeCompare(b.s.name, undefined, { numeric: true }) * dir;
      const va = key === "last" ? (a.quote?.price ?? -Infinity) : (a.pct ?? -Infinity);
      const vb = key === "last" ? (b.quote?.price ?? -Infinity) : (b.pct ?? -Infinity);
      return (va - vb) * dir;
    });
  }, [t.symbols, market, q, key, dir]);

  const th = (k: "name" | "last" | "chg", label: string, right?: boolean) => (
    <button
      onClick={() => {
        if (key === k) setDir((d) => (d * -1) as 1 | -1);
        else {
          setKey(k);
          setDir(k === "name" ? 1 : -1);
        }
      }}
      className={cn("uppercase hover:text-white", right ? "text-right" : "text-left", key === k && "text-white")}
    >
      {label} {key === k ? (dir === 1 ? "↑" : "↓") : ""}
    </button>
  );

  return (
    <Modal title="Markets screener" onClose={() => t.setModal(null)} width={760}>
      <div className="border-b border-tv-border p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tv-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter markets…"
            className={cn(inputCls, "pl-9")}
          />
        </div>
      </div>
      <div className="grid grid-cols-[1fr_110px_90px_80px_36px] gap-2 border-b border-tv-border px-4 py-2 text-[11px] text-tv-muted max-sm:grid-cols-[1fr_100px_80px_36px]">
        {th("name", "Market")}
        {th("last", "Last", true)}
        {th("chg", "Chg%", true)}
        <span className="text-right max-sm:hidden">SPREAD</span>
        <span />
      </div>
      <div className="min-h-[200px] flex-1 overflow-y-auto">
        {rows.map(({ s, quote, pct }) => {
          const starred = t.watchlist.includes(s.symbol);
          return (
            <div
              key={s.symbol}
              onClick={() => {
                t.setSymbol(s.symbol);
                t.setModal(null);
              }}
              className="grid cursor-pointer grid-cols-[1fr_110px_90px_80px_36px] items-center gap-2 border-b border-tv-border/40 px-4 py-2 text-[13px] hover:bg-tv-hover max-sm:grid-cols-[1fr_100px_80px_36px]"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <SymbolBadge symbol={s} size={24} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-white">{s.name}</span>
                  <span className="block text-[11px] text-tv-muted">{s.group}</span>
                </span>
              </span>
              <span className="tabular text-right text-white">{quote ? fmtPrice(quote.price, s.decimals) : "—"}</span>
              <span className={cn("tabular text-right font-medium", pct === null ? "text-tv-muted" : pct >= 0 ? "text-tv-up" : "text-tv-down")}>
                {pct === null ? "—" : fmtPct(pct)}
              </span>
              <span className="tabular text-right text-tv-muted max-sm:hidden">
                {quote ? fmtPrice(quote.ask - quote.bid, s.decimals) : "—"}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  t.toggleWatch(s.symbol);
                }}
                className={cn("rounded p-1 hover:bg-tv-bg", starred ? "text-tv-orange" : "text-tv-muted hover:text-white")}
              >
                <Star className="h-4 w-4" fill={starred ? "currentColor" : "none"} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="border-t border-tv-border px-4 py-2 text-[11px] text-tv-muted">
        {rows.length} markets · live prices · change is since 00:00 UTC
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ shortcuts
const SHORTCUT_LIST: [string, string][] = [
  ["Ctrl / ⌘ + K   or   /", "Search markets"],
  ["Alt + T", "Trend line"],
  ["Alt + A", "Arrow"],
  ["Alt + H", "Horizontal line"],
  ["Alt + V", "Vertical line"],
  ["Alt + R", "Rectangle"],
  ["Alt + E", "Ellipse"],
  ["Alt + F", "Fib retracement"],
  ["Alt + M", "Measure"],
  ["Alt + X", "Text note"],
  ["Alt + L", "Long position (risk / reward)"],
  ["Alt + O", "Short position (risk / reward)"],
  ["Alt + I", "Indicators"],
  ["Alt + P", "Bar replay"],
  ["Alt + S", "Save chart image"],
  ["Esc", "Cancel tool / deselect"],
  ["Delete", "Remove selected drawing"],
  ["Ctrl / ⌘ + Z", "Undo drawing"],
  ["Ctrl / ⌘ + Shift + Z", "Redo drawing"],
  ["Space", "Replay: play / pause"],
  ["← / →", "Replay: previous / next bar"],
  ["Right-click chart", "Alerts, limit orders, replay-from-here"],
  ["?", "Show this list"],
];

function ShortcutsModal() {
  const t = useTerminal();
  return (
    <Modal title="Keyboard shortcuts" onClose={() => t.setModal(null)} width={520}>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {SHORTCUT_LIST.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between rounded-md px-3 py-2 hover:bg-tv-hover/60">
            <span className="text-tv-text">{v}</span>
            <kbd className="rounded-md border border-tv-border bg-tv-bg px-2 py-0.5 text-[12px] font-semibold text-white">{k}</kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}

function HexField({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      value={text}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        if (/^#[0-9a-fA-F]{6}$/.test(v)) onCommit(v);
      }}
      onBlur={() => setText(value)}
      spellCheck={false}
      className="tabular w-[86px] rounded border border-tv-border bg-tv-bg px-2 py-1 text-[12px] uppercase text-white outline-none focus:border-accent"
    />
  );
}

/** Live preview of the current candle colours. */
function CandlePreview({ a }: { a: Appearance }) {
  const candles = [
    { x: 40, up: true, top: 26, bodyTop: 40, bodyBottom: 76, bottom: 92, hollow: false },
    { x: 92, up: false, top: 20, bodyTop: 32, bodyBottom: 66, bottom: 82, hollow: false },
    { x: 144, up: true, top: 36, bodyTop: 48, bodyBottom: 88, bottom: 102, hollow: true },
    { x: 196, up: false, top: 24, bodyTop: 34, bodyBottom: 62, bottom: 78, hollow: false },
  ];
  return (
    <svg viewBox="0 0 232 116" className="h-[116px] w-full rounded-lg border border-tv-border" style={{ background: a.bg }}>
      <polyline
        points="8,92 26,76 44,82 62,58 80,66 98,44 116,52 134,34 152,42 170,26 188,32 210,16 224,22"
        fill="none"
        stroke={a.line}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {candles.map((c, i) => {
        const body = c.up ? a.up : a.down;
        const wick = c.up ? a.upWick : a.downWick;
        return (
          <g key={i}>
            {a.wickVisible && (
              <line x1={c.x} y1={c.top} x2={c.x} y2={c.bottom} stroke={wick} strokeWidth="1.5" />
            )}
            <rect
              x={c.x - 13}
              y={c.bodyTop}
              width="26"
              height={c.bodyBottom - c.bodyTop}
              fill={c.hollow ? "none" : body}
              stroke={c.hollow ? a.hollow : a.borders ? body : "transparent"}
              strokeWidth="1.5"
            />
          </g>
        );
      })}
    </svg>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between rounded-md px-1 py-2 text-left hover:bg-tv-hover/50"
    >
      <span className="text-[13px]">{label}</span>
      <span className={cn("relative h-5 w-9 rounded-full transition-colors", on ? "bg-accent" : "bg-tv-border")}>
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full transition-all",
            on ? "left-[18px] bg-black" : "left-0.5 bg-tv-muted",
          )}
        />
      </span>
    </button>
  );
}

function AppearanceModal() {
  const t = useTerminal();
  const a = t.appearance;
  const keys: ColorKey[] = ["up", "down", "upWick", "downWick", "hollow", "line", "bg"];
  const applyPreset = (p: AppearancePreset) => t.setAppearance(p.values);

  return (
    <Modal title="Chart appearance" onClose={() => t.setModal(null)} width={560}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <CandlePreview a={a} />

        <div>
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-tv-muted">Presets</div>
          <div className="flex flex-wrap gap-2">
            {APPEARANCE_PRESETS.map((p) => (
              <button
                key={p.name}
                onClick={() => applyPreset(p)}
                className="flex items-center gap-2 rounded-md border border-tv-border px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-tv-hover"
              >
                <span className="flex h-4 w-8 overflow-hidden rounded">
                  <span className="w-1/2" style={{ background: p.swatch[0] }} />
                  <span className="w-1/2" style={{ background: p.swatch[1] }} />
                </span>
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-tv-muted">Candles &amp; chart</div>
          <div className="divide-y divide-tv-border/60">
            {keys.map((k) => (
              <label key={k} className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-[13px]">{COLOR_LABELS[k]}</span>
                <span className="flex items-center gap-2">
                  <input
                    type="color"
                    value={a[k]}
                    onChange={(e) => t.setAppearance({ [k]: e.target.value } as Partial<Appearance>)}
                    className="h-8 w-10 cursor-pointer rounded border border-tv-border bg-tv-bg p-1"
                    aria-label={COLOR_LABELS[k]}
                  />
                  <HexField value={a[k]} onCommit={(v) => t.setAppearance({ [k]: v } as Partial<Appearance>)} />
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="border-t border-tv-border pt-1">
          <Toggle label="Show candle wicks" on={a.wickVisible} onChange={(v) => t.setAppearance({ wickVisible: v })} />
          <Toggle label="Show candle borders" on={a.borders} onChange={(v) => t.setAppearance({ borders: v })} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-tv-border px-4 py-3">
        <span className="text-[11px] text-tv-muted">Colours are saved on this device.</span>
        <div className="flex gap-2">
          <button
            onClick={() => t.setAppearance(DEFAULT_APPEARANCE)}
            className="rounded-md border border-tv-border px-3 py-2 text-[13px] font-semibold text-white hover:bg-tv-hover"
          >
            Reset
          </button>
          <button
            onClick={() => t.setModal(null)}
            className="rounded-md bg-accent px-4 py-2 text-[13px] font-bold text-black hover:bg-accent-hover"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function Modals() {
  const t = useTerminal();
  return (
    <>
      {t.modal === "search" && <SymbolSearch mode="select" />}
      {t.modal === "search-add" && <SymbolSearch mode="add" />}
      {t.modal === "indicators" && <IndicatorsModal />}
      {t.modal === "appearance" && <AppearanceModal />}
      {t.modal === "screener" && <Screener />}
      {t.modal === "shortcuts" && <ShortcutsModal />}
      {(t.modal === "auth-login" || t.modal === "auth-register") && (
        <AuthModal key={t.modal} initial={t.modal === "auth-login" ? "login" : "register"} />
      )}
      {t.modifyTarget && <ModifyModal key={t.modifyTarget.id} />}
    </>
  );
}
