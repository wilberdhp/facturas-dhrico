import { route, ok } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { getSummary, summaryQuerySchema } from "@/modules/reports/service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "reports:read");
    const parsed = summaryQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams.entries()));
    const query = parsed.success ? parsed.data : { days: 30 };
    return ok(await getSummary(ctx, query));
  });
}

export const dynamic = "force-dynamic";
