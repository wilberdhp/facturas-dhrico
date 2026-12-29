import { route, ok, parseBody } from "@/lib/api";
import { z } from "zod";
import { registerUser } from "@/modules/team/service";

export const runtime = "nodejs";

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(100),
});

/** Registro público (para invitaciones sin cuenta y nuevos propietarios). */
export async function POST(req: Request) {
  return route(async () => {
    const input = await parseBody(req, schema);
    return ok(await registerUser(input), undefined, 201);
  });
}

export const dynamic = "force-dynamic";
