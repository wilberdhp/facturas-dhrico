import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { listInvoices, listInvoicesQuerySchema } from "@/modules/invoicing/service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "invoices:read");
    const parsed = listInvoicesQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams.entries()));
    const query = parsed.success ? parsed.data : { page: 1, pageSize: 20 };
    const result = await listInvoices(ctx, query);
    return ok(result.data, { page: query.page, pageSize: query.pageSize, total: result.meta.total });
  });
}

export const dynamic = "force-dynamic";
