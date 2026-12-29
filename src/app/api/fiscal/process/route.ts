import { route, ok, Errors } from "@/lib/api";
import { auth } from "@/auth";
import { requireBusinessContext, assertPermission } from "@/lib/business-context";
import { processFiscalQueue } from "@/modules/fiscal/service";

export const runtime = "nodejs";

/**
 * Procesa la cola de envíos fiscales.
 * - Cron externo: header `x-cron-secret: $CRON_SECRET` (procesa todos los negocios).
 * - Usuario con fiscal:submit (procesa la cola; el processor es idempotente por estado).
 */
export async function POST(req: Request) {
  return route(async () => {
    const secret = process.env.CRON_SECRET;
    const provided = req.headers.get("x-cron-secret");

    if (secret && provided === secret) {
      return ok(await processFiscalQueue(25));
    }

    const ctx = await requireBusinessContext();
    assertPermission(ctx, "fiscal:submit");
    return ok(await processFiscalQueue(25));
  });
}

export const dynamic = "force-dynamic";
