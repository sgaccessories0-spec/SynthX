import { getCurrentUser } from "@/lib/server/auth";
import { TradeError, fail, optNumber, readJson } from "@/lib/server/http";
import { closePosition, modifyPosition } from "@/lib/server/trading";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function parseId(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) throw new TradeError("Invalid position", 400);
  return id;
}

// Close an open position / cancel a pending order
export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new TradeError("Sign in to manage positions", 401);
    await closePosition(user.id, await parseId(ctx));
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

// Modify stop loss / take profit (and trigger price for pending orders)
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new TradeError("Sign in to manage positions", 401);
    const id = await parseId(ctx);
    const b = await readJson<Record<string, unknown>>(req);
    const position = await modifyPosition(user.id, id, {
      stopLoss: optNumber(b.stopLoss, "Stop loss"),
      takeProfit: optNumber(b.takeProfit, "Take profit"),
      triggerPrice:
        b.triggerPrice === undefined ? undefined : optNumber(b.triggerPrice, "Price"),
    });
    return Response.json({ position });
  } catch (e) {
    return fail(e);
  }
}
