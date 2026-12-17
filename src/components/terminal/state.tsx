"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_APPEARANCE, type Appearance } from "@/lib/appearance";
import { DEFAULT_SYMBOL, DEFAULT_WATCHLIST,
  FALLBACK_SYMBOLS,
  INDICATOR_CATALOG,
  INTERVALS,
} from "@/lib/config";
import type { Tool } from "@/lib/chart/drawings";
import { DEFAULT_FAV_TOOLS } from "./tools";
import { useMarket } from "@/lib/market-store";
import { beep } from "@/lib/sound";
import { fetchSymbols } from "@/lib/symbols";
import {
  calcPnl,
  type OrderType,
  type Side,
} from "@/lib/trading-config";
import type {
  ChartType,
  IndicatorConfig,
  IndicatorType,
  IntervalDef,
  MarketSymbol,
  PortfolioDTO,
  PositionDTO,
} from "@/lib/types";

export type RightTab = "watchlist" | "alerts" | "trade";
export type BottomTab = "positions" | "orders" | "history" | "account";
export type ModalName =
  | "search"
  | "search-add"
  | "indicators"
  | "auth-login"
  | "auth-register"
  | "screener"
  | "shortcuts"
  | "appearance"
  | null;

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  text: string;
}

export type ReplayMode = "off" | "select" | "active";
export type ScaleMode = "normal" | "log" | "percent";

export interface PriceAlert {
  id: string;
  symbol: string;
  price: number;
  dir: "above" | "below";
  createdAt: number;
  triggeredAt: number | null;
}

export interface TicketPrefill {
  side: Side;
  type: OrderType;
  price: number;
  stopLoss?: number;
  takeProfit?: number;
}

export interface OrderParams {
  symbol: string;
  symbolName: string;
  side: Side;
  orderType: OrderType;
  quantity: number;
  triggerPrice?: number | null;
  stopLoss?: number | null;
  takeProfit?: number | null;
}

const EMPTY_PORTFOLIO: PortfolioDTO = { user: null, balance: 0, positions: [], history: [] };
const PALETTE = ["#ffffff", "#ff9800", "#e91e63", "#26c6da", "#9c27b0", "#8bc34a"];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Request failed");
  return data as T;
}

interface Ctx {
  symbols: MarketSymbol[];
  symbol: MarketSymbol;
  symbolByCode: (code: string) => MarketSymbol;
  setSymbol: (code: string) => void;
  interval: IntervalDef;
  setIntervalId: (id: string) => void;
  chartType: ChartType;
  setChartType: (t: ChartType) => void;
  indicators: IndicatorConfig[];
  addIndicator: (type: IndicatorType) => void;
  updateIndicator: (id: string, patch: Partial<IndicatorConfig>) => void;
  removeIndicator: (id: string) => void;
  watchlist: string[];
  toggleWatch: (code: string) => void;
  tool: Tool;
  setTool: (t: Tool) => void;
  magnet: boolean;
  setMagnet: (v: boolean) => void;
  drawingsVisible: boolean;
  setDrawingsVisible: (v: boolean) => void;
  clearTick: number;
  clearDrawings: () => void;
  rightTab: RightTab | null;
  setRightTab: (t: RightTab | null) => void;
  bottomOpen: boolean;
  setBottomOpen: (v: boolean) => void;
  bottomTab: BottomTab;
  setBottomTab: (t: BottomTab) => void;
  quantity: number;
  setQuantity: (q: number) => void;
  modal: ModalName;
  setModal: (m: ModalName) => void;
  modifyTarget: PositionDTO | null;
  setModifyTarget: (p: PositionDTO | null) => void;
  portfolio: PortfolioDTO;
  portfolioReady: boolean;
  refreshPortfolio: () => Promise<void>;
  authenticate: (mode: "login" | "register", body: Record<string, string>) => Promise<void>;
  logout: () => Promise<void>;
  submitOrder: (o: OrderParams) => Promise<boolean>;
  closePosition: (p: PositionDTO) => Promise<void>;
  modifyPosition: (
    id: number,
    patch: { stopLoss: number | null; takeProfit: number | null; triggerPrice?: number | null },
  ) => Promise<void>;
  resetAccount: () => Promise<void>;
  replayMode: ReplayMode;
  setReplayMode: (m: ReplayMode) => void;
  alerts: PriceAlert[];
  addAlert: (symbol: string, price: number, ref: number) => void;
  removeAlert: (id: string) => void;
  triggerAlert: (id: string) => void;
  ticketPrefill: TicketPrefill | null;
  prefillTicket: (p: TicketPrefill) => void;
  clearTicketPrefill: () => void;
  scaleMode: ScaleMode;
  setScaleMode: (m: ScaleMode) => void;
  appearance: Appearance;
  setAppearance: (patch: Partial<Appearance>) => void;
  favTools: Tool[];
  toggleFavTool: (id: Tool) => void;
  isMobile: boolean;
  showGrid: boolean;
  setShowGrid: (v: boolean) => void;
  toasts: Toast[];
  toast: (kind: Toast["kind"], text: string) => void;
  dismissToast: (id: number) => void;
}

