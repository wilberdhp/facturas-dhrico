import { route, ok, parseBody } from "@/lib/api";
import { z } from "zod";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { issueInvoiceForExistingSale } from "@/modules/invoicing/service";

export const runtime = "nodejs";

const bodySchema = z.object({
  type: z.enum(["COMMERCIAL", "FISCAL"]).default("COMMERCIAL"),
});

export async function POST(req: Request, { params }: { params: { saleId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "invoices:create");
    const { type } = await parseBody(req, bodySchema);
    return ok(await issueInvoiceForExistingSale(ctx, params.saleId, type), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
