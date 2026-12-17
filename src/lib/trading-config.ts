// Shared (client + server) paper-trading rules.

export type Side = "buy" | "sell";
export type OrderType = "market" | "limit" | "stop";
export type PositionStatus = "pending" | "open" | "closed" | "cancelled";

export const LEVERAGE = 100;
export const START_BALANCE = 10000;
export const MIN_QTY = 0.01;
export const MAX_QTY = 1000;
export const QTY_STEP = 0.01;
// Positions are force-closed when equity / used margin drops below this.
export const STOP_OUT_LEVEL = 0.2;

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function calcMargin(price: number, qty: number) {
  return round2((price * qty) / LEVERAGE);
}

export function calcPnl(side: Side, entry: number, exit: number, qty: number) {
  return (side === "buy" ? exit - entry : entry - exit) * qty;
}

export const CLOSE_REASONS: Record<string, string> = {
  manual: "Closed manually",
  stop_loss: "Stop loss",
  take_profit: "Take profit",
  stop_out: "Margin stop-out",
  insufficient_margin: "Insufficient margin",
  cancelled: "Cancelled",
};
