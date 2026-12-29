import { route, ok } from "@/lib/api";
import { requireBusinessContext } from "@/lib/business-context";
import { listCurrencies } from "@/modules/currencies/service";

export const runtime = "nodejs";

export async function GET() {
  return route(async () => {
    const ctx = await requireBusinessContext();
    return ok(await listCurrencies(ctx));
  });
}

export const dynamic = "force-dynamic";
