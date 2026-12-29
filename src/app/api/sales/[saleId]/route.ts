import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getSale } from "@/modules/sales/service";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { saleId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "sales:read");
    return ok(await getSale(ctx, params.saleId));
  });
}

export const dynamic = "force-dynamic";
