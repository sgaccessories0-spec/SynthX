import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { positions, users } from "@/db/schema";
import {
  MAX_QTY,
  MIN_QTY,
  START_BALANCE,
  STOP_OUT_LEVEL,
  calcMargin,
  calcPnl,
  round2,
  type OrderType,
  type Side,
} from "@/lib/trading-config";
import type { PortfolioDTO, PositionDTO } from "@/lib/types";
import { TradeError } from "./http";
import { getQuotes, type Quote } from "./quotes";

type PositionRow = typeof positions.$inferSelect;

const n = (v: string | null) => (v === null ? null : Number(v));
const price = (v: number) => String(Number(v.toFixed(6)));

export function toDTO(r: PositionRow): PositionDTO {
  return {
    id: r.id,
    symbol: r.symbol,
    symbolName: r.symbolName,
    side: r.side as Side,
    orderType: r.orderType as OrderType,
    quantity: Number(r.quantity),
    entryPrice: n(r.entryPrice),
    triggerPrice: n(r.triggerPrice),
    stopLoss: n(r.stopLoss),
    takeProfit: n(r.takeProfit),
    margin: Number(r.margin),
    status: r.status as PositionDTO["status"],
    exitPrice: n(r.exitPrice),
    pnl: n(r.pnl),
    closeReason: r.closeReason,
    createdAt: r.createdAt.toISOString(),
    openedAt: r.openedAt ? r.openedAt.toISOString() : null,
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
  };
}

const entryFor = (side: Side, q: Quote) => (side === "buy" ? q.ask : q.bid);
const exitFor = (side: Side, q: Quote) => (side === "buy" ? q.bid : q.ask);

function unrealized(rows: PositionRow[], quotes: Record<string, Quote>) {
  let total = 0;
  for (const r of rows) {
    const q = quotes[r.symbol];
    if (!q || r.entryPrice === null) continue;
    total += calcPnl(
      r.side as Side,
      Number(r.entryPrice),
      exitFor(r.side as Side, q),
      Number(r.quantity),
    );
  }
  return total;
}

function checkExit(r: PositionRow, q: Quote) {
  const side = r.side as Side;
  const sl = n(r.stopLoss);
  const tp = n(r.takeProfit);
  const p = exitFor(side, q);
  if (sl !== null && (side === "buy" ? p <= sl : p >= sl)) {
    return { price: sl, reason: "stop_loss" };
  }
  if (tp !== null && (side === "buy" ? p >= tp : p <= tp)) {
    return { price: tp, reason: "take_profit" };
  }
  return null;
}

function checkFill(r: PositionRow, q: Quote) {
  const side = r.side as Side;
  const trigger = Number(r.triggerPrice);
  const type = r.orderType as OrderType;
  const p = entryFor(side, q);
  if (type === "limit") {
    const hit = side === "buy" ? p <= trigger : p >= trigger;
    return hit ? trigger : null;
  }
  if (type === "stop") {
    const hit = side === "buy" ? p >= trigger : p <= trigger;
    return hit ? p : null;
  }
  return null;
}

