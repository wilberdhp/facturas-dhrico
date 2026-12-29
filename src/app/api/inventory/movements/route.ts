import { route, ok, parseQuery } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { listMovements, listMovementsQuerySchema } from "@/modules/inventory/service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "inventory:read");
    const query = parseQuery(req.url, listMovementsQuerySchema);
    const result = await listMovements(ctx, query);
    return ok(result.data, { page: query.page, pageSize: query.pageSize, total: result.meta.total });
  });
}

export const dynamic = "force-dynamic";
