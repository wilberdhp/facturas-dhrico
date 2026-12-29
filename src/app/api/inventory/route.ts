import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { listInventory } from "@/modules/inventory/service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "inventory:read");
    const sp = new URL(req.url).searchParams;
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, parseInt(sp.get("pageSize") ?? "20", 10) || 20);
    return ok(
      (await listInventory(ctx, { q: sp.get("q") ?? undefined, lowStock: sp.get("lowStock") === "true", page, pageSize })).data,
      { page, pageSize }
    );
  });
}

export const dynamic = "force-dynamic";
