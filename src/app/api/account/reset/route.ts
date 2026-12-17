import { getCurrentUser } from "@/lib/server/auth";
import { TradeError, fail } from "@/lib/server/http";
import { loadPortfolio, resetAccount } from "@/lib/server/trading";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) throw new TradeError("Sign in first", 401);
    await resetAccount(user.id);
    return Response.json(await loadPortfolio(user, { sweep: false }));
  } catch (e) {
    return fail(e);
  }
}
