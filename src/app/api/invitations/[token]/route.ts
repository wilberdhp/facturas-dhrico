import { route, ok, parseBody } from "@/lib/api";
import { auth } from "@/auth";
import { getInvitationByToken, acceptInvitation, acceptInvitationSchema } from "@/modules/team/service";

export const runtime = "nodejs";

/** Información pública de la invitación (sin datos sensibles). */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  return route(async () => ok(await getInvitationByToken(params.token)));
}

/** Aceptación: crea usuario si no existe; si existe, exige sesión del mismo correo. */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  return route(async () => {
    const input = await parseBody(req, acceptInvitationSchema);
    const session = await auth();
    const accepted = await acceptInvitation(
      params.token,
      input,
      session?.user?.id && session.user.email ? { userId: session.user.id, email: session.user.email } : null
    );
    return ok(accepted);
  });
}

export const dynamic = "force-dynamic";
