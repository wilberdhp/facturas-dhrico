import { route, ok, parseBody } from "@/lib/api";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { setExchangeRate, setExchangeRateSchema } from "@/modules/currencies/service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return route(async () => {
    const ctx = await requireBusinessContext();
    assertPermission(ctx, "currencies:manage");
    const input = await parseBody(req, setExchangeRateSchema);
    return ok(await setExchangeRate(ctx, input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