/** Fills pending orders, triggers SL/TP and enforces the margin stop-out. */
export async function sweepUser(userId: number) {
  const active = await db
    .select()
    .from(positions)
    .where(
      and(eq(positions.userId, userId), inArray(positions.status, ["pending", "open"])),
    );
  if (active.length === 0) return;

  let quotes: Record<string, Quote>;
  try {
    quotes = await getQuotes(active.map((p) => p.symbol));
  } catch {
    return; // market data unavailable – try again on the next poll
  }

  await db.transaction(async (tx) => {
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!user) return;

    const rows = await tx
      .select()
      .from(positions)
      .where(
        and(eq(positions.userId, userId), inArray(positions.status, ["pending", "open"])),
      );

    let balance = Number(user.balance);
    const startBalance = balance;
    const now = new Date();
    let used = rows
      .filter((r) => r.status === "open")
      .reduce((s, r) => s + Number(r.margin), 0);
    const live: PositionRow[] = [];

    const closeRow = async (
      r: PositionRow,
      exit: number,
      reason: string,
    ) => {
      const pnl = round2(
        calcPnl(r.side as Side, Number(r.entryPrice), exit, Number(r.quantity)),
      );
      await tx
        .update(positions)
        .set({
          status: "closed",
          exitPrice: price(exit),
          pnl: pnl.toFixed(2),
          closeReason: reason,
          closedAt: now,
        })
        .where(eq(positions.id, r.id));
      balance = round2(balance + pnl);
      used = Math.max(0, round2(used - Number(r.margin)));
    };

    // 1. Stop loss / take profit on open positions
    for (const r of rows.filter((x) => x.status === "open")) {
      const q = quotes[r.symbol];
      const hit = q ? checkExit(r, q) : null;
      if (hit) await closeRow(r, hit.price, hit.reason);
      else live.push(r);
    }

    // 2. Pending order fills
    for (const r of rows.filter((x) => x.status === "pending")) {
      const q = quotes[r.symbol];
      if (!q) continue;
      const fill = checkFill(r, q);
      if (fill === null) continue;
      const margin = calcMargin(fill, Number(r.quantity));
      const free = balance + unrealized(live, quotes) - used;
      if (margin > free) {
        await tx
          .update(positions)
          .set({
            status: "cancelled",
            closeReason: "insufficient_margin",
            closedAt: now,
          })
          .where(eq(positions.id, r.id));
        continue;
      }
      await tx
        .update(positions)
        .set({
          status: "open",
          entryPrice: price(fill),
          margin: margin.toFixed(2),
          openedAt: now,
        })
        .where(eq(positions.id, r.id));
      live.push({
        ...r,
        status: "open",
        entryPrice: price(fill),
        margin: margin.toFixed(2),
        openedAt: now,
      });
      used = round2(used + margin);
    }

    // 3. Margin stop-out – close the biggest loser until the account recovers
    while (live.length > 0 && used > 0) {
      const equity = balance + unrealized(live, quotes);
      if (equity / used >= STOP_OUT_LEVEL) break;
      let worst: PositionRow | null = null;
      let worstPnl = Infinity;
      for (const r of live) {
        const q = quotes[r.symbol];
        if (!q) continue;
        const pnl = calcPnl(
          r.side as Side,
          Number(r.entryPrice),
          exitFor(r.side as Side, q),
          Number(r.quantity),
        );
        if (pnl < worstPnl) {
          worstPnl = pnl;
          worst = r;
        }
      }
      if (!worst) break;
      await closeRow(worst, exitFor(worst.side as Side, quotes[worst.symbol]), "stop_out");
      live.splice(live.indexOf(worst), 1);
    }

    if (balance !== startBalance) {
      await tx
        .update(users)
        .set({ balance: Math.max(0, balance).toFixed(2) })
        .where(eq(users.id, userId));
    }
  });
}

export async function loadPortfolio(
  user: { id: number; email: string; name: string },
  opts: { sweep?: boolean } = {},
): Promise<PortfolioDTO> {
  if (opts.sweep !== false) await sweepUser(user.id);
  const [row] = await db.select().from(users).where(eq(users.id, user.id));
  const active = await db
    .select()
    .from(positions)
    .where(
      and(eq(positions.userId, user.id), inArray(positions.status, ["pending", "open"])),
    )
    .orderBy(desc(positions.id));
  const history = await db
    .select()
    .from(positions)
    .where(
      and(eq(positions.userId, user.id), inArray(positions.status, ["closed", "cancelled"])),
    )
    .orderBy(desc(positions.closedAt), desc(positions.id))
    .limit(100);
  return {
    user: { id: user.id, email: user.email, name: user.name },
    balance: Number(row?.balance ?? 0),
    positions: active.map(toDTO),
    history: history.map(toDTO),
  };
}

