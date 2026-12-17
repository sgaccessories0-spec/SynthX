"use client";

import { Eye, EyeOff, Magnet, Star, Trash2 } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { useTerminal } from "./state";
import { TOOL_DEFS } from "./tools";
import { cn } from "./ui";

function ToolButton({
  active,
  label,
  hint,
  onClick,
  fav,
  onFav,
  children,
}: {
  active?: boolean;
  label: string;
  hint?: string;
  onClick: () => void;
  fav?: boolean;
  onFav?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="group relative">
      <button
        onClick={onClick}
        aria-label={label}
        className={cn(
          "flex h-8 w-8 items-center justify-center rounded-md text-tv-text transition-colors hover:bg-tv-hover",
          active && "bg-accent/20 text-accent hover:bg-accent/25",
        )}
      >
        {children}
      </button>
      {onFav && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onFav();
          }}
          aria-label={fav ? `Remove ${label} from favourites` : `Add ${label} to favourites`}
          className={cn(
            "absolute -right-1 -top-1 z-10 h-4 w-4 items-center justify-center rounded-full bg-tv-panel ring-1 ring-tv-border",
            fav ? "flex text-tv-orange" : "hidden text-tv-muted hover:text-white group-hover:flex",
          )}
        >
          <Star className="h-2.5 w-2.5" fill={fav ? "currentColor" : "none"} />
        </button>
      )}
      <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 hidden -translate-y-1/2 whitespace-nowrap rounded-md border border-tv-border bg-tv-panel px-2 py-1 text-[12px] text-white shadow-lg group-hover:block">
        {label}
        {hint && <span className="ml-2 text-tv-muted">{hint}</span>}
      </span>
    </div>
  );
}

export default function LeftToolbar() {
  const t = useTerminal();
  let lastGroup = "";
  return (
    <aside className="hidden w-[52px] shrink-0 flex-col items-center gap-0.5 border-r border-tv-border bg-tv-bg py-2 md:flex [@media(max-height:720px)]:overflow-y-auto">
      {TOOL_DEFS.map((def) => {
        const sep = lastGroup !== "" && lastGroup !== def.group;
        lastGroup = def.group;
        const Icon = def.icon;
        const isCursor = def.id === "cursor";
        return (
          <Fragment key={def.id}>
            {sep && <span className="my-1 h-px w-6 bg-tv-border" />}
            <ToolButton
              label={def.label}
              hint={def.hotkey}
              active={t.tool === def.id}
              onClick={() => t.setTool(t.tool === def.id ? "cursor" : def.id)}
              fav={t.favTools.includes(def.id)}
              onFav={isCursor ? undefined : () => t.toggleFavTool(def.id)}
            >
              <Icon className="h-[17px] w-[17px]" />
            </ToolButton>
          </Fragment>
        );
      })}
      <span className="my-1 h-px w-6 bg-tv-border" />
      <ToolButton label="Magnet (snap to OHLC)" active={t.magnet} onClick={() => t.setMagnet(!t.magnet)}>
        <Magnet className="h-[17px] w-[17px]" />
      </ToolButton>
      <ToolButton
        label={t.drawingsVisible ? "Hide drawings" : "Show drawings"}
        onClick={() => t.setDrawingsVisible(!t.drawingsVisible)}
      >
        {t.drawingsVisible ? (
          <Eye className="h-[17px] w-[17px]" />
        ) : (
          <EyeOff className="h-[17px] w-[17px] text-tv-orange" />
        )}
      </ToolButton>
      <ToolButton label="Remove all drawings" onClick={() => t.clearDrawings()}>
        <Trash2 className="h-[17px] w-[17px]" />
      </ToolButton>
    </aside>
  );
}
