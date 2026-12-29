import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { voidInvoice, voidInvoiceSchema } from "@/modules/invoicing/service";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: { invoiceId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "invoices:void");
    const input = await parseBody(req, voidInvoiceSchema);
    return ok(await voidInvoice(ctx, params.invoiceId, input));
  });
}

export const dynamic = "force-dynamic";
