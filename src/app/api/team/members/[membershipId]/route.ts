import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { updateMember, updateMemberSchema } from "@/modules/team/service";

export const runtime = "nodejs";

export async function PATCH(req: Request, { params }: { params: { membershipId: string } }) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "team:manage");
    const input = await parseBody(req, updateMemberSchema);
    return ok(await updateMember(ctx, params.membershipId, input));
  });
}

export const dynamic = "force-dynamic";
