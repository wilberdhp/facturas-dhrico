import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getProduct, updateProduct } from "@/modules/catalog/service";
import { updateProductSchema } from "@/modules/catalog/schemas";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { productId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "products:read");
    return ok(await getProduct(ctx, params.productId));
  });
}

export async function PATCH(req: Request, { params }: { params: { productId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "products:write");
    const input = await parseBody(req, updateProductSchema);
    return ok(await updateProduct(ctx, params.productId, input));
  });
}

export const dynamic = "force-dynamic";
