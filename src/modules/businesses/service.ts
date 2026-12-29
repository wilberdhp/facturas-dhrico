import { prisma, type PrismaTx } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { slugify } from "@/lib/utils";
import { SYSTEM_ROLES, ALL_PERMISSIONS, type PermissionKey } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { createDefaultSequences } from "@/lib/sequences";
import type { CreateBusinessInput, UpdateBusinessInput } from "./schemas";

/** Crea (si faltan) los permisos globales del catálogo. Idempotente. */
export async function ensurePermissions(tx?: PrismaTx): Promise<void> {
  const db = tx ?? prisma;
  await db.permission.createMany({
    data: ALL_PERMISSIONS.map((key) => ({
      key,
      description: `Permiso ${key}`,
    })),
    skipDuplicates: true,
  });
}

export async function listUserBusinesses(userId: string) {
  const memberships = await prisma.businessMembership.findMany({
    where: { userId, isActive: true, business: { isActive: true } },
    include: {
      business: { include: { businessCurrencies: { include: { currency: true } } } },
      roles: { include: { role: true } },
    },
    orderBy: { joinedAt: "asc" },
  });

  return memberships.map((m) => ({
    businessId: m.business.id,
    name: m.business.name,
    slug: m.business.slug,
    logoUrl: m.business.logoUrl,
    defaultCurrencyId: m.business.defaultCurrencyId,
    roleKeys: m.roles.map((r) => r.role.key),
    currencies: m.business.businessCurrencies
      .filter((bc) => bc.isActive)
      .map((bc) => ({ code: bc.currencyId, isPrimary: bc.isPrimary })),
    membershipId: m.id,
  }));
}

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name) || "negocio";
  let candidate = base;
  let i = 1;
  // Verificación con reintentos (la unicidad la garantiza el constraint).
  for (;;) {
    const exists = await prisma.business.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!exists) return candidate;
    i += 1;
    candidate = `${base}-${i}`;
    if (i > 50) return `${base}-${Date.now().toString(36)}`;
  }
}

export interface CreateBusinessResult {
  businessId: string;
  slug: string;
  name: string;
}

export async function createBusiness(
  user: { id: string; name: string },
  input: CreateBusinessInput
): Promise<CreateBusinessResult> {
  await ensurePermissions();

  const slug = await uniqueSlug(input.name);

  const result = await prisma.$transaction(async (tx) => {
    const currency = await tx.currency.findUnique({ where: { id: input.currencyCode } });
    if (!currency) throw Errors.conflict(`La moneda ${input.currencyCode} no existe en el catálogo`);

    const extraCodes = [...new Set(input.extraCurrencyCodes)].filter((c) => c !== input.currencyCode);
    const extras = await tx.currency.findMany({ where: { id: { in: extraCodes } } });
    if (extras.length !== extraCodes.length) {
      const missing = extraCodes.filter((c) => !extras.some((e) => e.id === c));
      throw Errors.conflict(`Monedas inexistentes en el catálogo: ${missing.join(", ")}`);
    }

    const business = await tx.business.create({
      data: {
        name: input.name,
        slug,
        legalName: input.legalName || null,
        taxId: input.taxId || null,
        email: input.email || null,
        phone: input.phone || null,
        address: input.address || null,
        country: input.country || null,
        defaultCurrencyId: currency.id,
        ownerId: user.id,
      },
    });

    // Roles del sistema con su matriz de permisos (por negocio).
    const permissions = await tx.permission.findMany();
    const permByKey = new Map(permissions.map((p) => [p.key, p.id]));
    const roleIdByKey = new Map<string, string>();
    for (const roleDef of SYSTEM_ROLES) {
      const role = await tx.role.create({
        data: { businessId: business.id, key: roleDef.key, name: roleDef.name, isSystem: true },
      });
      roleIdByKey.set(roleDef.key, role.id);
      const data = roleDef.permissions
        .map((p) => permByKey.get(p))
        .filter((id): id is string => !!id)
        .map((permissionId) => ({ roleId: role.id, permissionId }));
      if (data.length) await tx.rolePermission.createMany({ data });
    }

    const membership = await tx.businessMembership.create({
      data: { businessId: business.id, userId: user.id, isActive: true },
    });
    await tx.membershipRole.create({
      data: { membershipId: membership.id, roleId: roleIdByKey.get("OWNER")! },
    });

    await tx.businessCurrency.createMany({
      data: [
        { businessId: business.id, currencyId: currency.id, isPrimary: true, isActive: true },
        ...extras.map((c) => ({ businessId: business.id, currencyId: c.id, isPrimary: false, isActive: true })),
      ],
    });

    await tx.businessSettings.create({ data: { businessId: business.id } });
    await createDefaultSequences(tx, business.id);
    await tx.fiscalConfiguration.create({ data: { businessId: business.id } });

    await audit(tx, {
      businessId: business.id,
      userId: user.id,
      action: "business.create",
      entityType: "Business",
      entityId: business.id,
      metadata: { name: input.name, currency: currency.id },
    });

    return business;
  });

  return { businessId: result.id, slug: result.slug, name: result.name };
}

export async function updateBusiness(
  ctx: { user: { id: string }; business: { id: string } },
  input: UpdateBusinessInput
) {
  const existing = await prisma.business.findUnique({ where: { id: ctx.business.id } });
  if (!existing) throw Errors.notFound("Negocio no encontrado");

  const updated = await prisma.$transaction(async (tx) => {
    const b = await tx.business.update({
      where: { id: ctx.business.id },
      data: {
        name: input.name ?? undefined,
        legalName: input.legalName === undefined ? undefined : input.legalName || null,
        taxId: input.taxId === undefined ? undefined : input.taxId || null,
        email: input.email === undefined ? undefined : input.email || null,
        phone: input.phone === undefined ? undefined : input.phone || null,
        address: input.address === undefined ? undefined : input.address || null,
        country: input.country === undefined ? undefined : input.country || null,
        logoUrl: input.logoUrl === undefined ? undefined : input.logoUrl || null,
      },
    });
    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "business.update",
      entityType: "Business",
      entityId: ctx.business.id,
      metadata: { fields: Object.keys(input) },
    });
    return b;
  });

  return { id: updated.id, name: updated.name };
}

export type { PermissionKey };
