// Server-side live quotes used to fill / close paper-trading orders.
// Opens a short-lived socket to the public market feed, waits for the first
// tick of every requested symbol, then disconnects. Results are cached briefly.

export interface Quote {
  symbol: string;
  bid: number;
  ask: number;
  quote: number;
  epoch: number;
}

const ENDPOINTS = [
  "wss://api.derivws.com/trading/v1/options/ws/public",
  "wss://api-core.deriv.com/options/v1/ws/public",
  "wss://ws.derivws.com/websockets/v3?app_id=1089",
];

const CACHE_MS = 1200;
const cache = new Map<string, Quote & { at: number }>();

function fetchFrom(
  url: string,
  symbols: string[],
  timeoutMs: number,
): Promise<Record<string, Quote>> {
  return new Promise((resolve, reject) => {
    const result: Record<string, Quote> = {};
    let finished = false;
    const ws = new WebSocket(url);

    const finish = (err?: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      if (Object.keys(result).length > 0) resolve(result);
      else reject(err ?? new Error("No quotes received"));
    };

    const timer = setTimeout(() => finish(new Error("Quote timeout")), timeoutMs);

    ws.addEventListener("open", () => {
      symbols.forEach((s, i) =>
        ws.send(JSON.stringify({ ticks: s, subscribe: 1, req_id: i + 1 })),
      );
    });
    ws.addEventListener("message", (ev) => {
      try {
        const d = JSON.parse(String(ev.data));
        if (d.msg_type === "tick" && d.tick) {
          const t = d.tick;
          const quote = Number(t.quote);
          result[t.symbol] = {
            symbol: t.symbol,
            quote,
            bid: Number(t.bid ?? t.quote),
            ask: Number(t.ask ?? t.quote),
            epoch: Number(t.epoch),
          };
          if (symbols.every((s) => result[s])) finish();
        }
      } catch {
        /* ignore malformed frames */
      }
    });
    ws.addEventListener("error", () => finish(new Error("Feed connection error")));
    ws.addEventListener("close", () => finish(new Error("Feed closed")));
  });
}

export async function getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
  const unique = [...new Set(symbols)];
  const out: Record<string, Quote> = {};
  const need: string[] = [];
  const now = Date.now();
  for (const s of unique) {
    const c = cache.get(s);
    if (c && now - c.at < CACHE_MS) out[s] = c;
    else need.push(s);
  }
  if (need.length === 0) return out;

  let lastErr: unknown;
  for (const url of ENDPOINTS) {
    try {
      const fresh = await fetchFrom(url, need, 6000);
      for (const [s, q] of Object.entries(fresh)) {
        cache.set(s, { ...q, at: Date.now() });
        out[s] = q;
      }
      return out;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr ?? new Error("Market data unavailable");
}
