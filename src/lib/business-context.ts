import "server-only";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { Errors, ApiError } from "@/lib/api";
import type { PermissionKey } from "@/lib/permissions";
import type { Prisma } from "@prisma/client";

export const ACTIVE_BUSINESS_COOKIE = "activeBusinessId";

const membershipInclude = {
  business: true,
  roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
} satisfies Prisma.BusinessMembershipInclude;

export interface BusinessContext {
  user: { id: string; name: string; email: string };
  business: { id: string; name: string; slug: string; defaultCurrencyId: string; logoUrl: string | null };
  membership: { id: string; isActive: boolean; roleKeys: string[] };
  permissions: Set<PermissionKey>;
}

function extractCtx(
  user: { id: string; name?: string | null; email?: string | null },
  membership: Prisma.BusinessMembershipGetPayload<{ include: typeof membershipInclude }>
): BusinessContext {
  const permissions = new Set<PermissionKey>();
  const roleKeys: string[] = [];
  for (const mr of membership.roles) {
    roleKeys.push(mr.role.key);
    for (const rp of mr.role.permissions) permissions.add(rp.permission.key as PermissionKey);
  }
  return {
    user: { id: user.id, name: user.name ?? "", email: user.email ?? "" },
    business: {
      id: membership.business.id,
      name: membership.business.name,
      slug: membership.business.slug,
      defaultCurrencyId: membership.business.defaultCurrencyId,
      logoUrl: membership.business.logoUrl,
    },
    membership: { id: membership.id, isActive: membership.isActive, roleKeys },
    permissions,
  };
}

/**
 * Contexto de negocio para Route Handlers y Server Actions (estricto).
 * Valida sesión + cookie de negocio activo + membresía activa. NUNCA confía en
 * un businessId del payload del cliente.
 */
export async function requireBusinessContext(): Promise<BusinessContext> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) throw Errors.unauthenticated();

  const cookieStore = cookies();
  const activeId = cookieStore.get(ACTIVE_BUSINESS_COOKIE)?.value;
  if (!activeId) throw Errors.forbidden("No hay un negocio activo seleccionado", "NO_ACTIVE_BUSINESS");

  const membership = await prisma.businessMembership.findFirst({
    where: { userId: user.id, businessId: activeId, isActive: true, business: { isActive: true } },
    include: membershipInclude,
  });
  if (!membership) throw Errors.forbidden("No perteneces a este negocio o la membresía está inactiva", "NO_ACTIVE_BUSINESS");

  return extractCtx(user as { id: string; name: string; email: string }, membership);
}

export function assertPermission(ctx: BusinessContext, permission: PermissionKey): void {
  if (!ctx.permissions.has(permission)) {
    throw Errors.forbidden(`Se requiere el permiso "${permission}"`);
  }
}

/** Contexto para Server Components: con fallback a la primera membresía; null si no hay negocios. */
export async function resolveBusinessContext(): Promise<BusinessContext | null> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) return null;

  const cookieStore = cookies();
  const activeId = cookieStore.get(ACTIVE_BUSINESS_COOKIE)?.value;

  const memberships = await prisma.businessMembership.findMany({
    where: { userId: user.id, isActive: true, business: { isActive: true } },
    include: membershipInclude,
    orderBy: { joinedAt: "asc" },
  });
  if (memberships.length === 0) return null;

  const membership = memberships.find((m) => m.businessId === activeId) ?? memberships[0]!;
  return extractCtx(user as { id: string; name: string; email: string }, membership);
}

/** Lanza ApiError si no hay contexto (para páginas que exigen negocio). */
export async function requirePageContext(): Promise<BusinessContext> {
  const ctx = await resolveBusinessContext();
  if (!ctx) {
    const e = Errors.forbidden("No perteneces a ningún negocio", "NO_BUSINESS");
    throw e;
  }
  return ctx;
}

export function isNoBusinessError(e: unknown): boolean {
  return e instanceof ApiError && e.code === "NO_BUSINESS";
}
