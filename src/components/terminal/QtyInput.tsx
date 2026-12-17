"use client";

import { Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { MAX_QTY, MIN_QTY, QTY_STEP } from "@/lib/trading-config";
import { cn } from "./ui";

export function clampQty(n: number) {
  if (!Number.isFinite(n)) return MIN_QTY;
  return Math.min(MAX_QTY, Math.max(MIN_QTY, Math.round(n * 100) / 100));
}

export default function QtyInput({
  value,
  onChange,
  compact,
  className,
}: {
  value: number;
  onChange: (n: number) => void;
  compact?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    if (parseFloat(text) !== value) setText(String(value));
    // only react to external changes of the value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = () => {
    const n = clampQty(parseFloat(text));
    setText(String(n));
    onChange(n);
  };
  const bump = (dir: 1 | -1) => {
    const step = value >= 10 ? 1 : value >= 1 ? 0.1 : QTY_STEP;
    const n = clampQty(Math.round((value + dir * step) * 100) / 100);
    setText(String(n));
    onChange(n);
  };

  return (
    <div
      className={cn(
        "flex items-stretch overflow-hidden rounded-md border border-tv-border bg-tv-bg",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => bump(-1)}
        className={cn("px-1.5 text-tv-muted hover:bg-tv-hover hover:text-white", compact && "px-1")}
        aria-label="Decrease quantity"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        value={text}
        inputMode="decimal"
        onChange={(e) => {
          const v = e.target.value;
          if (!/^\d*\.?\d{0,2}$/.test(v)) return;
          setText(v);
          const n = parseFloat(v);
          if (Number.isFinite(n) && n >= MIN_QTY && n <= MAX_QTY) onChange(n);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className={cn(
          "tabular min-w-0 flex-1 bg-transparent text-center text-white outline-none",
          compact ? "w-14 text-[12px]" : "w-full py-2 text-[13px]",
        )}
      />
      <button
        type="button"
        onClick={() => bump(1)}
        className={cn("px-1.5 text-tv-muted hover:bg-tv-hover hover:text-white", compact && "px-1")}
        aria-label="Increase quantity"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
