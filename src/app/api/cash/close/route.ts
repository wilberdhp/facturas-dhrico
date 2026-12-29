import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { closeRegister, closeRegisterSchema } from "@/modules/cash/service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "cash:manage");
    const input = await parseBody(req, closeRegisterSchema);
    return ok(await closeRegister(ctx, input));
  });
}

export const dynamic = "force-dynamic";
