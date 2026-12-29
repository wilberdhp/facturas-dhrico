import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getFiscalConfig, updateFiscalConfig, updateFiscalConfigSchema } from "@/modules/fiscal/service";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "settings:write");
    return ok(await getFiscalConfig(ctx));
  });
}

export async function PUT(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "fiscal:configure");
    const input = await parseBody(req, updateFiscalConfigSchema);
    return ok(await updateFiscalConfig(ctx, input));
  });
}

export const dynamic = "force-dynamic";
