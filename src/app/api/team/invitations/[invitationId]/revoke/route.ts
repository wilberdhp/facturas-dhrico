import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { revokeInvitation } from "@/modules/team/service";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: { invitationId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "team:manage");
    return ok(await revokeInvitation(ctx, params.invitationId));
  });
}

export const dynamic = "force-dynamic";
