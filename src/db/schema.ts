import {
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  // Realised cash balance of the demo account (equity = balance + open P&L).
  balance: numeric("balance", { precision: 18, scale: 2 })
    .notNull()
    .default("10000.00"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    // sha256 of the cookie token
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// One row per order / position. status: pending -> open -> closed (or cancelled)
export const positions = pgTable(
  "positions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    symbolName: text("symbol_name").notNull(),
    side: text("side").notNull(), // buy | sell
    orderType: text("order_type").notNull().default("market"), // market | limit | stop
    quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
    triggerPrice: numeric("trigger_price", { precision: 20, scale: 6 }),
    entryPrice: numeric("entry_price", { precision: 20, scale: 6 }),
    stopLoss: numeric("stop_loss", { precision: 20, scale: 6 }),
    takeProfit: numeric("take_profit", { precision: 20, scale: 6 }),
    margin: numeric("margin", { precision: 18, scale: 2 })
      .notNull()
      .default("0"),
    status: text("status").notNull().default("open"), // pending | open | closed | cancelled
    exitPrice: numeric("exit_price", { precision: 20, scale: 6 }),
    pnl: numeric("pnl", { precision: 18, scale: 2 }),
    closeReason: text("close_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    openedAt: timestamp("opened_at"),
    closedAt: timestamp("closed_at"),
  },
  (t) => [
    index("positions_user_status_idx").on(t.userId, t.status),
  ],
);
