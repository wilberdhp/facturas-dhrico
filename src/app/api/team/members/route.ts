import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { listMembers } from "@/modules/team/service";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "team:manage");
    return ok(await listMembers(ctx));
  });
}

export const dynamic = "force-dynamic";
