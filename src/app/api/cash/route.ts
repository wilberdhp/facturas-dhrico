import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getCurrentSession, listCashSessions } from "@/modules/cash/service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "cash:manage");
    const history = new URL(req.url).searchParams.get("history") === "true";
    if (history) return ok(await listCashSessions(ctx));
    return ok(await getCurrentSession(ctx));
  });
}

export const dynamic = "force-dynamic";
