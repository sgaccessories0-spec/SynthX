import { getCurrentUser } from "@/lib/server/auth";
import { TradeError, fail, optNumber, readJson } from "@/lib/server/http";
import { placeOrder } from "@/lib/server/trading";
import type { OrderType, Side } from "@/lib/trading-config";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new TradeError("Sign in to place orders", 401);
    const b = await readJson<Record<string, unknown>>(req);

    const position = await placeOrder(user.id, {
      symbol: String(b.symbol ?? ""),
      symbolName: String(b.symbolName ?? ""),
      side: String(b.side) as Side,
      orderType: String(b.orderType ?? "market") as OrderType,
      quantity: Number(b.quantity),
      triggerPrice: optNumber(b.triggerPrice, "Price"),
      stopLoss: optNumber(b.stopLoss, "Stop loss"),
      takeProfit: optNumber(b.takeProfit, "Take profit"),
    });
    return Response.json({ position });
  } catch (e) {
    return fail(e);
  }
}
