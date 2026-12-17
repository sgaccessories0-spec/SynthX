/** Candle + chart colours chosen by the user. */
export interface Appearance {
  up: string; // rising candle body
  down: string; // falling candle body
  upWick: string;
  downWick: string;
  hollow: string; // border colour for hollow rising candles
  line: string; // line / area series colour
  bg: string; // chart background
  wickVisible: boolean;
  borders: boolean;
}

export type ColorKey = "up" | "down" | "upWick" | "downWick" | "hollow" | "line" | "bg";

export const DEFAULT_APPEARANCE: Appearance = {
  up: "#089981",
  down: "#f23645",
  upWick: "#089981",
  downWick: "#f23645",
  hollow: "#089981",
  line: "#ffffff",
  bg: "#000000",
  wickVisible: true,
  borders: false,
};

export const COLOR_LABELS: Record<ColorKey, string> = {
  up: "Rising candle",
  down: "Falling candle",
  upWick: "Rising wick",
  downWick: "Falling wick",
  hollow: "Hollow candle border",
  line: "Line / area",
  bg: "Chart background",
};

export function hexToRgba(hex: string, alpha: number) {
  const m = hex.replace("#", "");
  const full = m.length === 3 ? m.replace(/./g, (c) => c + c) : m;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export interface AppearancePreset {
  name: string;
  swatch: [string, string];
  values: Partial<Appearance>;
}

export const APPEARANCE_PRESETS: AppearancePreset[] = [
  {
    name: "Classic",
    swatch: ["#089981", "#f23645"],
    values: { up: "#089981", down: "#f23645", upWick: "#089981", downWick: "#f23645", hollow: "#089981", line: "#ffffff" },
  },
  {
    name: "Monochrome",
    swatch: ["#ffffff", "#7a7a7a"],
    values: { up: "#ffffff", down: "#7a7a7a", upWick: "#ffffff", downWick: "#7a7a7a", hollow: "#ffffff", line: "#ffffff" },
  },
  {
    name: "Ember",
    swatch: ["#ff6d00", "#f23645"],
    values: { up: "#ff6d00", down: "#f23645", upWick: "#ff6d00", downWick: "#f23645", hollow: "#ff6d00", line: "#ff6d00" },
  },
  {
    name: "Forest",
    swatch: ["#2ecc71", "#e74c3c"],
    values: { up: "#2ecc71", down: "#e74c3c", upWick: "#2ecc71", downWick: "#e74c3c", hollow: "#2ecc71", line: "#2ecc71" },
  },
  {
    name: "Violet",
    swatch: ["#b388ff", "#ff5c8a"],
    values: { up: "#b388ff", down: "#ff5c8a", upWick: "#b388ff", downWick: "#ff5c8a", hollow: "#b388ff", line: "#b388ff" },
  },
];

/** Merge a preset on top of the current colours. */
export function presetValues(name: string): Partial<Appearance> {
  return APPEARANCE_PRESETS.find((p) => p.name === name)?.values ?? {};
}
