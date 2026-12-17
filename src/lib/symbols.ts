import { FALLBACK_SYMBOLS, GROUPS, GROUP_ORDER } from "./config";
import { decimalsFromPip } from "./format";
import { feed } from "./feed";
import type { MarketSymbol } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Downloads the live catalogue of synthetic indices. */
export async function fetchSymbols(): Promise<MarketSymbol[]> {
  const res = await feed.request({ active_symbols: "brief" });
  const list: any[] = res.active_symbols ?? [];
  const out: MarketSymbol[] = [];
  for (const s of list) {
    const market = s.market ?? s.underlying_symbol_type;
    const submarket: string = s.submarket ?? "";
    if (market !== "synthetic_index" || !GROUPS[submarket]) continue;
    if (s.is_trading_suspended === 1 || s.exchange_is_open === 0) continue;
    const symbol: string = s.symbol ?? s.underlying_symbol;
    const name: string = s.display_name ?? s.underlying_symbol_name ?? symbol;
    if (!symbol) continue;
    out.push({
      symbol,
      name,
      submarket,
      group: GROUPS[submarket],
      decimals: decimalsFromPip(s.pip_size ?? s.pip),
    });
  }
  out.sort(
    (a, b) =>
      GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  return out.length ? out : FALLBACK_SYMBOLS;
}

const GROUP_COLORS: Record<string, string> = {
  "Volatility Indices": "#4b5563",
  "Boom & Crash": "#f23645",
  "Jump Indices": "#ff9800",
  "Step Indices": "#089981",
  "Range Break": "#9c27b0",
  "Daily Reset": "#00acc1",
};

function abbr(n: number) {
  return n >= 1000 && n % 1000 === 0 ? `${n / 1000}K` : String(n);
}

/** Short badge text + colour for a symbol (used as its "logo"). */
export function symbolBadge(s: Pick<MarketSymbol, "name" | "group">) {
  const color = GROUP_COLORS[s.group] ?? "#858585";
  const n = s.name;
  let m: RegExpMatchArray | null;
  let text = n.slice(0, 2).toUpperCase();
  if ((m = n.match(/^Volatility (\d+)(?: \(1s\))?/))) {
    text = `V${m[1]}`;
    if (n.includes("(1s)")) return { text, color: "#6b7280", sub: "1s" };
  } else if ((m = n.match(/^Boom (\d+)/))) text = `B${abbr(Number(m[1]))}`;
  else if ((m = n.match(/^Crash (\d+)/))) text = `C${abbr(Number(m[1]))}`;
  else if ((m = n.match(/^Jump (\d+)/))) text = `J${m[1]}`;
  else if ((m = n.match(/^Step Index (\d+)/))) text = `S${Number(m[1]) / 100}`;
  else if ((m = n.match(/^Range Break (\d+)/))) text = `RB`;
  else if (/^Bull/.test(n)) text = "BU";
  else if (/^Bear/.test(n)) text = "BE";
  return { text, color, sub: undefined as string | undefined };
}
