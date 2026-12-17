"use client";

import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useTerminal } from "./state";
import { cn } from "./ui";

export default function Toasts() {
  const t = useTerminal();
  return (
    <div className="pointer-events-none fixed bottom-14 left-1/2 z-[200] flex -translate-x-1/2 flex-col items-center gap-2 px-3">
      {t.toasts.map((x) => {
        const Icon = x.kind === "success" ? CheckCircle2 : x.kind === "error" ? XCircle : Info;
        return (
          <div
            key={x.id}
            className={cn(
              "toast-in pointer-events-auto flex max-w-[92vw] items-start gap-2.5 rounded-lg border bg-tv-panel px-3.5 py-2.5 text-[13px] text-white shadow-2xl shadow-black/60",
              x.kind === "success" && "border-tv-up/50",
              x.kind === "error" && "border-tv-down/60",
              x.kind === "info" && "border-tv-border",
            )}
          >
            <Icon
              className={cn(
                "mt-0.5 h-4 w-4 shrink-0",
                x.kind === "success" && "text-tv-up",
                x.kind === "error" && "text-tv-down",
                x.kind === "info" && "text-accent",
              )}
            />
            <span className="leading-snug">{x.text}</span>
            <button onClick={() => t.dismissToast(x.id)} className="ml-1 text-tv-muted hover:text-white" aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
