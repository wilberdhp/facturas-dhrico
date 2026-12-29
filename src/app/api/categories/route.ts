import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { listCategories, createCategory } from "@/modules/catalog/service";
import { createCategorySchema } from "@/modules/catalog/schemas";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "products:read");
    return ok(await listCategories(ctx));
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "products:write");
    const input = await parseBody(req, createCategorySchema);
    return ok(await createCategory(ctx, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
