import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getSettings, updateSettings, updateSettingsSchema } from "@/modules/settings/service";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "settings:write");
    return ok(await getSettings(ctx));
  });
}

export async function PATCH(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "settings:write");
    const input = await parseBody(req, updateSettingsSchema);
    return ok(await updateSettings(ctx, input));
  });
}

export const dynamic = "force-dynamic";
