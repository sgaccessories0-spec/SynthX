import { getCurrentUser } from "@/lib/server/auth";
import { fail } from "@/lib/server/http";
import { loadPortfolio } from "@/lib/server/trading";
import type { PortfolioDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      const empty: PortfolioDTO = { user: null, balance: 0, positions: [], history: [] };
      return Response.json(empty);
    }
    return Response.json(await loadPortfolio(user));
  } catch (e) {
    return fail(e);
  }
}