export interface OrderInput {
  symbol: string;
  symbolName: string;
  side: Side;
  orderType: OrderType;
  quantity: number;
  triggerPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
}

function validateLevels(
  side: Side,
  ref: number,
  sl: number | null,
  tp: number | null,
) {
  if (side === "buy") {
    if (sl !== null && sl >= ref) throw new TradeError("Stop loss must be below the entry price for a buy");
    if (tp !== null && tp <= ref) throw new TradeError("Take profit must be above the entry price for a buy");
  } else {
    if (sl !== null && sl <= ref) throw new TradeError("Stop loss must be above the entry price for a sell");
    if (tp !== null && tp >= ref) throw new TradeError("Take profit must be below the entry price for a sell");
  }
}

export async function placeOrder(userId: number, input: OrderInput) {
  const { symbol, side, orderType } = input;
  if (!/^[A-Za-z0-9_]{2,32}$/.test(symbol)) throw new TradeError("Unknown market");
  if (side !== "buy" && side !== "sell") throw new TradeError("Invalid side");
  if (!["market", "limit", "stop"].includes(orderType)) throw new TradeError("Invalid order type");
  const quantity = Math.round(input.quantity * 100) / 100;
  if (!Number.isFinite(quantity) || quantity < MIN_QTY || quantity > MAX_QTY) {
    throw new TradeError(`Quantity must be between ${MIN_QTY} and ${MAX_QTY}`);
  }

  await sweepUser(userId);

  const openRows = await db
    .select()
    .from(positions)
    .where(and(eq(positions.userId, userId), eq(positions.status, "open")));

  let quotes: Record<string, Quote>;
  try {
    quotes = await getQuotes([symbol, ...openRows.map((r) => r.symbol)]);
  } catch {
    throw new TradeError("Market data is temporarily unavailable. Try again in a moment.", 503);
  }
  const q = quotes[symbol];
  if (!q) throw new TradeError("This market is not available right now", 503);

  const name = (input.symbolName || symbol).slice(0, 80);

  if (orderType === "market") {
    const fill = entryFor(side, q);
    validateLevels(side, fill, input.stopLoss, input.takeProfit);
    const margin = calcMargin(fill, quantity);

    return db.transaction(async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .for("update");
      if (!user) throw new TradeError("Account not found", 404);
      const current = await tx
        .select()
        .from(positions)
        .where(and(eq(positions.userId, userId), eq(positions.status, "open")));
      const used = current.reduce((s, r) => s + Number(r.margin), 0);
      const free = Number(user.balance) + unrealized(current, quotes) - used;
      if (margin > free) {
        throw new TradeError(
          `Insufficient margin. Required ${margin.toFixed(2)}, available ${Math.max(0, free).toFixed(2)}`,
        );
      }
      const [row] = await tx
        .insert(positions)
        .values({
          userId,
          symbol,
          symbolName: name,
          side,
          orderType,
          quantity: quantity.toFixed(4),
          entryPrice: price(fill),
          stopLoss: input.stopLoss === null ? null : price(input.stopLoss),
          takeProfit: input.takeProfit === null ? null : price(input.takeProfit),
          margin: margin.toFixed(2),
          status: "open",
          openedAt: new Date(),
        })
        .returning();
      return toDTO(row);
    });
  }

  // Pending orders
  const trigger = input.triggerPrice;
  if (trigger === null) throw new TradeError("Enter a price for this order");
  const p = entryFor(side, q);
  if (orderType === "limit") {
    if (side === "buy" && trigger >= p) throw new TradeError("Buy limit price must be below the current price");
    if (side === "sell" && trigger <= p) throw new TradeError("Sell limit price must be above the current price");
  } else {
    if (side === "buy" && trigger <= p) throw new TradeError("Buy stop price must be above the current price");
    if (side === "sell" && trigger >= p) throw new TradeError("Sell stop price must be below the current price");
  }
  validateLevels(side, trigger, input.stopLoss, input.takeProfit);

  const [row] = await db
    .insert(positions)
    .values({
      userId,
      symbol,
      symbolName: name,
      side,
      orderType,
      quantity: quantity.toFixed(4),
      triggerPrice: price(trigger),
      stopLoss: input.stopLoss === null ? null : price(input.stopLoss),
      takeProfit: input.takeProfit === null ? null : price(input.takeProfit),
      margin: "0",
      status: "pending",
    })
    .returning();
  return toDTO(row);
}

