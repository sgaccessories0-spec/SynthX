import type { OrderType, PositionStatus, Side } from "./trading-config";

export interface PositionDTO {
  id: number;
  symbol: string;
  symbolName: string;
  side: Side;
  orderType: OrderType;
  quantity: number;
  entryPrice: number | null;
  triggerPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  margin: number;
  status: PositionStatus;
  exitPrice: number | null;
  pnl: number | null;
  closeReason: string | null;
  createdAt: string;
  openedAt: string | null;
  closedAt: string | null;
}

export interface UserDTO {
  id: number;
  email: string;
  name: string;
}

export interface PortfolioDTO {
  user: UserDTO | null;
  balance: number;
  positions: PositionDTO[];
  history: PositionDTO[];
}

export interface MarketSymbol {
  symbol: string;
  name: string;
  submarket: string;
  group: string;
  decimals: number;
}

export interface Bar {
  time: number; // unix seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
}

export type ChartType =
  | "candles"
  | "hollow"
  | "bars"
  | "heikin"
  | "line"
  | "area";

export type IndicatorType = "sma" | "ema" | "bb" | "rsi" | "macd" | "stoch" | "atr" | "donchian";

export interface IndicatorConfig {
  id: string;
  type: IndicatorType;
  period: number;
  color: string;
}

export interface IntervalDef {
  id: string;
  label: string;
  short: string;
  granularity: number; // seconds, 0 = raw ticks
  ticks?: boolean;
}
