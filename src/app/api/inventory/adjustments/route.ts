import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { adjustInventory, adjustInventorySchema } from "@/modules/inventory/service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "inventory:adjust");
    const input = await parseBody(req, adjustInventorySchema);
    return ok(await adjustInventory(ctx, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