export async function closePosition(userId: number, id: number) {
  const [existing] = await db
    .select()
    .from(positions)
    .where(and(eq(positions.id, id), eq(positions.userId, userId)));
  if (!existing) throw new TradeError("Position not found", 404);

  if (existing.status === "pending") {
    await db
      .update(positions)
      .set({ status: "cancelled", closeReason: "cancelled", closedAt: new Date() })
      .where(eq(positions.id, id));
    return;
  }
  if (existing.status !== "open") throw new TradeError("Position is already closed");

  let quotes: Record<string, Quote>;
  try {
    quotes = await getQuotes([existing.symbol]);
  } catch {
    throw new TradeError("Market data is temporarily unavailable. Try again in a moment.", 503);
  }
  const q = quotes[existing.symbol];
  if (!q) throw new TradeError("This market is not available right now", 503);

  await db.transaction(async (tx) => {
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    const [r] = await tx
      .select()
      .from(positions)
      .where(and(eq(positions.id, id), eq(positions.userId, userId)));
    if (!user || !r || r.status !== "open") throw new TradeError("Position is already closed");
    const exit = exitFor(r.side as Side, q);
    const pnl = round2(
      calcPnl(r.side as Side, Number(r.entryPrice), exit, Number(r.quantity)),
    );
    await tx
      .update(positions)
      .set({
        status: "closed",
        exitPrice: price(exit),
        pnl: pnl.toFixed(2),
        closeReason: "manual",
        closedAt: new Date(),
      })
      .where(eq(positions.id, id));
    await tx
      .update(users)
      .set({ balance: Math.max(0, Number(user.balance) + pnl).toFixed(2) })
      .where(eq(users.id, userId));
  });
}

export async function modifyPosition(
  userId: number,
  id: number,
  patch: { stopLoss: number | null; takeProfit: number | null; triggerPrice?: number | null },
) {
  const [r] = await db
    .select()
    .from(positions)
    .where(and(eq(positions.id, id), eq(positions.userId, userId)));
  if (!r || (r.status !== "open" && r.status !== "pending")) {
    throw new TradeError("Position not found", 404);
  }
  const side = r.side as Side;
  let ref: number;
  let trigger = n(r.triggerPrice);
  if (r.status === "open") {
    ref = Number(r.entryPrice);
  } else {
    if (patch.triggerPrice !== undefined && patch.triggerPrice !== null) {
      trigger = patch.triggerPrice;
    }
    ref = trigger as number;
  }
  validateLevels(side, ref, patch.stopLoss, patch.takeProfit);
  const [row] = await db
    .update(positions)
    .set({
      stopLoss: patch.stopLoss === null ? null : price(patch.stopLoss),
      takeProfit: patch.takeProfit === null ? null : price(patch.takeProfit),
      ...(r.status === "pending" && trigger !== null
        ? { triggerPrice: price(trigger) }
        : {}),
    })
    .where(eq(positions.id, id))
    .returning();
  return toDTO(row);
}

export async function resetAccount(userId: number) {
  await db.transaction(async (tx) => {
    await tx.delete(positions).where(eq(positions.userId, userId));
    await tx
      .update(users)
      .set({ balance: START_BALANCE.toFixed(2) })
      .where(eq(users.id, userId));
  });
}
