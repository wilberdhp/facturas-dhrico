import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { openRegister, openRegisterSchema } from "@/modules/cash/service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "cash:manage");
    const input = await parseBody(req, openRegisterSchema);
    return ok(await openRegister(ctx, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
