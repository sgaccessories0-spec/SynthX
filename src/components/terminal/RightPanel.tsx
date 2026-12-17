"use client";

import { ArrowDownUp, Bell, List } from "lucide-react";
import AlertsPanel from "./AlertsPanel";
import OrderTicket from "./OrderTicket";
import { useTerminal, type RightTab } from "./state";
import Watchlist from "./Watchlist";
import { cn } from "./ui";

const TABS: { id: RightTab; label: string; icon: typeof List }[] = [
  { id: "watchlist", label: "Watchlist", icon: List },
  { id: "alerts", label: "Alerts", icon: Bell },
  { id: "trade", label: "Trade", icon: ArrowDownUp },
];

export default function RightPanel() {
  const t = useTerminal();
  const activeAlerts = t.alerts.filter((a) => a.triggeredAt === null).length;
  return (
    <div className="flex shrink-0">
      {t.rightTab && (
        <div
          className="fixed inset-0 top-12 z-30 bg-black/55 md:hidden"
          onClick={() => t.setRightTab(null)}
          aria-hidden
        />
      )}
      {t.rightTab && (
        <aside className="w-[340px] border-l border-tv-border bg-tv-bg max-md:fixed max-md:bottom-0 max-md:right-12 max-md:top-12 max-md:z-40 max-md:w-[min(340px,calc(100vw-48px))] max-md:shadow-2xl max-md:shadow-black">
          {t.rightTab === "watchlist" ? <Watchlist /> : t.rightTab === "alerts" ? <AlertsPanel /> : <OrderTicket />}
        </aside>
      )}
      <nav className="flex w-12 shrink-0 flex-col items-center gap-1 border-l border-tv-border bg-tv-bg py-2 max-md:z-40">
        {TABS.map(({ id, label, icon: Icon }) => (
          <div key={id} className="group relative">
            <button
              onClick={() => t.setRightTab(t.rightTab === id ? null : id)}
              aria-label={label}
              className={cn(
                "relative flex h-10 w-10 items-center justify-center rounded-md text-tv-text transition-colors hover:bg-tv-hover",
                t.rightTab === id && "bg-accent/20 text-accent",
              )}
            >
              <Icon className="h-5 w-5" />
              {id === "alerts" && activeAlerts > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-tv-orange px-1 text-[9px] font-bold text-black">
                  {activeAlerts}
                </span>
              )}
            </button>
            <span className="pointer-events-none absolute right-full top-1/2 z-50 mr-2 hidden -translate-y-1/2 whitespace-nowrap rounded-md border border-tv-border bg-tv-panel px-2 py-1 text-[12px] text-white shadow-lg group-hover:block">
              {label}
            </span>
          </div>
        ))}
      </nav>
    </div>
  );
}
