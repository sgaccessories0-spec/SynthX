import type { ChartType, IndicatorType, IntervalDef, MarketSymbol } from "./types";

export const INTERVALS: IntervalDef[] = [
  { id: "1t", label: "Ticks", short: "1T", granularity: 0, ticks: true },
  { id: "1m", label: "1 minute", short: "1m", granularity: 60 },
  { id: "2m", label: "2 minutes", short: "2m", granularity: 120 },
  { id: "3m", label: "3 minutes", short: "3m", granularity: 180 },
  { id: "5m", label: "5 minutes", short: "5m", granularity: 300 },
  { id: "10m", label: "10 minutes", short: "10m", granularity: 600 },
  { id: "15m", label: "15 minutes", short: "15m", granularity: 900 },
  { id: "30m", label: "30 minutes", short: "30m", granularity: 1800 },
  { id: "1h", label: "1 hour", short: "1h", granularity: 3600 },
  { id: "2h", label: "2 hours", short: "2h", granularity: 7200 },
  { id: "4h", label: "4 hours", short: "4h", granularity: 14400 },
  { id: "8h", label: "8 hours", short: "8h", granularity: 28800 },
  { id: "1d", label: "1 day", short: "1D", granularity: 86400 },
];

export const FAVORITE_INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"];

export const CHART_TYPES: { id: ChartType; label: string }[] = [
  { id: "candles", label: "Candles" },
  { id: "hollow", label: "Hollow candles" },
  { id: "bars", label: "Bars" },
  { id: "heikin", label: "Heikin Ashi" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
];

export const INDICATOR_CATALOG: {
  type: IndicatorType;
  label: string;
  description: string;
  defaultPeriod: number;
  color: string;
  pane: "overlay" | "separate";
}[] = [
  { type: "sma", label: "Moving Average", description: "Simple moving average (SMA)", defaultPeriod: 20, color: "#ffffff", pane: "overlay" },
  { type: "ema", label: "Moving Average Exponential", description: "Exponential moving average (EMA)", defaultPeriod: 50, color: "#f0b90b", pane: "overlay" },
  { type: "bb", label: "Bollinger Bands", description: "Volatility bands around an SMA", defaultPeriod: 20, color: "#26c6da", pane: "overlay" },
  { type: "rsi", label: "Relative Strength Index", description: "Momentum oscillator, 0–100", defaultPeriod: 14, color: "#9c27b0", pane: "separate" },
  { type: "macd", label: "MACD", description: "Moving average convergence divergence", defaultPeriod: 12, color: "#ffffff", pane: "separate" },
  { type: "stoch", label: "Stochastic Oscillator", description: "Momentum vs. recent range (%K / %D)", defaultPeriod: 14, color: "#ffffff", pane: "separate" },
  { type: "atr", label: "Average True Range", description: "Volatility measure (Wilder)", defaultPeriod: 14, color: "#f0b90b", pane: "separate" },
  { type: "donchian", label: "Donchian Channels", description: "Highest high / lowest low channel", defaultPeriod: 20, color: "#26c6da", pane: "overlay" },
];

export const DEFAULT_SYMBOL = "R_75";

export const DEFAULT_WATCHLIST = [
  "R_10",
  "R_25",
  "R_50",
  "R_75",
  "R_100",
  "1HZ100V",
  "1HZ75V",
  "BOOM1000",
  "CRASH1000",
  "JD50",
  "stpRNG",
  "RB100",
];

// Used until the live catalogue has been downloaded.
const f = (symbol: string, name: string, submarket: string, decimals: number): MarketSymbol => ({
  symbol,
  name,
  submarket,
  group: GROUPS[submarket] ?? "Other",
  decimals,
});

export const GROUPS: Record<string, string> = {
  random_index: "Volatility Indices",
  crash_index: "Boom & Crash",
  jump_index: "Jump Indices",
  step_index: "Step Indices",
  range_index: "Range Break",
  random_daily: "Daily Reset",
};
export const GROUP_ORDER = Object.values(GROUPS);

export const FALLBACK_SYMBOLS: MarketSymbol[] = [
  f("R_10", "Volatility 10 Index", "random_index", 3),
  f("R_25", "Volatility 25 Index", "random_index", 3),
  f("R_50", "Volatility 50 Index", "random_index", 4),
  f("R_75", "Volatility 75 Index", "random_index", 4),
  f("R_100", "Volatility 100 Index", "random_index", 2),
  f("1HZ10V", "Volatility 10 (1s) Index", "random_index", 2),
  f("1HZ25V", "Volatility 25 (1s) Index", "random_index", 2),
  f("1HZ50V", "Volatility 50 (1s) Index", "random_index", 2),
  f("1HZ75V", "Volatility 75 (1s) Index", "random_index", 2),
  f("1HZ100V", "Volatility 100 (1s) Index", "random_index", 2),
  f("BOOM500", "Boom 500 Index", "crash_index", 3),
  f("BOOM1000", "Boom 1000 Index", "crash_index", 3),
  f("CRASH500", "Crash 500 Index", "crash_index", 3),
  f("CRASH1000", "Crash 1000 Index", "crash_index", 3),
  f("JD10", "Jump 10 Index", "jump_index", 2),
  f("JD25", "Jump 25 Index", "jump_index", 2),
  f("JD50", "Jump 50 Index", "jump_index", 2),
  f("JD75", "Jump 75 Index", "jump_index", 2),
  f("JD100", "Jump 100 Index", "jump_index", 2),
  f("stpRNG", "Step Index 100", "step_index", 1),
  f("RB100", "Range Break 100 Index", "range_index", 1),
  f("RB200", "Range Break 200 Index", "range_index", 1),
  f("RDBEAR", "Bear Market Index", "random_daily", 4),
  f("RDBULL", "Bull Market Index", "random_daily", 4),
];
