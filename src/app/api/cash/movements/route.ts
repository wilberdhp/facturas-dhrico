import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { createCashMovement, cashMovementSchema } from "@/modules/cash/service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "cash:manage");
    const input = await parseBody(req, cashMovementSchema);
    return ok(await createCashMovement(ctx, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
