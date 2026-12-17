import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, verifyPassword } from "@/lib/server/auth";
import { TradeError, fail, readJson } from "@/lib/server/http";
import { loadPortfolio } from "@/lib/server/trading";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await readJson<{ email?: string; password?: string }>(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new TradeError("Incorrect email or password", 401);
    }
    await createSession(user.id);
    return Response.json(await loadPortfolio(user));
  } catch (e) {
    return fail(e);
  }
}
