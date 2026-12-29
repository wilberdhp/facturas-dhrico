import { route, ok, parseBody, Errors } from "@/lib/api";
import { auth } from "@/auth";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { createBusiness, listUserBusinesses } from "@/modules/businesses/service";
import { createBusinessSchema } from "@/modules/businesses/schemas";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    const session = await auth();
    if (!session?.user?.id) return ok([]);
    return ok(await listUserBusinesses(session.user.id));
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const session = await auth();
    if (!session?.user?.id) throw Errors.unauthenticated();
    const input = await parseBody(req, createBusinessSchema);
    const result = await createBusiness({ id: session.user.id, name: session.user.name ?? "Propietario" }, input);
    return ok(result, undefined, 201);
  });
}

export async function PATCH(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "settings:write");
    const { updateBusinessSchema } = await import("@/modules/businesses/schemas");
    const { updateBusiness } = await import("@/modules/businesses/service");
    const input = await parseBody(req, updateBusinessSchema);
    return ok(await updateBusiness(ctx, input));
  });
}

export const dynamic = "force-dynamic";
