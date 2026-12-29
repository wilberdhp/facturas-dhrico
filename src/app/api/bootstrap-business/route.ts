import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { ACTIVE_BUSINESS_COOKIE } from "@/lib/business-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Fija el negocio activo (primera membresía activa) y redirige al dashboard.
 * Lo usan el layout tras el login y cualquier flujo donde aún no haya cookie.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  const membership = await prisma.businessMembership.findFirst({
    where: { userId: session.user.id, isActive: true, business: { isActive: true } },
    select: { businessId: true },
    orderBy: { joinedAt: "asc" },
  });
  if (!membership) {
    return NextResponse.redirect(new URL("/onboarding", req.url));
  }

  const res = NextResponse.redirect(new URL("/dashboard", req.url));
  res.cookies.set(ACTIVE_BUSINESS_COOKIE, membership.businessId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}
