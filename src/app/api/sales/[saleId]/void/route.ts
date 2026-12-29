import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { voidSale } from "@/modules/sales/service";
import { voidSaleSchema } from "@/modules/sales/schemas";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: { saleId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "sales:void");
    const input = await parseBody(req, voidSaleSchema);
    return ok(await voidSale(ctx, params.saleId, input));
  });
}

export const dynamic = "force-dynamic";
