import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getFiscalStatus } from "@/modules/fiscal/service";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { invoiceId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "invoices:read");
    return ok(await getFiscalStatus(ctx, params.invoiceId));
  });
}

export const dynamic = "force-dynamic";
