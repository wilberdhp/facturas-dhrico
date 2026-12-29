import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { submitFiscalInvoice } from "@/modules/fiscal/service";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: { invoiceId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "fiscal:submit");
    return ok(await submitFiscalInvoice(ctx, params.invoiceId), undefined, 202);
  });
}

export const dynamic = "force-dynamic";
