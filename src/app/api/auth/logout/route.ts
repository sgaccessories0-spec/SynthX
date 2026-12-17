import { destroySession } from "@/lib/server/auth";
import { fail } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await destroySession();
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
