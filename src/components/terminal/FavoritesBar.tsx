"use client";

import { GripVertical, Redo2, Star, Undo2 } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { useTerminal } from "./state";
import { TOOL_DEFS, TOOL_GROUPS, toolDef } from "./tools";
import { Dropdown, cn } from "./ui";

const KEY = "sx:favbar:v1";

/** Floating, draggable bar holding the user's favourite drawing tools. */
export default function FavoritesBar({ history }: { history: { undo: boolean; redo: boolean } }) {
  const t = useTerminal();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  // restore the saved position (clamped to the current chart size)
  useEffect(() => {
    try {
      if (window.innerWidth < 768) return; // phones keep the default spot
      const raw = localStorage.getItem(KEY);
      const el = ref.current;
      const parent = el?.parentElement;
      if (!raw || !el || !parent) return;
      const p = JSON.parse(raw) as { x: number; y: number };
      setPos({
        x: Math.min(Math.max(0, p.x), Math.max(0, parent.clientWidth - el.offsetWidth)),
        y: Math.min(Math.max(0, p.y), Math.max(0, parent.clientHeight - el.offsetHeight)),
      });
    } catch {
      /* ignore */
    }
  }, []);

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const r = el.getBoundingClientRect();
    const pr = parent.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
    setPos({ x: r.left - pr.left, y: r.top - pr.top });
    e.preventDefault();
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!drag.current || !el || !parent) return;
    const pr = parent.getBoundingClientRect();
    setPos({
      x: Math.min(Math.max(0, e.clientX - pr.left - drag.current.dx), Math.max(0, parent.clientWidth - el.offsetWidth)),
      y: Math.min(Math.max(0, e.clientY - pr.top - drag.current.dy), Math.max(0, parent.clientHeight - el.offsetHeight)),
    });
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    try {
      if (pos) localStorage.setItem(KEY, JSON.stringify(pos));
    } catch {
      /* ignore */
    }
  };
  const resetPos = () => {
    setPos(null);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  };

  const favs = t.favTools.map((id) => toolDef(id)).filter((d): d is NonNullable<typeof d> => !!d);

  return (
    <div
      ref={ref}
      style={pos && !t.isMobile ? { left: pos.x, top: pos.y } : undefined}
      className={cn(
        "absolute z-30 flex items-center gap-0.5 rounded-lg border border-tv-border bg-tv-panel/95 p-1 shadow-xl shadow-black/50",
        !pos && "right-24 top-2",
        "max-md:left-1 max-md:right-1 max-md:top-auto max-md:bottom-2 max-md:overflow-x-auto",
      )}
    >
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={resetPos}
        title="Drag to move · double-click to reset"
        className="flex h-8 w-4 shrink-0 cursor-grab touch-none items-center justify-center text-tv-muted hover:text-white active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" />
      </div>

      {favs.length === 0 && <span className="px-2 text-[11px] text-tv-muted">Star tools to pin them here</span>}
      {favs.map((def) => {
        const Icon = def.icon;
        return (
          <button
            key={def.id}
            onClick={() => t.setTool(t.tool === def.id ? "cursor" : def.id)}
            title={def.hotkey ? `${def.label} (${def.hotkey})` : def.label}
            aria-label={def.label}
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-tv-text hover:bg-tv-hover",
              t.tool === def.id && "bg-white text-black hover:bg-white",
            )}
          >
            <Icon className="h-[17px] w-[17px]" />
          </button>
        );
      })}

      <span className="mx-0.5 h-5 w-px shrink-0 bg-tv-border" />
      <button
        onClick={() => window.dispatchEvent(new Event("sx:undo"))}
        disabled={!history.undo}
        title="Undo (Ctrl+Z)"
        aria-label="Undo"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-tv-text hover:bg-tv-hover disabled:opacity-30 disabled:hover:bg-transparent"
      >
        <Undo2 className="h-4 w-4" />
      </button>
      <button
        onClick={() => window.dispatchEvent(new Event("sx:redo"))}
        disabled={!history.redo}
        title="Redo (Ctrl+Shift+Z)"
        aria-label="Redo"
        className="flex h-8 w-8 items-center justify-center rounded-md text-tv-text hover:bg-tv-hover disabled:opacity-30 disabled:hover:bg-transparent"
      >
        <Redo2 className="h-4 w-4" />
      </button>

      <span className="mx-0.5 h-5 w-px shrink-0 bg-tv-border" />
      <Dropdown
        align="right"
        dropUp
        className="w-72"
        trigger={(open) => (
          <button
            title="Choose favourite tools"
            aria-label="Choose favourite tools"
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-md text-tv-orange hover:bg-tv-hover",
              open && "bg-tv-hover",
            )}
          >
            <Star className="h-4 w-4" fill="currentColor" />
          </button>
        )}
      >
        {(close) => (
          <div className="max-h-[60vh] overflow-y-auto">
            <div className="px-3 pb-1 pt-2 text-[11px] uppercase tracking-wide text-tv-muted">
              Drawing tools · tap ★ to favourite
            </div>
            {TOOL_GROUPS.map((g) => (
              <div key={g}>
                <div className="px-3 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-tv-muted/70">{g}</div>
                {TOOL_DEFS.filter((d) => d.group === g).map((def) => {
                  const Icon = def.icon;
                  const fav = t.favTools.includes(def.id);
                  return (
                    <div key={def.id} className="flex items-center hover:bg-tv-hover">
                      <button
                        onClick={() => {
                          t.setTool(def.id);
                          close();
                        }}
                        className="flex flex-1 items-center gap-2.5 px-3 py-2 text-left text-[13px] text-tv-text"
                      >
                        <Icon className="h-4 w-4" />
                        {def.label}
                        {def.hotkey && <span className="ml-auto text-[11px] text-tv-muted">{def.hotkey}</span>}
                      </button>
                      <button
                        onClick={() => t.toggleFavTool(def.id)}
                        aria-label={fav ? `Unfavourite ${def.label}` : `Favourite ${def.label}`}
                        className={cn("px-3 py-2", fav ? "text-tv-orange" : "text-tv-muted hover:text-white")}
                      >
                        <Star className="h-4 w-4" fill={fav ? "currentColor" : "none"} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </Dropdown>
    </div>
  );
}
