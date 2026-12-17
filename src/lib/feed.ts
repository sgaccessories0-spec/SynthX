"use client";

// Browser client for the public synthetic-index market feed.
// - tries several public endpoints (failover) and reconnects with back-off
// - request/response correlation through req_id
// - subscriptions are transparently re-sent after a reconnect

/* eslint-disable @typescript-eslint/no-explicit-any */
export type FeedMessage = Record<string, any>;
type Handler = (msg: FeedMessage) => void;
export type FeedStatus = "connecting" | "open" | "closed";

const ENDPOINTS = [
  "wss://api.derivws.com/trading/v1/options/ws/public",
  "wss://api-core.deriv.com/options/v1/ws/public",
  "wss://ws.derivws.com/websockets/v3?app_id=1089",
];

interface Pending {
  payload: FeedMessage;
  resolve: (m: FeedMessage) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class FeedClient {
  private ws: WebSocket | null = null;
  private endpoint = 0;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private subs = new Map<number, { payload: FeedMessage; handler: Handler; subId?: string }>();
  private statusListeners = new Set<() => void>();
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  status: FeedStatus = "closed";

  private setStatus(s: FeedStatus) {
    if (this.status === s) return;
    this.status = s;
    this.statusListeners.forEach((l) => l());
  }

  onStatus = (cb: () => void) => {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  };

  getStatus = () => this.status;

  /** Force an immediate reconnect (used by the "retry" button). */
  reconnect() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
    this.retries = 0;
    this.open();
  }

  private open() {
    if (typeof window === "undefined") return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.setStatus("connecting");
    const ws = new WebSocket(ENDPOINTS[this.endpoint % ENDPOINTS.length]);
    this.ws = ws;
    let opened = false;
    const connectTimeout = setTimeout(() => {
      if (!opened) {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }
    }, 7000);

    ws.onopen = () => {
      opened = true;
      clearTimeout(connectTimeout);
      this.retries = 0;
      this.setStatus("open");
      // (re)send everything that is waiting for an answer
      this.pending.forEach((p) => ws.send(JSON.stringify(p.payload)));
      this.subs.forEach((s) => {
        s.subId = undefined;
        ws.send(JSON.stringify(s.payload));
      });
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ping: 1 }));
      }, 25000);
    };
    ws.onmessage = (ev) => this.handle(ev.data);
    ws.onerror = () => {
      /* handled by onclose */
    };
    ws.onclose = () => {
      clearTimeout(connectTimeout);
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.setStatus("closed");
      if (!opened) this.endpoint++; // try the next endpoint
      this.scheduleRetry();
    };
  }

  private scheduleRetry() {
    if (this.retryTimer) return;
    if (this.pending.size === 0 && this.subs.size === 0) return;
    const delay = Math.min(10000, 600 * 2 ** Math.min(this.retries, 5));
    this.retries++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.open();
    }, delay);
  }

  private trySend(payload: FeedMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    } else {
      this.open();
    }
  }

  private handle(raw: unknown) {
    let msg: FeedMessage;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    const id: number | undefined = msg.req_id;
    if (id !== undefined) {
      const p = this.pending.get(id);
      if (p) {
        clearTimeout(p.timer);
        this.pending.delete(id);
        if (msg.error) {
          p.reject(Object.assign(new Error(msg.error.message || "Request failed"), { code: msg.error.code }));
        } else {
          p.resolve(msg);
        }
        return;
      }
      const s = this.subs.get(id);
      if (s) {
        if (msg.subscription?.id) s.subId = msg.subscription.id;
        s.handler(msg);
        return;
      }
    }
    // message for a subscription nobody listens to anymore
    if (msg.subscription?.id) this.trySend({ forget: msg.subscription.id });
  }

  request(payload: FeedMessage, timeoutMs = 20000): Promise<FeedMessage> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const full = { ...payload, req_id: id };
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Market data request timed out"));
      }, timeoutMs);
      this.pending.set(id, { payload: full, resolve, reject, timer });
      this.trySend(full);
    });
  }

  subscribe(payload: FeedMessage, handler: Handler): () => void {
    const id = this.nextId++;
    const full = { ...payload, subscribe: 1, req_id: id };
    this.subs.set(id, { payload: full, handler });
    this.trySend(full);
    return () => {
      const s = this.subs.get(id);
      this.subs.delete(id);
      if (s?.subId) this.trySend({ forget: s.subId });
    };
  }
}

export const feed = new FeedClient();
