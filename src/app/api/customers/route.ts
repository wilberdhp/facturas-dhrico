import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { listCustomers, createCustomer, createCustomerSchema } from "@/modules/customers/service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "customers:read");
    const sp = new URL(req.url).searchParams;
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, parseInt(sp.get("pageSize") ?? "20", 10) || 20);
    const result = await listCustomers(ctx, { q: sp.get("q") ?? undefined, page, pageSize });
    return ok(result.data, { page, pageSize, total: result.meta.total });
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "customers:write");
    const input = await parseBody(req, createCustomerSchema);
    return ok(await createCustomer(ctx, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
