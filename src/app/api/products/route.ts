import { route, ok, parseBody, parseQuery } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { listProducts, createProduct } from "@/modules/catalog/service";
import { createProductSchema, listProductsQuerySchema } from "@/modules/catalog/schemas";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "products:read");
    const query = parseQuery(req.url, listProductsQuerySchema);
    return ok((await listProducts(ctx, query)).data, { page: query.page, pageSize: query.pageSize });
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "products:write");
    const input = await parseBody(req, createProductSchema);
    return ok(await createProduct(ctx, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
