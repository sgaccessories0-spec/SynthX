"use client";

import { Loader2, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { symbolBadge } from "@/lib/symbols";
import type { MarketSymbol } from "@/lib/types";

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return <Loader2 className={cn("animate-spin text-tv-muted", className)} />;
}

export function SymbolBadge({
  symbol,
  size = 24,
}: {
  symbol: Pick<MarketSymbol, "name" | "group">;
  size?: number;
}) {
  const b = symbolBadge(symbol);
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{
        width: size,
        height: size,
        background: b.color,
        fontSize: Math.max(8, size * 0.36),
        letterSpacing: "-0.02em",
      }}
    >
      {b.text}
      {b.sub && (
        <span
          className="absolute -bottom-0.5 -right-0.5 rounded-full bg-tv-bg px-[3px] text-[7px] font-semibold leading-[10px] text-tv-text"
        >
          {b.sub}
        </span>
      )}
    </span>
  );
}

export function IconButton({
  active,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      {...rest}
      className={cn(
        "h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-tv-text transition-colors hover:bg-tv-hover disabled:opacity-40",
        // `hidden` in the caller's className must win, so only set a display when none is given
        !className?.includes("hidden") && "inline-flex",
        active && "bg-tv-hover text-accent",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function useClickOutside<T extends HTMLElement>(onOutside: () => void, active: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOutside();
    };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [active, onOutside]);
  return ref;
}

export function Dropdown({
  trigger,
  children,
  align = "left",
  className,
  dropUp = false,
}: {
  trigger: (open: boolean) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  className?: string;
  dropUp?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useClickOutside<HTMLDivElement>(close, open);
  return (
    <div ref={ref} className="relative">
      <div onClick={() => setOpen((o) => !o)}>{trigger(open)}</div>
      {open && (
        <div
          className={cn(
            "pop-in absolute z-50 min-w-48 overflow-hidden rounded-lg border border-tv-border bg-tv-panel py-1 shadow-2xl shadow-black/50",
            dropUp ? "bottom-full mb-1" : "top-full mt-1",
            align === "right" ? "right-0" : "left-0",
            className,
          )}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  active,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      {...rest}
      className={cn(
        "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-tv-text hover:bg-tv-hover",
        active && "text-accent",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Modal({
  title,
  onClose,
  children,
  width = 560,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 p-2 pt-3 backdrop-blur-[1px] sm:p-4 sm:pt-[8vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="pop-in flex max-h-[86vh] w-full flex-col overflow-hidden rounded-xl border border-tv-border bg-tv-panel shadow-2xl shadow-black/60 sm:max-h-[84vh]"
        style={{ maxWidth: width }}
      >
        <div className="flex items-center justify-between border-b border-tv-border px-5 py-3.5">
          <h2 className="text-base font-semibold text-white">{title}</h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-tv-muted hover:bg-tv-hover hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-tv-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-tv-muted">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-md border border-tv-border bg-tv-bg px-3 py-2 text-[13px] text-white outline-none placeholder:text-tv-muted/70 focus:border-accent tabular";
