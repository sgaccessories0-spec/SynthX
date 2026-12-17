"use client";

import type { IChartApi, ISeriesApi, Logical, SeriesType } from "lightweight-charts";
import { fmtDuration } from "../format";
import type { Bar } from "../types";

export type DrawingType =
  | "trend"
  | "ray"
  | "hline"
  | "vline"
  | "rect"
  | "fib"
  | "measure"
  | "arrow"
  | "ellipse"
  | "text"
  | "long"
  | "short";
export type Tool = "cursor" | "replay" | DrawingType;

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface Drawing {
  id: string;
  type: DrawingType;
  points: DrawingPoint[];
  color: string;
  width: number;
  text?: string;
  /** second colour (stop-loss zone of long / short positions) */
  color2?: string;
}

export const TOOL_POINTS: Record<DrawingType, number> = {
  trend: 2,
  ray: 2,
  hline: 1,
  vline: 1,
  rect: 2,
  fib: 2,
  measure: 2,
  arrow: 2,
  ellipse: 2,
  text: 1,
  long: 1,
  short: 1,
};

export const DEFAULT_COLORS: Record<DrawingType, string> = {
  trend: "#ffffff",
  ray: "#ffffff",
  hline: "#ff9800",
  vline: "#858585",
  rect: "#ffffff",
  fib: "#858585",
  measure: "#ffffff",
  arrow: "#ffffff",
  ellipse: "#f0b90b",
  text: "#ffffff",
  long: "#089981",
  short: "#089981",
};

export const FIB_LEVELS: [number, string][] = [
  [0, "#858585"],
  [0.236, "#f23645"],
  [0.382, "#ff9800"],
  [0.5, "#4caf50"],
  [0.618, "#089981"],
  [0.786, "#00bcd4"],
  [1, "#858585"],
];

export interface DrawingHost {
  chart: IChartApi;
  container: HTMLElement;
  getSeries: () => ISeriesApi<SeriesType> | null;
  getBars: () => Bar[];
  getDecimals: () => number;
  getQty?: () => number;
}

interface Pt {
  x: number;
  y: number;
}

const uid = () => Math.random().toString(36).slice(2, 10);

