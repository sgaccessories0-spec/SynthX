# SynthX — synthetic indices trading terminal

A TradingView-style terminal for synthetic indices: live charts, indicators,
drawing tools with long/short risk-reward positions, bar replay, price alerts
and a $10,000 demo trading account backed by PostgreSQL.

Markets stream from a public market-data feed. Nothing on the site is branded
with another broker's name.

---

## Getting a permanent link

The preview link you get while editing expires with the session. To get a
permanent address, deploy once — all three options below are free and give you
a permanent `https://…` URL.

### Option A — Render (recommended, ~5 minutes, includes the database)

1. Push this folder to a GitHub repository.
2. On [render.com](https://render.com) click **New + → Blueprint** and pick the
   repo. Render reads `render.yaml` automatically.
3. It creates the web service **and** a Postgres database, then wires
   `DATABASE_URL` for you and runs `npx drizzle-kit push --force` before each
   deploy so the tables exist.
4. You get a permanent address like `https://synthx-xxxx.onrender.com`.

Free-tier note: the service sleeps after inactivity, so the first load after a
quiet period takes ~30 seconds.

### Option B — Railway (also includes the database)

1. Push the folder to GitHub, then **railway.app → New Project → Deploy from
   GitHub repo**.
2. Add the **Postgres** plugin to the project; Railway injects `DATABASE_URL`.
3. `railway.json` handles the Docker build, the schema push and the
   `/api/health` health check.
4. Set a static domain under **Settings → Networking** for a permanent URL.

### Option C — Vercel + Neon (serverless)

1. Push to GitHub and import the repo on [vercel.com](https://vercel.com).
   Framework preset: **Next.js** (auto-detected).
2. Create a free Postgres database at [neon.tech](https://neon.tech) and add an
   environment variable `DATABASE_URL` in Vercel → Settings → Environment
   Variables.
3. Deploy. You get a permanent `https://*.vercel.app` domain (add a custom
   domain if you want your own).

---

## Running locally

```bash
npm install
cp .env.example .env      # point DATABASE_URL at a Postgres database
npx drizzle-kit push      # create the tables
npm run build && npm start
```

For a throwaway local database:

```bash
docker run -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app_db postgres:16
```

---

## Project layout

```
src/
  app/                  Next.js App Router pages + API routes
    api/                auth, portfolio, orders, positions, account reset
  components/terminal/  the whole trading terminal UI
  lib/
    feed.ts             market-data WebSocket client (failover + reconnect)
    market-store.ts     live quote store shared by every panel
    chart/              chart controller, indicators, drawing engine
    server/             auth, order matching, position/margin engine
  db/                   Drizzle schema (users, sessions, positions)
```

## Good to know

- Trading is **paper trading** with virtual funds — no deposits, no
  withdrawals, no real money.
- Orders fill at the live bid/ask with 1:100 leverage and a 20% margin
  stop-out. Stop-loss, take-profit and pending orders are evaluated while a
  user has the terminal open.
- Price alerts, drawings, indicator settings and candle colours are stored per
  device in `localStorage`.
