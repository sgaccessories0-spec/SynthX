"use client";

import { ChevronDown, ChevronUp, Download, Pencil, RotateCcw } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { fmtDateTime, fmtMoney, fmtPrice } from "@/lib/format";
import { useMarket } from "@/lib/market-store";
import { CLOSE_REASONS, LEVERAGE, START_BALANCE } from "@/lib/trading-config";
import type { PositionDTO } from "@/lib/types";
import { useAccount, useTerminal, type BottomTab } from "./state";
import { SymbolBadge, cn } from "./ui";

const short = (name: string) => name.replace(/ Index$/, "");

function exportCsv(rows: PositionDTO[]) {
  const head = ["id", "symbol", "side", "quantity", "entry", "exit", "pnl", "status", "reason", "opened", "closed"];
  const lines = rows.map((p) =>
    [p.id, p.symbol, p.side, p.quantity, p.entryPrice ?? "", p.exitPrice ?? "", p.pnl ?? "", p.status, p.closeReason ?? "", p.openedAt ?? "", p.closedAt ?? ""].join(","),
  );
  const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "trade-history.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function EquityCurve({ closed }: { closed: PositionDTO[] }) {
  const pts = useMemo(() => {
    const sorted = [...closed].sort((a, b) => +new Date(a.closedAt ?? 0) - +new Date(b.closedAt ?? 0));
    let eq = START_BALANCE;
    const arr = [eq];
    for (const h of sorted) {
      eq += h.pnl ?? 0;
      arr.push(eq);
    }
    return arr;
  }, [closed]);
  if (pts.length < 2) {
    return (
      <div className="flex h-[150px] w-full items-center justify-center rounded-lg border border-dashed border-tv-border px-4 text-center text-[12px] text-tv-muted xl:w-[300px] xl:shrink-0">
        Your equity curve appears after your first closed trade
      </div>
    );
  }
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const W = 300;
  const H = 130;
  const pad = 6;
  const x = (i: number) => pad + (i / (pts.length - 1)) * (W - 2 * pad);
  const y = (v: number) => H - pad - ((v - min) / (max - min || 1)) * (H - 2 * pad);
  const line = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const up = last >= START_BALANCE;
  const c = up ? "#089981" : "#f23645";
  return (
    <div className="w-full xl:w-[300px] xl:shrink-0">
      <div className="mb-1 flex justify-between text-[11px] uppercase text-tv-muted">
        <span>Equity curve</span>
        <span className={up ? "text-tv-up" : "text-tv-down"}>{fmtMoney(last)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[130px] w-full rounded-lg border border-tv-border bg-tv-panel/60">
        <defs>
          <linearGradient id="eqg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={c} stopOpacity="0.35" />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${x(pts.length - 1)} ${H} L${x(0)} ${H} Z`} fill="url(#eqg)" />
        <path d={line} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function Th({ children, right }: { children?: ReactNode; right?: boolean }) {
  return (
    <th className={cn("whitespace-nowrap px-3 py-1.5 text-[11px] font-medium uppercase text-tv-muted", right ? "text-right" : "text-left")}>
      {children}
    </th>
  );
}
function Td({ children, right, className }: { children?: ReactNode; right?: boolean; className?: string }) {
  return <td className={cn("tabular whitespace-nowrap px-3 py-2", right && "text-right", className)}>{children}</td>;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-24 items-center justify-center px-4 text-center text-[13px] text-tv-muted">{children}</div>;
}

export default function BottomPanel() {
  const t = useTerminal();
  const acct = useAccount();
  const market = useMarket();
  const user = t.portfolio.user;

  const open = t.portfolio.positions.filter((p) => p.status === "open");
  const pending = t.portfolio.positions.filter((p) => p.status === "pending");
  const history = t.portfolio.history;

  const tabs: { id: BottomTab; label: string; count?: number }[] = [
    { id: "positions", label: "Positions", count: open.length },
    { id: "orders", label: "Orders", count: pending.length },
    { id: "history", label: "History" },
    { id: "account", label: "Account" },
  ];

  const sym = (p: PositionDTO) => t.symbolByCode(p.symbol);
  const goto = (p: PositionDTO) => t.setSymbol(p.symbol);

  const signInPrompt = (
    <Empty>
      <div>
        <div className="mb-2">Sign in to trade with a $10,000 demo account.</div>
        <button onClick={() => t.setModal("auth-login")} className="rounded-md bg-accent px-4 py-1.5 font-semibold text-black hover:bg-accent-hover">
          Sign in
        </button>
      </div>
    </Empty>
  );

  const symbolCell = (p: PositionDTO) => (
    <button onClick={() => goto(p)} className="flex items-center gap-2 text-left font-semibold text-white hover:text-accent">
      <SymbolBadge symbol={sym(p)} size={18} />
      {short(p.symbolName)}
    </button>
  );

  const lvl = (v: number | null, p: PositionDTO) => (v === null ? <span className="text-tv-muted">—</span> : fmtPrice(v, sym(p).decimals));
  const sideCell = (p: PositionDTO) => (
    <span className={cn("font-semibold", p.side === "buy" ? "text-tv-up" : "text-tv-down")}>
      {p.side === "buy" ? "Long" : "Short"}
    </span>
  );
  const pnlCell = (v: number | null | undefined) =>
    v === null || v === undefined ? (
      <span className="text-tv-muted">—</span>
    ) : (
      <span className={cn("font-semibold", v >= 0 ? "text-tv-up" : "text-tv-down")}>{fmtMoney(v, true)}</span>
    );

  let body: ReactNode = null;
  if (!user) {
    body = signInPrompt;
  } else if (t.bottomTab === "positions") {
    body = open.length === 0 ? (
      <Empty>No open positions. Use the Buy / Sell buttons on the chart to open one.</Empty>
    ) : (
      <table className="w-full text-[12.5px]">
        <thead className="sticky top-0 bg-tv-bg">
          <tr className="border-b border-tv-border">
            <Th>Symbol</Th><Th>Side</Th><Th right>Qty</Th><Th right>Entry</Th><Th right>Last</Th>
            <Th right>Stop loss</Th><Th right>Take profit</Th><Th right>Margin</Th><Th right>P&amp;L</Th><Th right />
          </tr>
        </thead>
        <tbody>
          {open.map((p) => {
            const q = market.quotes[p.symbol];
            const last = q ? (p.side === "buy" ? q.bid : q.ask) : null;
            return (
              <tr key={p.id} className="border-b border-tv-border/50 hover:bg-tv-hover/40">
                <Td>{symbolCell(p)}</Td>
                <Td>{sideCell(p)}</Td>
                <Td right>{p.quantity}</Td>
                <Td right>{lvl(p.entryPrice, p)}</Td>
                <Td right>{last === null ? "—" : fmtPrice(last, sym(p).decimals)}</Td>
                <Td right>{lvl(p.stopLoss, p)}</Td>
                <Td right>{lvl(p.takeProfit, p)}</Td>
                <Td right>{fmtMoney(p.margin)}</Td>
                <Td right>{pnlCell(acct.pnl[p.id])}</Td>
                <Td right>
                  <span className="inline-flex gap-1">
                    <button onClick={() => t.setModifyTarget(p)} className="rounded p-1.5 text-tv-muted hover:bg-tv-hover hover:text-white" title="Edit stop loss / take profit">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => void t.closePosition(p)} className="rounded border border-tv-border px-2 py-1 text-[11px] font-semibold text-white hover:bg-tv-down hover:border-tv-down">
                      Close
                    </button>
                  </span>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  } else if (t.bottomTab === "orders") {
    body = pending.length === 0 ? (
      <Empty>No pending orders. Place a limit or stop order from the Trade panel.</Empty>
    ) : (
      <table className="w-full text-[12.5px]">
        <thead className="sticky top-0 bg-tv-bg">
          <tr className="border-b border-tv-border">
            <Th>Symbol</Th><Th>Type</Th><Th>Side</Th><Th right>Qty</Th><Th right>Price</Th>
            <Th right>Stop loss</Th><Th right>Take profit</Th><Th right>Placed</Th><Th right />
          </tr>
        </thead>
        <tbody>
          {pending.map((p) => (
            <tr key={p.id} className="border-b border-tv-border/50 hover:bg-tv-hover/40">
              <Td>{symbolCell(p)}</Td>
              <Td className="capitalize">{p.orderType}</Td>
              <Td>{sideCell(p)}</Td>
              <Td right>{p.quantity}</Td>
              <Td right>{lvl(p.triggerPrice, p)}</Td>
              <Td right>{lvl(p.stopLoss, p)}</Td>
              <Td right>{lvl(p.takeProfit, p)}</Td>
              <Td right className="text-tv-muted">{fmtDateTime(p.createdAt)}</Td>
              <Td right>
                <span className="inline-flex gap-1">
                  <button onClick={() => t.setModifyTarget(p)} className="rounded p-1.5 text-tv-muted hover:bg-tv-hover hover:text-white" title="Edit order">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => void t.closePosition(p)} className="rounded border border-tv-border px-2 py-1 text-[11px] font-semibold text-white hover:bg-tv-hover">
                    Cancel
                  </button>
                </span>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (t.bottomTab === "history") {
    body = history.length === 0 ? (
      <Empty>Your closed trades will show up here.</Empty>
    ) : (
      <table className="w-full text-[12.5px]">
        <thead className="sticky top-0 bg-tv-bg">
          <tr className="border-b border-tv-border">
            <Th>Symbol</Th><Th>Side</Th><Th right>Qty</Th><Th right>Entry</Th><Th right>Exit</Th>
            <Th right>P&amp;L</Th><Th>Reason</Th><Th right>Closed</Th>
          </tr>
        </thead>
        <tbody>
          {history.map((p) => (
            <tr key={p.id} className="border-b border-tv-border/50 hover:bg-tv-hover/40">
              <Td>{symbolCell(p)}</Td>
              <Td>{sideCell(p)}</Td>
              <Td right>{p.quantity}</Td>
              <Td right>{lvl(p.entryPrice, p)}</Td>
              <Td right>{lvl(p.exitPrice, p)}</Td>
              <Td right>{p.status === "cancelled" ? <span className="text-tv-muted">—</span> : pnlCell(p.pnl)}</Td>
              <Td className="text-tv-muted">{p.closeReason ? (CLOSE_REASONS[p.closeReason] ?? p.closeReason) : "—"}</Td>
              <Td right className="text-tv-muted">{fmtDateTime(p.closedAt)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else {
    const closed = history.filter((h) => h.status === "closed");
    const realised = closed.reduce((s, h) => s + (h.pnl ?? 0), 0);
    const wins = closed.filter((h) => (h.pnl ?? 0) > 0).length;
    const stat = (label: string, value: ReactNode, tone?: "up" | "down") => (
      <div className="rounded-lg border border-tv-border bg-tv-panel/60 px-3 py-2.5">
        <div className="text-[11px] uppercase text-tv-muted">{label}</div>
        <div className={cn("tabular mt-0.5 text-[16px] font-semibold text-white", tone === "up" && "text-tv-up", tone === "down" && "text-tv-down")}>
          {value}
        </div>
      </div>
    );
    body = (
      <div className="flex flex-col gap-4 p-3 xl:flex-row">
        <div className="min-w-0 flex-1">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {stat("Balance", fmtMoney(acct.balance))}
          {stat("Equity", fmtMoney(acct.equity))}
          {stat("Open P&L", fmtMoney(acct.unrealized, true), acct.unrealized === 0 ? undefined : acct.unrealized > 0 ? "up" : "down")}
          {stat("Used margin", fmtMoney(acct.used))}
          {stat("Free margin", fmtMoney(acct.free))}
          {stat("Margin level", acct.level === null ? "—" : `${acct.level.toFixed(0)}%`)}
          {stat("Realised P&L", fmtMoney(realised, true), realised === 0 ? undefined : realised > 0 ? "up" : "down")}
          {stat("Closed trades", closed.length)}
          {stat("Win rate", closed.length ? `${Math.round((wins / closed.length) * 100)}%` : "—")}
          {stat("Leverage", `1:${LEVERAGE}`)}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 text-[12px] text-tv-muted">
          <span>Positions are force-closed if margin level falls below 20%.</span>
          <button
            onClick={() => {
              if (confirm("Reset your demo account to $10,000 and delete all positions and history?")) void t.resetAccount();
            }}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-tv-border px-3 py-1.5 font-semibold text-white hover:bg-tv-hover"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset demo account
          </button>
        </div>
        </div>
        <EquityCurve closed={closed} />
      </div>
    );
  }

  return (
    <section
      className="flex shrink-0 flex-col border-t border-tv-border bg-tv-bg"
      style={{ height: t.bottomOpen ? (t.isMobile ? 176 : 252) : 38 }}
    >
      <div className="flex h-[38px] shrink-0 items-center gap-1 border-b border-tv-border px-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              t.setBottomTab(tab.id);
              t.setBottomOpen(true);
            }}
            className={cn(
              "relative flex h-full items-center gap-1.5 px-3 text-[13px] font-medium transition-colors hover:text-white",
              t.bottomTab === tab.id && t.bottomOpen ? "text-white" : "text-tv-muted",
            )}
          >
            {tab.label}
            {!!tab.count && (
              <span className="rounded-full bg-accent/20 px-1.5 text-[10px] font-semibold text-accent">{tab.count}</span>
            )}
            {t.bottomTab === tab.id && t.bottomOpen && (
              <span className="absolute inset-x-2 bottom-0 h-0.5 rounded bg-accent" />
            )}
          </button>
        ))}
        <div className="flex-1" />
        {user && t.bottomTab === "history" && history.length > 0 && (
          <button
            onClick={() => exportCsv(history)}
            className="mr-1 flex h-7 items-center gap-1.5 rounded-md border border-tv-border px-2.5 text-[12px] font-semibold text-white hover:bg-tv-hover"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        )}
        {user && (
          <div className="tabular hidden items-center gap-4 pr-2 text-[12px] lg:flex">
            <span><span className="text-tv-muted">Balance </span><b className="text-white">{fmtMoney(acct.balance)}</b></span>
            <span><span className="text-tv-muted">Equity </span><b className="text-white">{fmtMoney(acct.equity)}</b></span>
            <span><span className="text-tv-muted">Free margin </span><b className="text-white">{fmtMoney(acct.free)}</b></span>
            <span>
              <span className="text-tv-muted">P&amp;L </span>
              <b className={acct.unrealized >= 0 ? "text-tv-up" : "text-tv-down"}>{fmtMoney(acct.unrealized, true)}</b>
            </span>
          </div>
        )}
        <button
          onClick={() => t.setBottomOpen(!t.bottomOpen)}
          className="flex h-7 w-7 items-center justify-center rounded-md text-tv-muted hover:bg-tv-hover hover:text-white"
          title={t.bottomOpen ? "Collapse panel" : "Expand panel"}
        >
          {t.bottomOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
      </div>
      {t.bottomOpen && <div className="min-h-0 flex-1 overflow-auto">{body}</div>}
    </section>
  );
}
