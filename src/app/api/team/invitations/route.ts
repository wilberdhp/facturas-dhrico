import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { listInvitations, createInvitation, createInvitationSchema } from "@/modules/team/service";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "team:manage");
    return ok(await listInvitations(ctx));
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "team:manage");
    const input = await parseBody(req, createInvitationSchema);
    return ok(await createInvitation(ctx, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