function alpha(hex: string, a: number) {
  const m = hex.replace("#", "");
  const n = parseInt(m.length === 3 ? m.replace(/./g, (c) => c + c) : m, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Black or white text, whichever reads better on the given hex colour. */
function contrast(hex: string) {
  const m = hex.replace("#", "");
  const n = parseInt(m.length === 3 ? m.replace(/./g, (c) => c + c) : m, 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? "#000000" : "#ffffff";
}

function distToSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export class DrawingManager {
  drawings: Drawing[] = [];
  selectedId: string | null = null;
  tool: Tool = "cursor";
  magnet = false;
  visible = true;

  onChange?: (d: Drawing[]) => void;
  onHistoryChange?: (s: { undo: boolean; redo: boolean }) => void;
  onSelect?: (d: Drawing | null) => void;
  onToolDone?: () => void;
  onReplayPick?: (time: number) => void;

  private host: DrawingHost;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private draft: Drawing | null = null;
  private downPos: Pt | null = null;
  private cursor: Pt | null = null;
  private drag:
    | { id: string; mode: "point"; idx: number }
    | { id: string; mode: "move"; startLogical: number; startPrice: number; orig: DrawingPoint[] }
    | null = null;
  private dragged = false;
  private raf = 0;
  private sig = "";
  private history: string[] = [];
  private future: string[] = [];
  private lastJson = "[]";
  private scope = "";
  private scoped = new Map<string, { history: string[]; future: string[] }>();
  private dirty = true;
  private disposed = false;

  constructor(host: DrawingHost) {
    this.host = host;
    const c = document.createElement("canvas");
    c.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;z-index:3;";
    host.container.appendChild(c);
    this.canvas = c;
    this.ctx = c.getContext("2d")!;

    host.container.addEventListener("pointerdown", this.onDown, true);
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onUp);
    window.addEventListener("keydown", this.onKey);
    this.loop();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.host.container.removeEventListener("pointerdown", this.onDown, true);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onUp);
    window.removeEventListener("keydown", this.onKey);
    this.canvas.remove();
  }

  // ------------------------------------------------------------ public API
  // ------------------------------------------------------------ history + autosave
  /** Records the change, autosaves it and tells the UI whether undo/redo are possible. */
  private notify() {
    const json = JSON.stringify(this.drawings);
    if (json === this.lastJson) return;
    this.history.push(this.lastJson);
    if (this.history.length > 100) this.history.shift();
    this.future = [];
    this.lastJson = json;
    this.dirty = true;
    this.onChange?.(this.drawings);
    this.emitHistory();
  }

  private emitHistory() {
    this.onHistoryChange?.({ undo: this.history.length > 0, redo: this.future.length > 0 });
  }

  private applySnapshot(json: string) {
    let list: Drawing[];
    try {
      list = JSON.parse(json) as Drawing[];
    } catch {
      return;
    }
    this.drawings = list;
    this.lastJson = json;
    this.dirty = true;
    this.draft = null;
    const sel = this.selectedId ? list.find((d) => d.id === this.selectedId) : null;
    this.selectedId = sel?.id ?? null;
    this.onChange?.(list); // persist, without pushing a new history entry
    this.emitHistory();
    this.onSelect?.(sel ? { ...sel } : null);
  }

  undo() {
    if (!this.history.length) return;
    this.future.push(JSON.stringify(this.drawings));
    this.applySnapshot(this.history.pop()!);
  }

  redo() {
    if (!this.future.length) return;
    this.history.push(JSON.stringify(this.drawings));
    this.applySnapshot(this.future.pop()!);
  }

  canUndo() {
    return this.history.length > 0;
  }

  canRedo() {
    return this.future.length > 0;
  }

  /** Loads a chart's drawings and keeps a separate undo stack per chart. */
  setDrawings(list: Drawing[], scope?: string) {
    if (scope && scope !== this.scope) {
      if (this.scope) this.scoped.set(this.scope, { history: this.history, future: this.future });
      this.scope = scope;
      const saved = this.scoped.get(scope);
      this.history = saved?.history ?? [];
      this.future = saved?.future ?? [];
    } else if (!scope) {
      this.history = [];
      this.future = [];
    }
    this.drawings = list;
    this.draft = null;
    this.select(null);
    this.dirty = true;
    this.lastJson = JSON.stringify(list);
    this.emitHistory();
  }

  setTool(t: Tool) {
    this.tool = t;
    this.draft = null;
    this.downPos = null;
    if (t !== "cursor") this.select(null);
    this.host.container.style.cursor = t === "cursor" ? "" : "crosshair";
    // let the finger pan/zoom the chart unless a drawing tool is armed
    this.host.container.style.touchAction = t === "cursor" || t === "replay" ? "" : "none";
    this.dirty = true;
  }

  setVisible(v: boolean) {
    this.visible = v;
    this.dirty = true;
  }

  getSelected() {
    return this.drawings.find((d) => d.id === this.selectedId) ?? null;
  }

  updateSelected(patch: Partial<Pick<Drawing, "color" | "color2" | "width">>) {
    const d = this.getSelected();
    if (!d) return;
    Object.assign(d, patch);
    if (d.type === "long" || d.type === "short") {
      this.rememberPosColors(d.color, d.color2 ?? "#f23645");
    }
    this.dirty = true;
    this.onSelect?.({ ...d });
    this.notify();
  }

  deleteSelected() {
    if (!this.selectedId) return;
    this.drawings = this.drawings.filter((d) => d.id !== this.selectedId);
    this.select(null);
    this.notify();
  }

  clearAll() {
    this.drawings = [];
    this.select(null);
    this.notify();
  }

  // ------------------------------------------------------------ long / short positions
  /** Last colours the user picked for a position — reused on every chart. */
  private storedPosColors() {
    try {
      const raw = localStorage.getItem("sx:poscolors");
      if (raw) {
        const p = JSON.parse(raw) as { color?: string; color2?: string };
        if (p.color && p.color2) return { color: p.color, color2: p.color2 };
      }
    } catch {
      /* ignore */
    }
    return { color: "#089981", color2: "#f23645" };
  }

  private rememberPosColors(color: string, color2: string) {
    try {
      localStorage.setItem("sx:poscolors", JSON.stringify({ color, color2 }));
    } catch {
      /* ignore */
    }
  }

  private createPosition(type: "long" | "short", pt: DrawingPoint, y: number) {
    const series = this.host.getSeries();
    const colors = this.storedPosColors();
    const long = type === "long";
    const tEnd = this.logicalToTime(this.timeToLogical(pt.time) + 24);
    const at = (yy: number) => (series?.coordinateToPrice(yy) as number | null | undefined) ?? null;
    let stop = at(y + (long ? 1 : -1) * 46);
    let target = at(y - (long ? 1 : -1) * 92);
    if (stop === null || target === null || (long ? stop >= pt.price : stop <= pt.price)) {
      stop = pt.price * (long ? 0.995 : 1.005);
      target = pt.price * (long ? 1.01 : 0.99);
    }
    this.addDrawing({
      type,
      points: [pt, { time: tEnd, price: target }, { time: tEnd, price: stop }],
      color: colors.color,
      color2: colors.color2,
      width: 1,
    });
    this.onToolDone?.();
  }

  private dragPosition(d: Drawing, idx: number, pt: DrawingPoint) {
    const [e, tg, st] = d.points;
    const long = d.type === "long";
    const eps = Math.max(Math.abs(e.price) * 1e-6, 1e-9);
    if (idx === 0) {
      d.points[0] = { time: Math.min(pt.time, tg.time - this.step()), price: pt.price };
      d.points[1] = { ...tg, price: long ? Math.max(tg.price, pt.price + eps) : Math.min(tg.price, pt.price - eps) };
      d.points[2] = { ...st, price: long ? Math.min(st.price, pt.price - eps) : Math.max(st.price, pt.price + eps) };
    } else if (idx === 1) {
      d.points[1] = { time: tg.time, price: long ? Math.max(pt.price, e.price + eps) : Math.min(pt.price, e.price - eps) };
    } else if (idx === 2) {
      d.points[2] = { time: st.time, price: long ? Math.min(pt.price, e.price - eps) : Math.max(pt.price, e.price + eps) };
    } else {
      const time = Math.max(pt.time, e.time + this.step());
      d.points[1] = { ...tg, time };
      d.points[2] = { ...st, time };
    }
  }

  /** Re-aims the take-profit so reward : risk equals `rr` (stop stays put). */
  setRiskReward(rr: number) {
    const d = this.getSelected();
    if (!d || (d.type !== "long" && d.type !== "short") || !(rr > 0)) return;
    const [e, tg, st] = d.points;
    const risk = Math.abs(e.price - st.price);
    d.points[1] = { time: tg.time, price: d.type === "long" ? e.price + risk * rr : e.price - risk * rr };
    this.dirty = true;
    this.notify();
    this.onSelect?.({ ...d });
  }

  private renderPosition(d: Drawing, a: Pt, b: Pt, c: Pt, dec: number) {
    const ctx = this.ctx;
    const profit = d.color;
    const loss = d.color2 ?? "#f23645";
    const x0 = Math.min(a.x, b.x);
    const x1 = Math.max(a.x, b.x);
    const w = Math.max(x1 - x0, 2);
    const [e, tg, st] = d.points;
    const long = d.type === "long";

    ctx.setLineDash([]);
    ctx.fillStyle = alpha(profit, 0.2);
    ctx.fillRect(x0, Math.min(a.y, b.y), w, Math.abs(b.y - a.y));
    ctx.fillStyle = alpha(loss, 0.2);
    ctx.fillRect(x0, Math.min(a.y, c.y), w, Math.abs(c.y - a.y));

    const hline = (y: number, color: string, lw: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
      ctx.stroke();
    };
    hline(b.y, profit, 1.5);
    hline(c.y, loss, 1.5);
    hline(a.y, "#cfcfcf", 1);

    const qty = this.host.getQty?.() ?? 1;
    const reward = Math.abs(tg.price - e.price);
    const risk = Math.abs(e.price - st.price);
    const rr = risk > 0 ? reward / risk : 0;
    const pct = (v: number) => (e.price ? (v / e.price) * 100 : 0);
    const cx = (x0 + x1) / 2;

    const place = (edgeY: number, zoneH: number, outsideDir: 1 | -1) =>
      zoneH >= 44 ? (a.y + edgeY) / 2 : edgeY + outsideDir * 14;
    const targetY = place(b.y, Math.abs(b.y - a.y), long ? -1 : 1);
    const stopY = place(c.y, Math.abs(c.y - a.y), long ? 1 : -1);

    this.tag(
      `Target ${tg.price.toFixed(dec)}  (+${pct(reward).toFixed(2)}%)  ·  +$${(reward * qty).toFixed(2)}`,
      cx,
      targetY,
      alpha(profit, 0.95),
      contrast(profit),
      "center",
    );
    this.tag(
      `Stop ${st.price.toFixed(dec)}  (−${pct(risk).toFixed(2)}%)  ·  −$${(risk * qty).toFixed(2)}`,
      cx,
      stopY,
      alpha(loss, 0.95),
      contrast(loss),
      "center",
    );
    this.tag(`Entry ${e.price.toFixed(dec)}   ·   RR 1 : ${rr.toFixed(2)}`, cx, a.y, "#262626", "#ffffff", "center");
  }

  addDrawing(d: Omit<Drawing, "id">) {
    const full: Drawing = { ...d, id: uid() };
    this.drawings = [...this.drawings, full];
    this.notify();
    this.select(full.id);
  }

  private select(id: string | null) {
    this.selectedId = id;
    this.dirty = true;
    const d = this.getSelected();
    this.onSelect?.(d ? { ...d } : null);
  }

  // ------------------------------------------------------------ geometry
  private step() {
    const b = this.host.getBars();
    return b.length > 1 ? Math.max(1, b[b.length - 1].time - b[b.length - 2].time) : 60;
  }

  private timeToLogical(t: number) {
    const b = this.host.getBars();
    const n = b.length;
    if (!n) return 0;
    const step = this.step();
    if (t <= b[0].time) return (t - b[0].time) / step;
    if (t >= b[n - 1].time) return n - 1 + (t - b[n - 1].time) / step;
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (b[mid].time <= t) lo = mid;
      else hi = mid;
    }
    return lo + (t - b[lo].time) / (b[hi].time - b[lo].time);
  }

  private logicalToTime(l: number) {
    const b = this.host.getBars();
    const n = b.length;
    if (!n) return 0;
    const step = this.step();
    if (l <= 0) return Math.round(b[0].time + l * step);
    if (l >= n - 1) return Math.round(b[n - 1].time + (l - (n - 1)) * step);
    const lo = Math.floor(l);
    return Math.round(b[lo].time + (l - lo) * (b[lo + 1].time - b[lo].time));
  }

  private toX(time: number) {
    return this.host.chart.timeScale().logicalToCoordinate(this.timeToLogical(time) as Logical);
  }

  private toY(price: number) {
    return this.host.getSeries()?.priceToCoordinate(price) ?? null;
  }

  private fromXY(x: number, y: number): DrawingPoint | null {
    const series = this.host.getSeries();
    const logical = this.host.chart.timeScale().coordinateToLogical(x);
    if (!series || logical === null) return null;
    const snapped = Math.round(logical);
    let price = series.coordinateToPrice(y) as number | null;
    if (price === null) return null;
    if (this.magnet) {
      const bar = this.host.getBars()[snapped];
      if (bar) {
        let best = price;
        let bestD = 28;
        for (const v of [bar.open, bar.high, bar.low, bar.close]) {
          const vy = series.priceToCoordinate(v);
          if (vy !== null && Math.abs(vy - y) < bestD) {
            bestD = Math.abs(vy - y);
            best = v;
          }
        }
        price = best;
      }
    }
    return { time: this.logicalToTime(snapped), price: price as number };
  }

  private screenPts(d: Drawing): (Pt | null)[] {
    return d.points.map((p) => {
      const x = this.toX(p.time);
      const y = this.toY(p.price);
      return x === null || y === null ? null : { x, y };
    });
  }

  private local(e: PointerEvent): Pt {
    const r = this.host.container.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private paneSize() {
    const s = this.host.chart.paneSize(0);
    return { w: s.width, h: s.height };
  }

  // ------------------------------------------------------------ hit testing
  private hitTest(p: Pt): { d: Drawing; handle: number | null } | null {
    const { w, h } = this.paneSize();
    // handles of the selected drawing win
    const sel = this.getSelected();
    if (sel) {
      const pts = this.handlePts(sel, w);
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i];
        if (q && Math.hypot(q.x - p.x, q.y - p.y) <= 9) return { d: sel, handle: i };
      }
    }
    for (let i = this.drawings.length - 1; i >= 0; i--) {
      const d = this.drawings[i];
      const s = this.screenPts(d);
      const a = s[0];
      const b = s[1];
      let hit = false;
      switch (d.type) {
        case "trend":
        case "arrow":
          hit = !!a && !!b && distToSegment(p, a, b) <= 6;
          break;
        case "ray":
          if (a && b) {
            const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const t = (w + h + 4000) / len;
            hit = distToSegment(p, a, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }) <= 6;
          }
          break;
        case "long":
        case "short": {
          const c3 = s[2];
          if (a && b && c3) {
            const top = Math.min(a.y, b.y, c3.y) - 4;
            const bottom = Math.max(a.y, b.y, c3.y) + 4;
            hit =
              p.x >= Math.min(a.x, b.x) - 4 &&
              p.x <= Math.max(a.x, b.x) + 4 &&
              p.y >= top &&
              p.y <= bottom;
          }
          break;
        }
        case "text": {
          this.ctx.font = `600 ${12 + d.width * 2}px sans-serif`;
          const tw = this.ctx.measureText(d.text ?? "").width;
          hit = !!a && p.x >= a.x - 4 && p.x <= a.x + tw + 4 && Math.abs(p.y - a.y) <= 12;
          break;
        }
        case "hline":
          hit = !!a && Math.abs(p.y - a.y) <= 6;
          break;
        case "vline":
          hit = !!a && Math.abs(p.x - a.x) <= 6;
          break;
        case "rect":
        case "ellipse":
        case "fib":
        case "measure":
          if (a && b) {
            hit =
              p.x >= Math.min(a.x, b.x) - 5 &&
              p.x <= Math.max(a.x, b.x) + 5 &&
              p.y >= Math.min(a.y, b.y) - 5 &&
              p.y <= Math.max(a.y, b.y) + 5;
          }
          break;
      }
      if (hit) return { d, handle: null };
    }
    return null;
  }

  private handlePts(d: Drawing, w: number): (Pt | null)[] {
    const s = this.screenPts(d);
    if (d.type === "hline") return s[0] ? [{ x: Math.min(Math.max(s[0].x, 30), w - 30), y: s[0].y }] : [null];
    if (d.type === "vline") return s[0] ? [{ x: s[0].x, y: this.paneSize().h / 2 }] : [null];
    if (d.type === "long" || d.type === "short") {
      const [a, b, c] = s;
      if (!a || !b || !c) return [null, null, null, null];
      const mx = (a.x + b.x) / 2;
      return [
        { x: a.x, y: a.y }, // entry (left)
        { x: mx, y: b.y }, // target
        { x: mx, y: c.y }, // stop
        { x: b.x, y: a.y }, // right edge (width)
      ];
    }
    return s;
  }

  // ------------------------------------------------------------ input
  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.disposed) return;
    const p = this.local(e);
    const { w, h } = this.paneSize();
    if (p.x < 0 || p.y < 0 || p.x > w || p.y > h) return; // axes / other panes -> chart

    if (this.tool === "replay") {
      e.stopPropagation();
      e.preventDefault();
      const rp = this.fromXY(p.x, p.y);
      if (rp) this.onReplayPick?.(rp.time);
      return;
    }

    if (this.tool !== "cursor") {
      e.stopPropagation();
      e.preventDefault();
      const pt = this.fromXY(p.x, p.y);
      if (!pt) return;
      const type = this.tool as DrawingType;
      let text: string | undefined;
      if (type === "text") {
        text = window.prompt("Text note", "")?.trim() ?? "";
        if (!text) {
          this.onToolDone?.();
          return;
        }
      }
      if (type === "long" || type === "short") {
        this.createPosition(type, pt, p.y);
        return;
      }
      if (!this.draft) {
        this.draft = {
          id: uid(),
          type,
          points: [pt, pt],
          color: DEFAULT_COLORS[type],
          width: type === "hline" || type === "vline" ? 1 : 2,
          text,
        };
        this.downPos = p;
        if (TOOL_POINTS[type] === 1) this.finalize();
      } else {
        this.draft.points[1] = pt;
        this.finalize();
      }
      this.dirty = true;
      return;
    }

    const hit = this.hitTest(p);
    if (!hit) {
      if (this.selectedId) this.select(null);
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    if (this.selectedId !== hit.d.id) this.select(hit.d.id);
    this.dragged = false;
    if (hit.handle !== null) {
      this.drag = { id: hit.d.id, mode: "point", idx: hit.handle };
    } else {
      const logical = this.host.chart.timeScale().coordinateToLogical(p.x);
      const price = this.host.getSeries()?.coordinateToPrice(p.y);
      if (logical === null || price === null || price === undefined) return;
      this.drag = {
        id: hit.d.id,
        mode: "move",
        startLogical: logical,
        startPrice: price as number,
        orig: hit.d.points.map((q) => ({ ...q })),
      };
    }
  };

  private onMove = (e: PointerEvent) => {
    if (this.disposed) return;
    const p = this.local(e);
    this.cursor = p;
    if (this.tool === "replay") this.dirty = true;
    if (this.draft) {
      const pt = this.fromXY(p.x, p.y);
      if (pt) this.draft.points[1] = pt;
      this.dirty = true;
    }
    if (this.drag) {
      const d = this.drawings.find((x) => x.id === this.drag!.id);
      if (!d) return;
      this.dragged = true;
      if (this.drag.mode === "point") {
        const pt = this.fromXY(p.x, p.y);
        if (!pt) return;
        if (d.type === "hline") d.points[0] = { time: d.points[0].time, price: pt.price };
        else if (d.type === "vline") d.points[0] = { time: pt.time, price: d.points[0].price };
        else if (d.type === "long" || d.type === "short") this.dragPosition(d, this.drag.idx, pt);
        else d.points[this.drag.idx] = pt;
      } else {
        const logical = this.host.chart.timeScale().coordinateToLogical(p.x);
        const price = this.host.getSeries()?.coordinateToPrice(p.y);
        if (logical === null || price === null || price === undefined) return;
        const dl = Math.round(logical - this.drag.startLogical);
        const dp = (price as number) - this.drag.startPrice;
        d.points = this.drag.orig.map((q) => ({
          time: this.logicalToTime(this.timeToLogical(q.time) + dl),
          price: q.price + dp,
        }));
      }
      this.dirty = true;
    }
  };

  private onUp = (e: PointerEvent) => {
    if (this.disposed) return;
    if (this.drag) {
      const moved = this.dragged;
      this.drag = null;
      this.dragged = false;
      if (moved) {
        this.notify();
        const sel = this.getSelected();
        if (sel) this.onSelect?.({ ...sel });
      }
    }
    if (this.draft && this.downPos) {
      const p = this.local(e);
      if (Math.hypot(p.x - this.downPos.x, p.y - this.downPos.y) > 8) {
        const pt = this.fromXY(p.x, p.y);
        if (pt) this.draft.points[1] = pt;
        this.finalize();
      }
    }
  };

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key === "Escape") {
      if (this.draft || this.tool !== "cursor") {
        this.draft = null;
        this.downPos = null;
        this.onToolDone?.();
      } else if (this.selectedId) this.select(null);
      this.dirty = true;
    } else if ((e.key === "Delete" || e.key === "Backspace") && this.selectedId) {
      e.preventDefault();
      this.deleteSelected();
    }
  };

  private finalize() {
    if (!this.draft) return;
    const d = this.draft;
    this.draft = null;
    this.downPos = null;
    this.drawings = [...this.drawings, d];
    this.notify();
    this.onToolDone?.();
    this.select(d.id);
  }

  // ------------------------------------------------------------ rendering
  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const series = this.host.getSeries();
    const bars = this.host.getBars();
    const { w, h } = this.paneSize();
    if (!series || w <= 0 || h <= 0) return;
    const ref = bars.length ? bars[bars.length - 1].close : 1;
    const ts = this.host.chart.timeScale();
    const sig = [
      w,
      h,
      bars.length,
      bars.length ? bars[bars.length - 1].time : 0,
      ts.logicalToCoordinate(0 as Logical),
      ts.logicalToCoordinate(100 as Logical),
      series.priceToCoordinate(ref),
      series.priceToCoordinate(ref * 1.01 + 1),
    ].join("|");
    if (sig === this.sig && !this.dirty) return;
    this.sig = sig;
    this.dirty = false;
    this.draw(w, h);
  };

  private draw(w: number, h: number) {
    const dpr = window.devicePixelRatio || 1;
    const c = this.canvas;
    if (this.w !== w || this.h !== h || c.width !== Math.round(w * dpr)) {
      this.w = w;
      this.h = h;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!this.visible) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    for (const d of this.drawings) this.renderOne(d, d.id === this.selectedId, w, h);
    if (this.draft) this.renderOne(this.draft, false, w, h);
    if (this.tool === "replay" && this.cursor && this.cursor.x >= 0 && this.cursor.x <= w) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(this.cursor.x, 0);
      ctx.lineTo(this.cursor.x, h);
      ctx.stroke();
      ctx.setLineDash([]);
      this.tag("Click a bar to start the replay", this.cursor.x, 22, "#ffffff", "#000000", "center");
    }
    ctx.restore();
  }

  private tag(text: string, x: number, y: number, bg: string, fg = "#fff", align: "left" | "right" | "center" = "left") {
    const ctx = this.ctx;
    ctx.font = "11px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, sans-serif";
    const tw = ctx.measureText(text).width + 12;
    const th = 20;
    const rx = align === "left" ? x : align === "right" ? x - tw : x - tw / 2;
    ctx.fillStyle = bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(rx, y - th / 2, tw, th, 4);
    else ctx.rect(rx, y - th / 2, tw, th);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(text, rx + 6, y + 0.5);
  }

  private renderOne(d: Drawing, selected: boolean, w: number, h: number) {
    const ctx = this.ctx;
    const s = this.screenPts(d);
    const a = s[0];
    const b = s[1];
    const dec = this.host.getDecimals();
    ctx.lineWidth = d.width;
    ctx.strokeStyle = d.color;
    ctx.fillStyle = d.color;
    ctx.setLineDash([]);
    ctx.lineCap = "round";

    const line = (x1: number, y1: number, x2: number, y2: number) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    switch (d.type) {
      case "trend":
        if (a && b) line(a.x, a.y, b.x, b.y);
        break;
      case "ray":
        if (a && b) {
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const t = (w + h + 4000) / len;
          line(a.x, a.y, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        }
        break;
      case "hline":
        if (a) {
          line(0, a.y, w, a.y);
          this.tag(d.points[0].price.toFixed(dec), w - 4, a.y, d.color, "#fff", "right");
        }
        break;
      case "vline":
        if (a) line(a.x, 0, a.x, h);
        break;
      case "rect":
        if (a && b) {
          ctx.fillStyle = alpha(d.color, 0.14);
          ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
          ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        }
        break;
      case "fib":
        if (a && b) this.renderFib(d, a, b, dec);
        break;
      case "measure":
        if (a && b) this.renderMeasure(d, a, b, dec);
        break;
      case "long":
      case "short":
        if (a && b && s[2]) this.renderPosition(d, a, b, s[2] as Pt, dec);
        break;
      case "arrow":
        if (a && b) {
          line(a.x, a.y, b.x, b.y);
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          const hl = 10 + d.width * 2;
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(b.x - hl * Math.cos(ang - 0.4), b.y - hl * Math.sin(ang - 0.4));
          ctx.lineTo(b.x - hl * Math.cos(ang + 0.4), b.y - hl * Math.sin(ang + 0.4));
          ctx.closePath();
          ctx.fill();
        }
        break;
      case "ellipse":
        if (a && b) {
          ctx.beginPath();
          ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
          ctx.fillStyle = alpha(d.color, 0.12);
          ctx.fill();
          ctx.stroke();
        }
        break;
      case "text":
        if (a) {
          ctx.font = `600 ${12 + d.width * 2}px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, sans-serif`;
          ctx.fillStyle = d.color;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(d.text ?? "", a.x, a.y);
        }
        break;
    }

    if (selected) {
      for (const p of this.handlePts(d, w)) {
        if (!p) continue;
        ctx.setLineDash([]);
        ctx.fillStyle = "#000000";
        ctx.strokeStyle = d.color === "#d9d9d9" ? "#ffffff" : d.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  private renderFib(d: Drawing, a: Pt, b: Pt, dec: number) {
    const ctx = this.ctx;
    const [p1, p2] = d.points;
    const x1 = Math.min(a.x, b.x);
    const x2 = Math.max(a.x, b.x);
    const levels = FIB_LEVELS.map(([ratio, color]) => {
      const price = p2.price + (p1.price - p2.price) * ratio;
      return { ratio, color, price, y: this.toY(price) };
    });
    // bands
    for (let i = 0; i < levels.length - 1; i++) {
      const l = levels[i];
      const n = levels[i + 1];
      if (l.y === null || n.y === null) continue;
      ctx.fillStyle = alpha(n.color, 0.07);
      ctx.fillRect(x1, Math.min(l.y, n.y), x2 - x1, Math.abs(n.y - l.y));
    }
    ctx.lineWidth = 1;
    for (const l of levels) {
      if (l.y === null) continue;
      ctx.strokeStyle = l.color;
      ctx.beginPath();
      ctx.moveTo(x1, l.y);
      ctx.lineTo(x2, l.y);
      ctx.stroke();
      ctx.fillStyle = l.color;
      ctx.font = "11px -apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${l.ratio} (${l.price.toFixed(dec)})`, x1 + 4, l.y - 2);
    }
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.width;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private renderMeasure(d: Drawing, a: Pt, b: Pt, dec: number) {
    const ctx = this.ctx;
    const [p1, p2] = d.points;
    const up = p2.price >= p1.price;
    const color = up ? "#089981" : "#f23645";
    ctx.fillStyle = alpha(color, 0.16);
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    // vertical arrow
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    ctx.beginPath();
    ctx.moveTo(mx, a.y);
    ctx.lineTo(mx, b.y);
    ctx.moveTo(a.x, my);
    ctx.lineTo(b.x, my);
    ctx.stroke();
    const diff = p2.price - p1.price;
    const pct = (diff / p1.price) * 100;
    const bars = Math.round(this.timeToLogical(p2.time) - this.timeToLogical(p1.time));
    const label = `${diff >= 0 ? "+" : "−"}${Math.abs(diff).toFixed(dec)} (${diff >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(2)}%)  ·  ${bars} bars, ${fmtDuration(p2.time - p1.time)}`;
    const ly = up ? Math.min(a.y, b.y) - 16 : Math.max(a.y, b.y) + 16;
    this.tag(label, mx, ly, color, "#fff", "center");
  }
}

// ---------------------------------------------------------------- persistence
const key = (symbol: string) => `sx:drawings:${symbol}`;

export function loadDrawings(symbol: string): Drawing[] {
  try {
    const raw = localStorage.getItem(key(symbol));
    return raw ? (JSON.parse(raw) as Drawing[]) : [];
  } catch {
    return [];
  }
}

export function saveDrawings(symbol: string, list: Drawing[]) {
  try {
    if (list.length) localStorage.setItem(key(symbol), JSON.stringify(list));
    else localStorage.removeItem(key(symbol));
  } catch {
    /* storage may be unavailable */
  }
}
