import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, hashPassword } from "@/lib/server/auth";
import { TradeError, fail, readJson } from "@/lib/server/http";
import { loadPortfolio } from "@/lib/server/trading";
import { START_BALANCE } from "@/lib/trading-config";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await readJson<{ email?: string; password?: string; name?: string }>(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const name = String(body.name ?? "").trim() || email.split("@")[0];

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new TradeError("Enter a valid email address");
    }
    if (password.length < 6) throw new TradeError("Password must be at least 6 characters");
    if (name.length > 60) throw new TradeError("Name is too long");

    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) throw new TradeError("An account with this email already exists", 409);

    const [user] = await db
      .insert(users)
      .values({
        email,
        name,
        passwordHash: await hashPassword(password),
        balance: START_BALANCE.toFixed(2),
      })
      .returning();

    await createSession(user.id);
    return Response.json(await loadPortfolio(user, { sweep: false }));
  } catch (e) {
    return fail(e);
  }
}
