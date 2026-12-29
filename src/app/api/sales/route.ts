import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { createSale, listSales } from "@/modules/sales/service";
import { createSaleSchema, listSalesQuerySchema } from "@/modules/sales/schemas";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "sales:read");
    const parsed = listSalesQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams.entries()));
    if (!parsed.success) {
      return ok([], { page: 1, pageSize: 20, total: 0, validationIssues: parsed.error.issues });
    }
    const result = await listSales(ctx, parsed.data);
    return ok(result.data, { page: parsed.data.page, pageSize: parsed.data.pageSize, total: result.meta.total });
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "sales:create");
    const input = await parseBody(req, createSaleSchema);
    const result = await createSale(ctx, input, {
      ip: req.headers.get("x-forwarded-for"),
      userAgent: req.headers.get("user-agent"),
    });
    return ok(result.sale, { idempotentReplay: result.idempotentReplay }, result.idempotentReplay ? 200 : 201);
  });
}

export const dynamic = "force-dynamic";
