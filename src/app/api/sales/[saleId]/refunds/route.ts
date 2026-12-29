import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { refundSale } from "@/modules/sales/service";
import { refundSaleSchema } from "@/modules/sales/schemas";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: { saleId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "sales:refund");
    const input = await parseBody(req, refundSaleSchema);
    return ok(await refundSale(ctx, params.saleId, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
