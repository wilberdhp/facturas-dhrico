import { route, ok } from "@/lib/api";
import { requireBusinessContext } from "@/lib/business-context";
import { listUnits } from "@/modules/catalog/service";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    await requireBusinessContext();
    return ok(await listUnits());
  });
}

export const dynamic = "force-dynamic";
