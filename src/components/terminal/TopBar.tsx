"use client";

import {
  Activity,
  Camera,
  Keyboard,
  LayoutGrid,
  Rewind,
  Settings,
  Palette,
  Menu,
  Check,
  ChevronDown,
  ChartArea,
  ChartBar,
  ChartCandlestick,
  ChartLine,
  LogOut,
  Maximize,
  Minimize,
  RotateCcw,
  Search,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";
import { CHART_TYPES, FAVORITE_INTERVALS, INTERVALS } from "@/lib/config";
import { fmtMoney } from "@/lib/format";
import type { ChartType } from "@/lib/types";
import { useAccount, useTerminal } from "./state";
import { Dropdown, IconButton, MenuItem, SymbolBadge, cn } from "./ui";

const TYPE_ICONS: Record<ChartType, typeof ChartLine> = {
  candles: ChartCandlestick,
  hollow: ChartCandlestick,
  bars: ChartBar,
  heikin: ChartCandlestick,
  line: ChartLine,
  area: ChartArea,
};

function Divider() {
  return <span className="mx-1 hidden h-5 w-px shrink-0 bg-tv-border sm:block" />;
}

export function Logo() {
  return (
    <div className="flex shrink-0 items-center gap-2 pl-1 pr-2">
      <svg viewBox="0 0 64 64" className="h-7 w-7">
        <rect width="64" height="64" rx="14" fill="#ffffff" />
        <path
          d="M12 44 L24 30 L33 38 L52 16"
          fill="none"
          stroke="#000"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="52" cy="16" r="5" fill="#000" />
      </svg>
      <span className="hidden text-[15px] font-bold tracking-tight text-white lg:inline">
        {BRAND.name}
      </span>
    </div>
  );
}

export default function TopBar() {
  const t = useTerminal();
  const acct = useAccount();
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const h = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => null);
  };

  const TypeIcon = TYPE_ICONS[t.chartType];
  const favs = INTERVALS.filter((i) => FAVORITE_INTERVALS.includes(i.id) || i.id === t.interval.id);
  const user = t.portfolio.user;

  return (
    <header className="flex h-12 shrink-0 items-center gap-0.5 border-b border-tv-border bg-tv-bg px-2">
      <Logo />
      <Divider />

      <button
        onClick={() => t.setModal("search")}
        className="flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 transition-colors hover:bg-tv-hover"
        title="Search markets"
      >
        <Search className="h-4 w-4 text-tv-muted" />
        <SymbolBadge symbol={t.symbol} size={20} />
        <span className="hidden max-w-[150px] truncate font-semibold text-white sm:inline sm:max-w-none">
          {t.symbol.name}
        </span>
      </button>

      <Divider />

      <div className="hidden items-center md:flex">
        {favs.map((i) => (
          <button
            key={i.id}
            onClick={() => t.setIntervalId(i.id)}
            className={cn(
              "h-8 min-w-8 rounded-md px-2 text-[13px] font-medium transition-colors hover:bg-tv-hover",
              t.interval.id === i.id ? "text-accent" : "text-tv-text",
            )}
          >
            {i.short}
          </button>
        ))}
      </div>
      <Dropdown
        trigger={(open) => (
          <IconButton active={open} className="gap-0.5 px-1.5" title="Time interval">
            <span className="text-[13px] font-medium md:hidden">{t.interval.short}</span>
            <ChevronDown className="h-4 w-4" />
          </IconButton>
        )}
      >
        {(close) => (
          <div className="max-h-80 overflow-y-auto">
            {INTERVALS.map((i) => (
              <MenuItem
                key={i.id}
                active={i.id === t.interval.id}
                onClick={() => {
                  t.setIntervalId(i.id);
                  close();
                }}
              >
                <span className="w-9 font-semibold">{i.short}</span>
                <span className="text-tv-muted">{i.label}</span>
              </MenuItem>
            ))}
          </div>
        )}
      </Dropdown>

      <Divider />

      <Dropdown
        trigger={(open) => (
          <IconButton active={open} title="Chart type">
            <TypeIcon className="h-[18px] w-[18px]" />
            <ChevronDown className="h-3.5 w-3.5 text-tv-muted" />
          </IconButton>
        )}
      >
        {(close) =>
          CHART_TYPES.map((c) => {
            const Icon = TYPE_ICONS[c.id];
            const disabled = !!t.interval.ticks && c.id !== "line" && c.id !== "area";
            return (
              <MenuItem
                key={c.id}
                disabled={disabled}
                active={c.id === t.chartType}
                className={disabled ? "opacity-40" : ""}
                onClick={() => {
                  t.setChartType(c.id);
                  close();
                }}
              >
                <Icon className="h-4 w-4" />
                {c.label}
                {c.id === t.chartType && <Check className="ml-auto h-4 w-4" />}
              </MenuItem>
            );
          })
        }
      </Dropdown>

      <IconButton onClick={() => t.setModal("indicators")} title="Indicators" className="hidden sm:inline-flex">
        <Activity className="h-[18px] w-[18px]" />
        <span className="hidden text-[13px] font-medium lg:inline">Indicators</span>
        {t.indicators.length > 0 && (
          <span className="rounded-full bg-accent px-1.5 text-[10px] font-semibold text-black">
            {t.indicators.length}
          </span>
        )}
      </IconButton>

      <IconButton
        onClick={() => t.setReplayMode(t.replayMode === "off" ? "select" : "off")}
        active={t.replayMode !== "off"}
        title="Bar replay (Alt+P)"
        className="hidden sm:inline-flex"
      >
        <Rewind className="h-[18px] w-[18px]" />
        <span className="hidden text-[13px] font-medium lg:inline">Replay</span>
      </IconButton>
      <IconButton onClick={() => t.setModal("screener")} title="Markets screener" className="hidden sm:inline-flex">
        <LayoutGrid className="h-[18px] w-[18px]" />
        <span className="hidden text-[13px] font-medium xl:inline">Markets</span>
      </IconButton>

      <Dropdown
        align="right"
        trigger={(open) => (
          <IconButton active={open} className="sm:hidden" title="More">
            <Menu className="h-[18px] w-[18px]" />
          </IconButton>
        )}
      >
        {(close) => (
          <>
            <MenuItem onClick={() => { t.setModal("indicators"); close(); }}>
              <Activity className="h-4 w-4 text-tv-muted" /> Indicators
            </MenuItem>
            <MenuItem
              onClick={() => { t.setReplayMode(t.replayMode === "off" ? "select" : "off"); close(); }}
            >
              <Rewind className="h-4 w-4 text-tv-muted" /> Bar replay
            </MenuItem>
            <MenuItem onClick={() => { t.setModal("screener"); close(); }}>
              <LayoutGrid className="h-4 w-4 text-tv-muted" /> Markets
            </MenuItem>
            <MenuItem onClick={() => { t.setModal("appearance"); close(); }}>
              <Palette className="h-4 w-4 text-tv-muted" /> Chart appearance…
            </MenuItem>
            <MenuItem onClick={() => { window.dispatchEvent(new Event("sx:screenshot")); close(); }}>
              <Camera className="h-4 w-4 text-tv-muted" /> Save chart image
            </MenuItem>
            <MenuItem onClick={() => { t.setModal("shortcuts"); close(); }}>
              <Keyboard className="h-4 w-4 text-tv-muted" /> Keyboard shortcuts
            </MenuItem>
            {!t.portfolio.user && (
              <MenuItem onClick={() => { t.setModal("auth-register"); close(); }}>
                Get started
              </MenuItem>
            )}
          </>
        )}
      </Dropdown>

      <div className="flex-1" />

      <IconButton
        onClick={() => window.dispatchEvent(new Event("sx:screenshot"))}
        title="Save chart image"
        className="hidden sm:inline-flex"
      >
        <Camera className="h-[18px] w-[18px]" />
      </IconButton>
      <IconButton
        onClick={toggleFullscreen}
        title="Fullscreen"
        className="hidden sm:inline-flex"
      >
        {fullscreen ? <Minimize className="h-[18px] w-[18px]" /> : <Maximize className="h-[18px] w-[18px]" />}
      </IconButton>

      <Dropdown
        align="right"
        trigger={(open) => (
          <IconButton active={open} title="Chart settings" className="hidden sm:inline-flex">
            <Settings className="h-[18px] w-[18px]" />
          </IconButton>
        )}
      >
        {(close) => (
          <>
            <div className="px-3 pb-1 pt-2 text-[11px] uppercase tracking-wide text-tv-muted">Price scale</div>
            {(
              [
                ["normal", "Regular"],
                ["log", "Logarithmic"],
                ["percent", "Percentage"],
              ] as const
            ).map(([m, label]) => (
              <MenuItem
                key={m}
                active={t.scaleMode === m}
                onClick={() => {
                  t.setScaleMode(m);
                  close();
                }}
              >
                {label}
                {t.scaleMode === m && <Check className="ml-auto h-4 w-4" />}
              </MenuItem>
            ))}
            <div className="my-1 h-px bg-tv-border" />
            <MenuItem
              onClick={() => {
                t.setShowGrid(!t.showGrid);
                close();
              }}
            >
              Grid lines
              {t.showGrid && <Check className="ml-auto h-4 w-4" />}
            </MenuItem>
            <MenuItem
              onClick={() => {
                t.setModal("appearance");
                close();
              }}
            >
              <Palette className="h-4 w-4 text-tv-muted" /> Chart appearance…
            </MenuItem>
            <MenuItem
              onClick={() => {
                window.dispatchEvent(new Event("sx:reset-view"));
                close();
              }}
            >
              Reset chart view
            </MenuItem>
            <MenuItem
              onClick={() => {
                t.setModal("shortcuts");
                close();
              }}
            >
              <Keyboard className="h-4 w-4 text-tv-muted" /> Keyboard shortcuts
            </MenuItem>
          </>
        )}
      </Dropdown>

      <Divider />

      {!t.portfolioReady ? (
        <div className="h-8 w-24 animate-pulse rounded-md bg-tv-panel" />
      ) : user ? (
        <>
          <button
            onClick={() => {
              t.setBottomTab("account");
              t.setBottomOpen(true);
            }}
            className="mr-1 hidden h-8 items-center gap-2 rounded-md border border-tv-border bg-tv-panel px-2.5 text-[12px] hover:bg-tv-hover sm:flex"
            title="Demo account equity"
          >
            <Wallet className="h-4 w-4 text-accent" />
            <span className="text-tv-muted">Demo</span>
            <span className="tabular font-semibold text-white">{fmtMoney(acct.equity)}</span>
          </button>
          <Dropdown
            align="right"
            trigger={(open) => (
              <button
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[13px] font-bold uppercase text-black hover:bg-accent-hover",
                  open && "ring-2 ring-accent/50",
                )}
                title={user.email}
              >
                {user.name.slice(0, 1)}
              </button>
            )}
          >
            {(close) => (
              <>
                <div className="border-b border-tv-border px-3 py-2.5">
                  <div className="font-semibold text-white">{user.name}</div>
                  <div className="text-[12px] text-tv-muted">{user.email}</div>
                </div>
                <MenuItem
                  onClick={() => {
                    close();
                    if (confirm("Reset your demo account to $10,000 and delete all positions and history?")) {
                      void t.resetAccount();
                    }
                  }}
                >
                  <RotateCcw className="h-4 w-4 text-tv-muted" /> Reset demo account
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    close();
                    void t.logout();
                  }}
                >
                  <LogOut className="h-4 w-4 text-tv-muted" /> Sign out
                </MenuItem>
              </>
            )}
          </Dropdown>
        </>
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => t.setModal("auth-login")}
            className="h-8 rounded-md px-3 text-[13px] font-medium text-tv-text hover:bg-tv-hover"
          >
            Sign in
          </button>
          <button
            onClick={() => t.setModal("auth-register")}
            className="hidden h-8 rounded-md bg-accent px-3 text-[13px] font-semibold text-black hover:bg-accent-hover sm:block"
          >
            Get started
          </button>
        </div>
      )}
    </header>
  );
}
