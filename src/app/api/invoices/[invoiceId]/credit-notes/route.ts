import { route, ok, parseBody } from "@/lib/api";
import { z } from "zod";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { createCreditNote } from "@/modules/invoicing/service";

export const runtime = "nodejs";

const bodySchema = z.object({ reason: z.string().trim().min(3).max(500) });

export async function POST(req: Request, { params }: { params: { invoiceId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "invoices:create");
    const { reason } = await parseBody(req, bodySchema);
    return ok(await createCreditNote(ctx, params.invoiceId, reason), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