const TerminalContext = createContext<Ctx | null>(null);

export function useTerminal() {
  const c = useContext(TerminalContext);
  if (!c) throw new Error("useTerminal must be used inside <TerminalProvider>");
  return c;
}

const PREFS_KEY = "sx:prefs:v1";
const ALERTS_KEY = "sx:alerts:v1";

export function TerminalProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [symbols, setSymbols] = useState<MarketSymbol[]>(FALLBACK_SYMBOLS);
  const [symbolCode, setSymbolCode] = useState(DEFAULT_SYMBOL);
  const [intervalId, setIntervalId] = useState("5m");
  const [chartType, setChartType] = useState<ChartType>("candles");
  const [indicators, setIndicators] = useState<IndicatorConfig[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>(DEFAULT_WATCHLIST);
  const [tool, setTool] = useState<Tool>("cursor");
  const [magnet, setMagnet] = useState(false);
  const [drawingsVisible, setDrawingsVisible] = useState(true);
  const [clearTick, setClearTick] = useState(0);
  const [rightTab, setRightTab] = useState<RightTab | null>("watchlist");
  const [bottomOpen, setBottomOpen] = useState(true);
  const [bottomTab, setBottomTab] = useState<BottomTab>("positions");
  const [quantity, setQuantity] = useState(1);
  const [modal, setModal] = useState<ModalName>(null);
  const [modifyTarget, setModifyTarget] = useState<PositionDTO | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioDTO>(EMPTY_PORTFOLIO);
  const [portfolioReady, setPortfolioReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isMobile, setIsMobile] = useState(false);
  const toastId = useRef(1);
  const [replayMode, setReplayMode] = useState<ReplayMode>("off");
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [ticketPrefill, setTicketPrefill] = useState<TicketPrefill | null>(null);
  const [scaleMode, setScaleMode] = useState<ScaleMode>("normal");
  const [showGrid, setShowGrid] = useState(true);
  const [appearance, setAppearanceState] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [favTools, setFavTools] = useState<Tool[]>(DEFAULT_FAV_TOOLS);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // ---- preferences
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.symbol === "string") setSymbolCode(p.symbol);
        if (INTERVALS.some((i) => i.id === p.interval)) setIntervalId(p.interval);
        if (typeof p.chartType === "string") setChartType(p.chartType);
        if (Array.isArray(p.indicators)) setIndicators(p.indicators);
        if (Array.isArray(p.watchlist) && p.watchlist.length) setWatchlist(p.watchlist);
        if (typeof p.quantity === "number") setQuantity(p.quantity);
        if (p.rightTab === null || p.rightTab === "watchlist" || p.rightTab === "trade" || p.rightTab === "alerts") {
          setRightTab(p.rightTab);
        }
        if (typeof p.bottomOpen === "boolean") setBottomOpen(p.bottomOpen);
        if (p.scaleMode === "log" || p.scaleMode === "percent") setScaleMode(p.scaleMode);
        if (p.showGrid === false) setShowGrid(false);
        if (p.appearance) setAppearanceState({ ...DEFAULT_APPEARANCE, ...p.appearance });
        if (Array.isArray(p.favTools)) setFavTools(p.favTools);
      } else if (window.innerWidth < 1100) {
        setRightTab(null);
      }
    } catch {
      /* ignore corrupted prefs */
    }
    try {
      const ra = localStorage.getItem(ALERTS_KEY);
      if (ra) setAlerts(JSON.parse(ra));
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          symbol: symbolCode,
          interval: intervalId,
          chartType,
          indicators,
          watchlist,
          quantity,
          rightTab,
          bottomOpen,
          scaleMode,
          showGrid,
          appearance,
          favTools,
        }),
      );
    } catch {
      /* storage unavailable */
    }
  }, [hydrated, symbolCode, intervalId, chartType, indicators, watchlist, quantity, rightTab, bottomOpen, scaleMode, showGrid, appearance, favTools]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts.slice(-60)));
    } catch {
      /* ignore */
    }
  }, [hydrated, alerts]);

  // ---- symbol catalogue
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      for (let attempt = 0; attempt < 8 && !cancelled; attempt++) {
        try {
          const list = await fetchSymbols();
          if (!cancelled) setSymbols(list);
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const symbolMap = useMemo(() => {
    const m: Record<string, MarketSymbol> = {};
    for (const s of symbols) m[s.symbol] = s;
    return m;
  }, [symbols]);

  const symbolByCode = useCallback(
    (code: string): MarketSymbol =>
      symbolMap[code] ??
      FALLBACK_SYMBOLS.find((s) => s.symbol === code) ?? {
        symbol: code,
        name: code,
        submarket: "",
        group: "Other",
        decimals: 2,
      },
    [symbolMap],
  );

  const symbol = useMemo(() => symbolByCode(symbolCode), [symbolByCode, symbolCode]);
  const interval = useMemo(
    () => INTERVALS.find((i) => i.id === intervalId) ?? INTERVALS[4],
    [intervalId],
  );

  // ---- toasts
  const dismissToast = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);
  const toast = useCallback(
    (kind: Toast["kind"], text: string) => {
      const id = toastId.current++;
      setToasts((t) => [...t.slice(-3), { id, kind, text }]);
      setTimeout(() => dismissToast(id), kind === "error" ? 6000 : 3800);
    },
    [dismissToast],
  );

  // ---- portfolio
  const refreshPortfolio = useCallback(async () => {
    try {
      const p = await api<PortfolioDTO>("/api/portfolio");
      setPortfolio(p);
    } catch {
      /* keep last known state */
    } finally {
      setPortfolioReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshPortfolio();
  }, [refreshPortfolio]);

  const userId = portfolio.user?.id;
  useEffect(() => {
    if (!userId) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refreshPortfolio();
    }, 3000);
    return () => clearInterval(id);
  }, [userId, refreshPortfolio]);

  const authenticate = useCallback(
    async (mode: "login" | "register", body: Record<string, string>) => {
      const p = await api<PortfolioDTO>(`/api/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setPortfolio(p);
      setModal(null);
      toast(
        "success",
        mode === "register"
          ? "Welcome! Your demo account is funded with $10,000."
          : `Welcome back, ${p.user?.name ?? ""}`,
      );
    },
    [toast],
  );

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => null);
    setPortfolio(EMPTY_PORTFOLIO);
    toast("info", "Signed out");
  }, [toast]);

  const submitOrder = useCallback(
    async (o: OrderParams) => {
      if (!portfolio.user) {
        setModal("auth-login");
        toast("info", "Sign in to start trading with your demo account");
        return false;
      }
      try {
        const res = await api<{ position: PositionDTO }>("/api/orders", {
          method: "POST",
          body: JSON.stringify(o),
        });
        const p = res.position;
        if (p.status === "open") {
          toast(
            "success",
            `${p.side === "buy" ? "Bought" : "Sold"} ${p.quantity} × ${p.symbolName} @ ${p.entryPrice}`,
          );
        } else {
          toast("success", `${o.orderType} order placed for ${p.symbolName} @ ${p.triggerPrice}`);
        }
        beep("success");
        await refreshPortfolio();
        return true;
      } catch (e) {
        toast("error", e instanceof Error ? e.message : "Order failed");
        return false;
      }
    },
    [portfolio.user, refreshPortfolio, toast],
  );

  const closePosition = useCallback(
    async (p: PositionDTO) => {
      try {
        await api(`/api/positions/${p.id}`, { method: "DELETE" });
        toast("success", p.status === "pending" ? "Order cancelled" : `${p.symbolName} position closed`);
        await refreshPortfolio();
      } catch (e) {
        toast("error", e instanceof Error ? e.message : "Could not close position");
      }
    },
    [refreshPortfolio, toast],
  );

  const modifyPosition = useCallback(
    async (
      id: number,
      patch: { stopLoss: number | null; takeProfit: number | null; triggerPrice?: number | null },
    ) => {
      await api(`/api/positions/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      toast("success", "Order updated");
      await refreshPortfolio();
    },
    [refreshPortfolio, toast],
  );

  const resetAccount = useCallback(async () => {
    try {
      const p = await api<PortfolioDTO>("/api/account/reset", { method: "POST" });
      setPortfolio(p);
      toast("success", "Demo account reset to $10,000");
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Reset failed");
    }
  }, [toast]);

  // ---- indicators / watchlist
  const addIndicator = useCallback((type: IndicatorType) => {
    setIndicators((list) => {
      const meta = INDICATOR_CATALOG.find((c) => c.type === type)!;
      const used = list.filter((i) => i.type === type).length;
      const color =
        type === "rsi" || type === "macd" || used === 0
          ? meta.color
          : PALETTE[(PALETTE.indexOf(meta.color) + used) % PALETTE.length];
      return [
        ...list,
        {
          id: Math.random().toString(36).slice(2, 9),
          type,
          period: used === 0 ? meta.defaultPeriod : meta.defaultPeriod * (used + 1),
          color,
        },
      ];
    });
  }, []);
  const updateIndicator = useCallback((id: string, patch: Partial<IndicatorConfig>) => {
    setIndicators((l) => l.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }, []);
  const removeIndicator = useCallback((id: string) => {
    setIndicators((l) => l.filter((i) => i.id !== id));
  }, []);
  const toggleWatch = useCallback((code: string) => {
    setWatchlist((w) => (w.includes(code) ? w.filter((x) => x !== code) : [...w, code]));
  }, []);

  const addAlert = useCallback(
    (sym: string, price: number, ref: number) => {
      const dir = price >= ref ? "above" : "below";
      setAlerts((l) => [
        ...l,
        { id: Math.random().toString(36).slice(2, 9), symbol: sym, price, dir, createdAt: Date.now(), triggeredAt: null },
      ]);
      toast("success", `Alert created: ${sym} ${dir === "above" ? "rises to" : "falls to"} ${price}`);
    },
    [toast],
  );
  const removeAlert = useCallback((id: string) => setAlerts((l) => l.filter((a) => a.id !== id)), []);
  const triggerAlert = useCallback((id: string) => {
    setAlerts((l) => l.map((a) => (a.id === id && a.triggeredAt === null ? { ...a, triggeredAt: Date.now() } : a)));
  }, []);

  const value: Ctx = {
    symbols,
    symbol,
    symbolByCode,
    setSymbol: setSymbolCode,
    interval,
    setIntervalId,
    chartType,
    setChartType,
    indicators,
    addIndicator,
    updateIndicator,
    removeIndicator,
    watchlist,
    toggleWatch,
    tool,
    setTool,
    magnet,
    setMagnet,
    drawingsVisible,
    setDrawingsVisible,
    clearTick,
    clearDrawings: () => setClearTick((n) => n + 1),
    rightTab,
    setRightTab,
    bottomOpen,
    setBottomOpen,
    bottomTab,
    setBottomTab,
    quantity,
    setQuantity,
    modal,
    setModal,
    modifyTarget,
    setModifyTarget,
    portfolio,
    portfolioReady,
    refreshPortfolio,
    authenticate,
    logout,
    submitOrder,
    closePosition,
    modifyPosition,
    resetAccount,
    replayMode,
    setReplayMode,
    alerts,
    addAlert,
    removeAlert,
    triggerAlert,
    ticketPrefill,
    prefillTicket: (p) => {
      setTicketPrefill(p);
      setRightTab("trade");
    },
    clearTicketPrefill: () => setTicketPrefill(null),
    scaleMode,
    setScaleMode,
    showGrid,
    setShowGrid,
    appearance,
    setAppearance: (patch) => setAppearanceState((a) => ({ ...a, ...patch })),
    isMobile,
    favTools,
    toggleFavTool: (id) =>
      setFavTools((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])),
    toasts,
    toast,
    dismissToast,
  };

  return (
    <TerminalContext.Provider value={value}>
      {hydrated ? children : <div className="h-dvh w-full bg-tv-bg" />}
    </TerminalContext.Provider>
  );
}

/** Live account figures: equity, margin and per-position P&L from streaming quotes. */
export function useAccount() {
  const { portfolio } = useTerminal();
  const market = useMarket();
  return useMemo(() => {
    let unrealized = 0;
    let used = 0;
    const pnl: Record<number, number | null> = {};
    for (const p of portfolio.positions) {
      if (p.status !== "open" || p.entryPrice === null) continue;
      used += p.margin;
      const q = market.quotes[p.symbol];
      if (!q) {
        pnl[p.id] = null;
        continue;
      }
      const exit = p.side === "buy" ? q.bid : q.ask;
      const v = calcPnl(p.side, p.entryPrice, exit, p.quantity);
      pnl[p.id] = v;
      unrealized += v;
    }
    const equity = portfolio.balance + unrealized;
    return {
      balance: portfolio.balance,
      equity,
      unrealized,
      used,
      free: equity - used,
      level: used > 0 ? (equity / used) * 100 : null,
      pnl,
    };
  }, [portfolio, market]);
}
