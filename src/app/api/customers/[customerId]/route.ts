import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getCustomer, updateCustomer, updateCustomerSchema, listCustomerSales } from "@/modules/customers/service";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { customerId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "customers:read");
    const customer = await getCustomer(ctx, params.customerId);
    const sales = await listCustomerSales(ctx, params.customerId, 1, 10);
    return ok({ ...customer, recentSales: sales.data });
  });
}

export async function PATCH(req: Request, { params }: { params: { customerId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "customers:write");
    const input = await parseBody(req, updateCustomerSchema);
    return ok(await updateCustomer(ctx, params.customerId, input));
  });
}

export const dynamic = "force-dynamic";
