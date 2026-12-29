import { route, ok } from "@/lib/api";
import { auth } from "@/auth";
import { resolveBusinessContext } from "@/lib/business-context";
import { listUserBusinesses } from "@/modules/businesses/service";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    const session = await auth();
    if (!session?.user?.id) return ok({ authenticated: false, businesses: [], context: null });

    const [businesses, ctx] = await Promise.all([
      listUserBusinesses(session.user.id),
      resolveBusinessContext(),
    ]);

    return ok({
      authenticated: true,
      user: { id: session.user.id, name: session.user.name, email: session.user.email },
      businesses,
      context: ctx
        ? {
            businessId: ctx.business.id,
            businessName: ctx.business.name,
            roleKeys: ctx.membership.roleKeys,
            permissions: [...ctx.permissions],
          }
        : null,
    });
  });
}

export const dynamic = "force-dynamic";
