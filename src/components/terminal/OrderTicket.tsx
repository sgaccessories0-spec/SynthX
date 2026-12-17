"use client";

import { useEffect, useState } from "react";
import { fmtMoney, fmtPrice } from "@/lib/format";
import { useMarket } from "@/lib/market-store";
import { LEVERAGE, calcMargin, type OrderType, type Side } from "@/lib/trading-config";
import { X } from "lucide-react";
import QtyInput from "./QtyInput";
import { useAccount, useTerminal } from "./state";
import { Field, SymbolBadge, Spinner, cn, inputCls } from "./ui";

export default function OrderTicket() {
  const t = useTerminal();
  const acct = useAccount();
  const market = useMarket();
  const s = t.symbol;
  const q = market.quotes[s.symbol];
  const d = s.decimals;

  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<OrderType>("market");
  const [trigger, setTrigger] = useState("");
  const [sl, setSl] = useState("");
  const [tp, setTp] = useState("");
  const [busy, setBusy] = useState(false);

  // "Buy limit here" etc. from the chart's right-click menu
  const prefill = t.ticketPrefill;
  useEffect(() => {
    if (!prefill) return;
    setSide(prefill.side);
    setType(prefill.type);
    setTrigger(prefill.type === "market" ? "" : String(prefill.price));
    setSl(prefill.stopLoss != null ? String(prefill.stopLoss) : "");
    setTp(prefill.takeProfit != null ? String(prefill.takeProfit) : "");
    t.clearTicketPrefill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const ref = type === "market" ? (q ? (side === "buy" ? q.ask : q.bid) : null) : Number(trigger) || null;
  const margin = ref ? calcMargin(ref, t.quantity) : null;
  const user = t.portfolio.user;

  const submit = async () => {
    setBusy(true);
    const ok = await t.submitOrder({
      symbol: s.symbol,
      symbolName: s.name,
      side,
      orderType: type,
      quantity: t.quantity,
      triggerPrice: type === "market" ? null : Number(trigger) || null,
      stopLoss: sl ? Number(sl) : null,
      takeProfit: tp ? Number(tp) : null,
    });
    setBusy(false);
    if (ok) {
      setSl("");
      setTp("");
      if (type !== "market") {
        setTrigger("");
        t.setBottomTab("orders");
      } else t.setBottomTab("positions");
      t.setBottomOpen(true);
    }
  };

  const typeBtn = (id: OrderType, label: string) => (
    <button
      key={id}
      onClick={() => {
        setType(id);
        if (id !== "market" && q) {
          const base = side === "buy" ? q.ask : q.bid;
          const off = base * 0.001 * (id === "limit" ? -1 : 1) * (side === "buy" ? 1 : -1);
          setTrigger((base + off).toFixed(d));
        }
      }}
      className={cn(
        "flex-1 rounded-md py-1.5 text-[12px] font-semibold transition-colors",
        type === id ? "bg-tv-hover text-white" : "text-tv-muted hover:text-white",
      )}
    >
      {label}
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
        <h3 className="text-[13px] font-bold uppercase tracking-wide text-white">Trade</h3>
        <span className="rounded bg-accent/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-accent">
          Demo
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3">
        <div className="flex items-center gap-2">
          <SymbolBadge symbol={s} size={24} />
          <div className="min-w-0">
            <div className="truncate font-semibold text-white">{s.name}</div>
            <div className="text-[11px] text-tv-muted">{s.group}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setSide("sell")}
            className={cn(
              "rounded-lg border px-3 py-2.5 text-left transition-colors",
              side === "sell"
                ? "border-tv-down bg-tv-down text-white"
                : "border-tv-border bg-tv-bg text-tv-text hover:border-tv-down/60",
            )}
          >
            <div className="text-[11px] font-semibold uppercase opacity-80">Sell</div>
            <div className="tabular text-[17px] font-semibold">{q ? fmtPrice(q.bid, d) : "—"}</div>
          </button>
          <button
            onClick={() => setSide("buy")}
            className={cn(
              "rounded-lg border px-3 py-2.5 text-right transition-colors",
              side === "buy"
                ? "border-tv-up bg-tv-up text-white"
                : "border-tv-border bg-tv-bg text-tv-text hover:border-tv-up/60",
            )}
          >
            <div className="text-[11px] font-semibold uppercase opacity-80">Buy</div>
            <div className="tabular text-[17px] font-semibold">{q ? fmtPrice(q.ask, d) : "—"}</div>
          </button>
        </div>

        <div className="flex gap-1 rounded-lg bg-tv-bg p-1">
          {typeBtn("market", "Market")}
          {typeBtn("limit", "Limit")}
          {typeBtn("stop", "Stop")}
        </div>

        {type !== "market" && (
          <Field
            label={`${type === "limit" ? "Limit" : "Stop"} price`}
            hint={
              type === "limit"
                ? side === "buy"
                  ? "Buys when the price falls to this level."
                  : "Sells when the price rises to this level."
                : side === "buy"
                  ? "Buys when the price breaks above this level."
                  : "Sells when the price breaks below this level."
            }
          >
            <input
              type="number"
              step="any"
              value={trigger}
              onChange={(e) => setTrigger(e.target.value)}
              className={inputCls}
              placeholder={q ? fmtPrice(q.price, d) : "Price"}
            />
          </Field>
        )}

        <Field label="Quantity (units)">
          <QtyInput value={t.quantity} onChange={t.setQuantity} />
        </Field>

        <div className="grid grid-cols-2 gap-2">
          <Field label="Take profit">
            <input
              type="number"
              step="any"
              value={tp}
              onChange={(e) => setTp(e.target.value)}
              placeholder="Optional"
              className={inputCls}
            />
          </Field>
          <Field label="Stop loss">
            <input
              type="number"
              step="any"
              value={sl}
              onChange={(e) => setSl(e.target.value)}
              placeholder="Optional"
              className={inputCls}
            />
          </Field>
        </div>

        <div className="space-y-1.5 rounded-lg border border-tv-border bg-tv-bg p-3 text-[12px]">
          <div className="flex justify-between">
            <span className="text-tv-muted">Order value</span>
            <span className="tabular text-white">{ref ? fmtMoney(ref * t.quantity) : "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-tv-muted">Margin required (1:{LEVERAGE})</span>
            <span className="tabular text-white">{margin !== null ? fmtMoney(margin) : "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-tv-muted">Free margin</span>
            <span className="tabular text-white">{user ? fmtMoney(acct.free) : "—"}</span>
          </div>
        </div>

        {user ? (
          <button
            onClick={submit}
            disabled={busy || !q}
            className={cn(
              "flex w-full items-center justify-center gap-2 rounded-lg py-3 text-[14px] font-bold text-white transition-colors disabled:opacity-60",
              side === "buy" ? "bg-tv-up hover:bg-[#0aab8f]" : "bg-tv-down hover:bg-[#d92d3d]",
            )}
          >
            {busy && <Spinner className="h-4 w-4 text-white" />}
            {side === "buy" ? "Buy" : "Sell"} {t.quantity} {type === "market" ? "at market" : `@ ${trigger || "…"}`}
          </button>
        ) : (
          <div className="rounded-lg border border-tv-border bg-tv-bg p-3 text-center">
            <p className="mb-2 text-[12px] text-tv-muted">
              Create a free account to trade with a $10,000 demo balance.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => t.setModal("auth-register")}
                className="flex-1 rounded-md bg-accent py-2 font-semibold text-black hover:bg-accent-hover"
              >
                Get started
              </button>
              <button
                onClick={() => t.setModal("auth-login")}
                className="flex-1 rounded-md border border-tv-border py-2 font-semibold text-white hover:bg-tv-hover"
              >
                Sign in
              </button>
            </div>
          </div>
        )}
        <p className="text-center text-[11px] leading-snug text-tv-muted">
          Paper trading with virtual funds. Orders fill at the live bid/ask.
        </p>
      </div>
    </div>
  );
}
