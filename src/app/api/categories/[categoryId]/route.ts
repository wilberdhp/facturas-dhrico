import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { updateCategory, deleteCategory } from "@/modules/catalog/service";
import { updateCategorySchema } from "@/modules/catalog/schemas";

export const runtime = "nodejs";

export async function PATCH(req: Request, { params }: { params: { categoryId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "products:write");
    const input = await parseBody(req, updateCategorySchema);
    return ok(await updateCategory(ctx, params.categoryId, input));
  });
}

export async function DELETE(_req: Request, { params }: { params: { categoryId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "products:write");
    return ok(await deleteCategory(ctx, params.categoryId));
  });
}

export const dynamic = "force-dynamic";
