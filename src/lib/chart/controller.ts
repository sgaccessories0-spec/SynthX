"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  createTextWatermark,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ITextWatermarkPluginApi,
  type LogicalRange,
  type SeriesType,
} from "lightweight-charts";
import { DEFAULT_APPEARANCE, hexToRgba, type Appearance } from "../appearance";
import { atr, bollinger, donchian, ema, macd, rsi, sma, stochastic, type Series } from "../indicators";
import type { Bar, ChartType, IndicatorConfig } from "../types";

export const COLORS = {
  bg: "#000000",
  grid: "rgba(255, 255, 255, 0.06)",
  text: "#b2b5be",
  up: "#089981",
  down: "#f23645",
  border: "#222222",
  crosshair: "#9a9a9a",
  accent: "#ffffff",
};

export interface LegendIndicator {
  id: string;
  label: string;
  color: string;
  values: string[];
}

export interface LegendInfo {
  bar: Bar | null;
  prevClose: number | null;
  indicators: LegendIndicator[];
}

export interface Level {
  id: string;
  price: number;
  title: string;
  color: string;
  dashed?: boolean;
}

interface IndicatorEntry {
  cfg: IndicatorConfig;
  series: ISeriesApi<SeriesType>[];
  values: Series[];
}

export function indexOfTime(bars: Bar[], t: number) {
  let lo = 0;
  let hi = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time === t) return mid;
    if (bars[mid].time < t) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

export function heikinAshi(bars: Bar[]): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const close = (b.open + b.high + b.low + b.close) / 4;
    const open = i === 0 ? (b.open + b.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    out.push({
      time: b.time,
      open,
      close,
      high: Math.max(b.high, open, close),
      low: Math.min(b.low, open, close),
    });
  }
  return out;
}

export function mergeBars(a: Bar[], b: Bar[]): Bar[] {
  const map = new Map<number, Bar>();
  for (const x of a) map.set(x.time, x);
  for (const x of b) map.set(x.time, x);
  return [...map.values()].sort((p, q) => p.time - q.time);
}

export class ChartController {
  readonly chart: IChartApi;
  main: ISeriesApi<SeriesType> | null = null;
  bars: Bar[] = [];
  tickMode = false;
  chartType: ChartType = "candles";
  private appearance: Appearance = DEFAULT_APPEARANCE;
  decimals = 2;

  onLegend?: (info: LegendInfo) => void;
  onRange?: (range: LogicalRange | null) => void;
  onMainChange?: () => void;

  private mainKey = "";
  private watermark: ITextWatermarkPluginApi<any>;
  private entries: IndicatorEntry[] = [];
  private cfgs: IndicatorConfig[] = [];
  private levels: Level[] = [];
  private lines: IPriceLine[] = [];
  private hoverTime: number | null = null;

