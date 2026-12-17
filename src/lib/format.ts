export function fmtPrice(v: number | null | undefined, decimals = 2) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtMoney(v: number | null | undefined, sign = false) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const s = Math.abs(v).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (v < 0) return `−$${s}`;
  return `${sign && v > 0 ? "+" : ""}$${s}`;
}

export function fmtPct(v: number | null | undefined, sign = true) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const s = Math.abs(v).toFixed(2);
  if (v < 0) return `−${s}%`;
  return `${sign && v > 0 ? "+" : ""}${s}%`;
}

export function fmtSigned(v: number | null | undefined, decimals = 2) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const s = Math.abs(v).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (v < 0) return `−${s}`;
  return `${v > 0 ? "+" : ""}${s}`;
}

export function fmtDateTime(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function fmtUtcClock(d: Date) {
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

export function fmtDuration(seconds: number) {
  const s = Math.abs(Math.round(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const parts: string[] = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (!parts.length) parts.push(`${s}s`);
  return parts.join(" ");
}

export function decimalsFromPip(pip: number | undefined) {
  if (!pip || !Number.isFinite(pip)) return 2;
  if (pip >= 1) return Math.min(8, Math.round(pip)); // already a decimals count
  return Math.max(0, Math.min(8, Math.round(-Math.log10(pip))));
}
