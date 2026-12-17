"use client";

import { Send, Trash2 } from "lucide-react";
import type { Drawing, DrawingManager } from "@/lib/chart/drawings";
import { cn } from "./ui";

const SWATCHES = ["#089981", "#2ecc71", "#ffffff", "#f0b90b", "#ff9800", "#b388ff", "#f23645", "#ff5c8a"];

function Row({
  label,
  value,
  onPick,
}: {
  label: string;
  value: string;
  onPick: (c: string) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-11 shrink-0 text-[11px] text-tv-muted">{label}</span>
      {SWATCHES.map((c) => (
        <button
          key={c}
          onClick={() => onPick(c)}
          aria-label={`${label} colour ${c}`}
          className={cn(
            "h-5 w-5 rounded-full border-2",
            value.toLowerCase() === c ? "border-white ring-1 ring-black" : "border-transparent",
          )}
          style={{ background: c }}
        />
      ))}
      <label
        title="Custom colour"
        className="relative h-5 w-5 cursor-pointer overflow-hidden rounded-full border-2 border-tv-border"
        style={{ background: "conic-gradient(#f23645, #f0b90b, #2ecc71, #26c6da, #b388ff, #ff5c8a, #f23645)" }}
      >
        <input
          type="color"
          value={value}
          onChange={(e) => onPick(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label={`${label} custom colour`}
        />
      </label>
    </div>
  );
}

/** Style + risk/reward controls for a selected long / short position drawing. */
export default function PositionToolbar({
  drawing,
  dm,
  decimals,
  qty,
  onSend,
}: {
  drawing: Drawing;
  dm: DrawingManager | null;
  decimals: number;
  qty: number;
  onSend: () => void;
}) {
  const [entry, target, stop] = drawing.points;
  const risk = Math.abs(entry.price - stop.price);
  const reward = Math.abs(target.price - entry.price);
  const rr = risk > 0 ? reward / risk : 0;
  const long = drawing.type === "long";

  const commitRR = (raw: string) => {
    const n = parseFloat(raw);
    if (Number.isFinite(n) && n > 0 && n < 1000) dm?.setRiskReward(n);
  };

  return (
    <div className="pop-in absolute right-24 top-[84px] z-20 w-[318px] space-y-2 rounded-lg border border-tv-border bg-tv-panel p-2.5 shadow-xl shadow-black/50">
      <div className="flex items-center justify-between">
        <span className={cn("text-[12px] font-bold uppercase tracking-wide", long ? "text-tv-up" : "text-tv-down")}>
          {long ? "Long" : "Short"} position
        </span>
        <span className="tabular text-[11px] text-tv-muted">
          Risk ${(risk * qty).toFixed(2)} · Reward ${(reward * qty).toFixed(2)}
        </span>
      </div>

      <Row label="Profit" value={drawing.color} onPick={(c) => dm?.updateSelected({ color: c })} />
      <Row label="Stop" value={drawing.color2 ?? "#f23645"} onPick={(c) => dm?.updateSelected({ color2: c })} />

      <div className="flex items-center gap-2">
        <span className="w-11 shrink-0 text-[11px] text-tv-muted">R : R</span>
        <span className="text-[12px] text-tv-muted">1 :</span>
        <input
          key={`${drawing.id}-${rr.toFixed(3)}`}
          type="number"
          min={0.1}
          step={0.1}
          defaultValue={Number(rr.toFixed(2))}
          onBlur={(e) => commitRR(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="tabular w-20 rounded border border-tv-border bg-tv-bg px-2 py-1 text-center text-[13px] font-semibold text-white outline-none focus:border-accent"
          aria-label="Reward to risk ratio"
        />
        <div className="flex gap-1">
          {[1, 2, 3].map((v) => (
            <button
              key={v}
              onClick={() => dm?.setRiskReward(v)}
              className="rounded border border-tv-border px-1.5 py-1 text-[11px] font-semibold text-tv-text hover:bg-tv-hover"
            >
              1:{v}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-1.5 pt-0.5">
        <button
          onClick={onSend}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-accent py-1.5 text-[12px] font-bold text-black hover:bg-accent-hover"
          title="Fill the order ticket with this entry, stop loss and take profit"
        >
          <Send className="h-3.5 w-3.5" /> Send to order ticket
        </button>
        <button
          onClick={() => dm?.deleteSelected()}
          className="flex h-8 w-9 items-center justify-center rounded-md border border-tv-border text-tv-muted hover:bg-tv-hover hover:text-tv-down"
          title="Delete (Del)"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="text-[10px] leading-snug text-tv-muted">
        Drag the handles: left = entry, middle = target &amp; stop, right = width. Size uses your order quantity ({qty}).
      </div>
    </div>
  );
}