  constructor(el: HTMLElement) {
    this.chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: DEFAULT_APPEARANCE.bg },
        textColor: COLORS.text,
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif",
        fontSize: 12,
        panes: { separatorColor: COLORS.border, separatorHoverColor: "rgba(255,255,255,0.25)", enableResize: true },
      },
      grid: {
        vertLines: { color: COLORS.grid },
        horzLines: { color: COLORS.grid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: COLORS.crosshair,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#2e2e2e",
        },
        horzLine: {
          color: COLORS.crosshair,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#2e2e2e",
        },
      },
      rightPriceScale: {
        borderColor: COLORS.border,
        scaleMargins: { top: 0.12, bottom: 0.1 },
      },
      timeScale: {
        borderColor: COLORS.border,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 10,
        barSpacing: 8,
        minBarSpacing: 0.4,
      },
      kineticScroll: { mouse: false, touch: true },
    });

    this.watermark = createTextWatermark(this.chart.panes()[0], {
      horzAlign: "center",
      vertAlign: "center",
      lines: [
        { text: "", color: "rgba(120, 123, 134, 0.16)", fontSize: 54, fontStyle: "bold" },
        { text: "", color: "rgba(120, 123, 134, 0.16)", fontSize: 20 },
      ],
    });

    this.chart.subscribeCrosshairMove((p) => {
      this.hoverTime = p.time !== undefined ? (p.time as number) : null;
      this.emitLegend();
    });
    this.chart.timeScale().subscribeVisibleLogicalRangeChange((r) => this.onRange?.(r));
  }

  // ---------------------------------------------------------------- setup
  setWatermark(title: string, subtitle: string) {
    this.watermark.applyOptions({
      lines: [
        { text: title, color: "rgba(120, 123, 134, 0.16)", fontSize: 54, fontStyle: "bold" },
        { text: subtitle, color: "rgba(120, 123, 134, 0.16)", fontSize: 20 },
      ],
    });
  }

  setDecimals(decimals: number) {
    this.decimals = decimals;
    const priceFormat = this.priceFormat();
    this.main?.applyOptions({ priceFormat });
    this.entries.forEach((e) => {
      if (e.cfg.type !== "rsi" && e.cfg.type !== "macd") {
        e.series.forEach((s) => s.applyOptions({ priceFormat }));
      }
    });
  }

  setTickMode(tick: boolean) {
    this.tickMode = tick;
    this.chart.applyOptions({ timeScale: { secondsVisible: tick } });
  }

  /** Applies the user's candle / chart colours (live, no reload). */
  setAppearance(a: Appearance) {
    this.appearance = a;
    this.chart.applyOptions({
      layout: { background: { type: ColorType.Solid, color: a.bg } },
    });
    if (this.main) {
      this.main.applyOptions(this.seriesOptions(this.effectiveType()) as never);
    }
  }

  setChartType(t: ChartType) {
    this.chartType = t;
    if (this.bars.length) this.refreshMain();
  }

  private priceFormat() {
    return {
      type: "price" as const,
      precision: this.decimals,
      minMove: Number((10 ** -this.decimals).toFixed(this.decimals)),
    };
  }

  private effectiveType(): ChartType {
    if (this.tickMode && this.chartType !== "line" && this.chartType !== "area") return "line";
    return this.chartType;
  }

  // ---------------------------------------------------------------- main series
  private seriesOptions(type: ChartType): Record<string, unknown> {
    const a = this.appearance;
    const priceFormat = this.priceFormat();
    switch (type) {
      case "hollow":
        return {
          upColor: "rgba(0,0,0,0)",
          downColor: a.down,
          borderVisible: true,
          borderUpColor: a.hollow,
          borderDownColor: a.down,
          wickUpColor: a.upWick,
          wickDownColor: a.downWick,
          wickVisible: a.wickVisible,
          priceFormat,
        };
      case "candles":
      case "heikin":
        return {
          upColor: a.up,
          downColor: a.down,
          borderVisible: a.borders,
          borderColor: a.up,
          borderUpColor: a.up,
          borderDownColor: a.down,
          wickUpColor: a.upWick,
          wickDownColor: a.downWick,
          wickVisible: a.wickVisible,
          priceFormat,
        };
      case "bars":
        return { upColor: a.up, downColor: a.down, priceFormat };
      case "line":
        return { color: a.line, lineWidth: 2, priceFormat };
      case "area":
        return {
          lineColor: a.line,
          topColor: hexToRgba(a.line, 0.3),
          bottomColor: hexToRgba(a.line, 0.02),
          lineWidth: 2,
          priceFormat,
        };
    }
  }

  private createMain(type: ChartType) {
    const opts = this.seriesOptions(type) as never;
    switch (type) {
      case "candles":
      case "hollow":
      case "heikin":
        return this.chart.addSeries(CandlestickSeries, opts, 0);
      case "bars":
        return this.chart.addSeries(BarSeries, opts, 0);
      case "line":
        return this.chart.addSeries(LineSeries, opts, 0);
      case "area":
        return this.chart.addSeries(AreaSeries, opts, 0);
    }
  }

  private mapData(type: ChartType, bars: Bar[]) {
    switch (type) {
      case "heikin":
        return heikinAshi(bars);
      case "line":
      case "area":
        return bars.map((b) => ({ time: b.time, value: b.close }));
      default:
        return bars;
    }
  }

  private mapLast(type: ChartType) {
    const last = this.bars[this.bars.length - 1];
    if (type === "heikin") return heikinAshi(this.bars).pop()!;
    if (type === "line" || type === "area") return { time: last.time, value: last.close };
    return last;
  }

  private refreshMain() {
    const type = this.effectiveType();
    const key = `${type}`;
    if (!this.main || key !== this.mainKey) {
      if (this.main) {
        this.lines = [];
        this.chart.removeSeries(this.main);
      }
      this.main = this.createMain(type);
      this.mainKey = key;
      this.applyLevels();
      this.onMainChange?.();
    }
    this.main.setData(this.mapData(type, this.bars) as never);
  }

  // ---------------------------------------------------------------- data
  setBars(bars: Bar[]) {
    this.bars = bars;
    this.refreshMain();
    this.recomputeIndicators("set");
    this.emitLegend();
  }

  prependBars(older: Bar[]) {
    const ts = this.chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    const before = this.bars.length;
    this.bars = mergeBars(older, this.bars);
    const added = this.bars.length - before;
    this.refreshMain();
    this.recomputeIndicators("set");
    if (range && added > 0) {
      ts.setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
    }
    this.emitLegend();
    return added;
  }

  /** Live update: replaces the forming bar or appends a new one. */
  updateBar(bar: Bar) {
    const last = this.bars[this.bars.length - 1];
    if (last && bar.time < last.time) return;
    if (last && bar.time === last.time) this.bars[this.bars.length - 1] = bar;
    else this.bars.push(bar);
    if (!this.main) {
      this.refreshMain();
    } else {
      this.main.update(this.mapLast(this.effectiveType()) as never);
    }
    this.recomputeIndicators("update");
    this.emitLegend();
  }

  scrollToRealtime() {
    this.chart.timeScale().scrollToRealTime();
  }

  fit() {
    this.chart.timeScale().fitContent();
  }

  // ---------------------------------------------------------------- levels
  setLevels(levels: Level[]) {
    this.levels = levels;
    this.applyLevels();
  }

  private applyLevels() {
    if (!this.main) return;
    for (const l of this.lines) {
      try {
        this.main.removePriceLine(l);
      } catch {
        /* series was replaced */
      }
    }
    this.lines = this.levels.map((l) =>
      this.main!.createPriceLine({
        price: l.price,
        color: l.color,
        lineWidth: 1,
        lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
        axisLabelVisible: true,
        title: l.title,
      }),
    );
  }

  // ---------------------------------------------------------------- indicators
  setIndicators(cfgs: IndicatorConfig[]) {
    this.cfgs = cfgs;
    this.rebuildIndicators();
  }

  private rebuildIndicators() {
    for (const e of this.entries) {
      for (const s of e.series) {
        try {
          this.chart.removeSeries(s);
        } catch {
          /* already gone */
        }
      }
    }
    this.entries = [];
    while (this.chart.panes().length > 1) {
      this.chart.removePane(this.chart.panes().length - 1);
    }

    const priceFormat = this.priceFormat();
    const line = (color: string, pane: number, extra: Record<string, unknown> = {}) =>
      this.chart.addSeries(
        LineSeries,
        {
          color,
          lineWidth: 1,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
          ...extra,
        } as never,
        pane,
      ) as ISeriesApi<SeriesType>;

    for (const cfg of this.cfgs) {
      const series: ISeriesApi<SeriesType>[] = [];
      switch (cfg.type) {
        case "sma":
        case "ema":
          series.push(line(cfg.color, 0, { priceFormat }));
          break;
        case "bb":
          series.push(
            line(cfg.color, 0, { priceFormat }),
            line("#ff9800", 0, { priceFormat }),
            line(cfg.color, 0, { priceFormat }),
          );
          break;
        case "rsi": {
          const pane = this.chart.panes().length;
          const s = line(cfg.color, pane, {
            lineWidth: 2,
            autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
            priceFormat: { type: "price", precision: 2, minMove: 0.01 },
          });
          for (const [price, color] of [[70, "#f23645"], [30, "#089981"], [50, "#858585"]] as const) {
            s.createPriceLine({
              price,
              color,
              lineWidth: 1,
              lineStyle: LineStyle.Dashed,
              axisLabelVisible: false,
              title: "",
            });
          }
          series.push(s);
          break;
        }
        case "donchian":
          series.push(
            line(cfg.color, 0, { priceFormat }),
            line("#ff9800", 0, { priceFormat, lineStyle: LineStyle.Dashed }),
            line(cfg.color, 0, { priceFormat }),
          );
          break;
        case "stoch": {
          const pane = this.chart.panes().length;
          const fmt = { type: "price", precision: 2, minMove: 0.01 };
          const k = line(cfg.color, pane, {
            lineWidth: 2,
            autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
            priceFormat: fmt,
          });
          const d = line("#ff6d00", pane, { lineWidth: 2, priceFormat: fmt });
          for (const [price, color] of [[80, "#f23645"], [20, "#089981"]] as const) {
            k.createPriceLine({
              price,
              color,
              lineWidth: 1,
              lineStyle: LineStyle.Dashed,
              axisLabelVisible: false,
              title: "",
            });
          }
          series.push(k, d);
          break;
        }
        case "atr": {
          const pane = this.chart.panes().length;
          series.push(line(cfg.color, pane, { lineWidth: 2, priceFormat }));
          break;
        }
        case "macd": {
          const pane = this.chart.panes().length;
          const hist = this.chart.addSeries(
            HistogramSeries,
            {
              lastValueVisible: false,
              priceLineVisible: false,
              priceFormat: { type: "price", precision: 4, minMove: 0.0001 },
            },
            pane,
          ) as ISeriesApi<SeriesType>;
          series.push(
            hist,
            line("#ffffff", pane, { lineWidth: 2, priceFormat: { type: "price", precision: 4, minMove: 0.0001 } }),
            line("#ff6d00", pane, { lineWidth: 2, priceFormat: { type: "price", precision: 4, minMove: 0.0001 } }),
          );
          break;
        }
      }
      this.entries.push({ cfg, series, values: [] });
    }

    const panes = this.chart.panes();
    panes.forEach((p, i) => p.setStretchFactor(i === 0 ? Math.max(2, 5 - panes.length) : 1));
    this.recomputeIndicators("set");
    this.emitLegend();
  }

  private compute(e: IndicatorEntry): Series[] {
    const closes = this.bars.map((b) => b.close);
    const highs = this.bars.map((b) => b.high);
    const lows = this.bars.map((b) => b.low);
    const p = e.cfg.period;
    switch (e.cfg.type) {
      case "sma":
        return [sma(closes, p)];
      case "ema":
        return [ema(closes, p)];
      case "bb": {
        const b = bollinger(closes, p, 2);
        return [b.upper, b.mid, b.lower];
      }
      case "rsi":
        return [rsi(closes, p)];
      case "donchian": {
        const d = donchian(highs, lows, p);
        return [d.upper, d.mid, d.lower];
      }
      case "stoch": {
        const s = stochastic(highs, lows, closes, p, 3);
        return [s.k, s.d];
      }
      case "atr":
        return [atr(highs, lows, closes, p)];
      case "macd": {
        const m = macd(closes, p, Math.round(p * 2.17), Math.max(2, Math.round(p * 0.75)));
        return [m.hist, m.line, m.signal];
      }
    }
  }

  private recomputeIndicators(mode: "set" | "update") {
    for (const e of this.entries) {
      e.values = this.compute(e);
      e.series.forEach((s, k) => {
        const vals = e.values[k];
        const isHist = e.cfg.type === "macd" && k === 0;
        const point = (i: number) => {
          const v = vals[i];
          if (v === null) return null;
          return isHist
            ? { time: this.bars[i].time, value: v, color: v >= 0 ? "rgba(8,153,129,0.6)" : "rgba(242,54,69,0.6)" }
            : { time: this.bars[i].time, value: v };
        };
        if (mode === "set") {
          const data: unknown[] = [];
          for (let i = 0; i < vals.length; i++) {
            const pt = point(i);
            if (pt) data.push(pt);
          }
          s.setData(data as never);
        } else {
          const pt = point(vals.length - 1);
          if (pt) s.update(pt as never);
        }
      });
    }
  }

  // ---------------------------------------------------------------- legend
  private emitLegend() {
    if (!this.onLegend) return;
    let idx = this.bars.length - 1;
    if (this.hoverTime !== null) {
      const i = indexOfTime(this.bars, this.hoverTime);
      if (i >= 0) idx = i;
    }
    const bar = idx >= 0 ? this.bars[idx] : null;
    const prevClose = idx > 0 ? this.bars[idx - 1].close : null;
    const fmt = (v: number | null | undefined, d = this.decimals) =>
      v === null || v === undefined ? "–" : v.toFixed(d);
    const indicators: LegendIndicator[] = this.entries.map((e) => {
      const vals = e.values.map((arr) => (idx >= 0 ? arr[idx] : null));
      const t = e.cfg;
      switch (t.type) {
        case "sma":
          return { id: t.id, color: t.color, label: `SMA ${t.period}`, values: [fmt(vals[0])] };
        case "ema":
          return { id: t.id, color: t.color, label: `EMA ${t.period}`, values: [fmt(vals[0])] };
        case "bb":
          return {
            id: t.id,
            color: t.color,
            label: `BB ${t.period} 2`,
            values: [fmt(vals[1]), fmt(vals[0]), fmt(vals[2])],
          };
        case "rsi":
          return { id: t.id, color: t.color, label: `RSI ${t.period}`, values: [fmt(vals[0], 2)] };
        case "donchian":
          return { id: t.id, color: t.color, label: `DC ${t.period}`, values: [fmt(vals[0]), fmt(vals[2])] };
        case "stoch":
          return { id: t.id, color: t.color, label: `Stoch ${t.period} 3`, values: [fmt(vals[0], 2), fmt(vals[1], 2)] };
        case "atr":
          return { id: t.id, color: t.color, label: `ATR ${t.period}`, values: [fmt(vals[0])] };
        case "macd":
          return {
            id: t.id,
            color: t.color,
            label: `MACD ${t.period} ${Math.round(t.period * 2.17)} ${Math.max(2, Math.round(t.period * 0.75))}`,
            values: [fmt(vals[1], 4), fmt(vals[2], 4), fmt(vals[0], 4)],
          };
      }
    });
    this.onLegend({ bar, prevClose, indicators });
  }

  setScaleMode(mode: "normal" | "log" | "percent") {
    this.chart.priceScale("right").applyOptions({
      mode:
        mode === "log"
          ? PriceScaleMode.Logarithmic
          : mode === "percent"
            ? PriceScaleMode.Percentage
            : PriceScaleMode.Normal,
    });
  }

  setGrid(visible: boolean) {
    this.chart.applyOptions({ grid: { vertLines: { visible }, horzLines: { visible } } });
  }

  resetView() {
    this.chart.priceScale("right").applyOptions({ autoScale: true });
    this.chart.timeScale().resetTimeScale();
    this.chart.timeScale().scrollToRealTime();
  }

  priceAt(y: number): number | null {
    const p = this.main?.coordinateToPrice(y);
    return p === null || p === undefined ? null : (p as number);
  }

  screenshot() {
    return this.chart.takeScreenshot(true, false);
  }

  destroy() {
    this.chart.remove();
  }
}
