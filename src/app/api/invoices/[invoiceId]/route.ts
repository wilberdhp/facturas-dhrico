import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getInvoice } from "@/modules/invoicing/service";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { invoiceId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "invoices:read");
    return ok(await getInvoice(ctx, params.invoiceId));
  });
}

export const dynamic = "force-dynamic";
