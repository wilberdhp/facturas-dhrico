import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { isSystemRoleKey, SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import type { BusinessContext } from "@/lib/business-context";

const money = z.union([z.number(), z.string()]);

export const updateMemberSchema = z.object({
  roleKeys: z.array(z.string().trim().min(1).max(40)).max(6).optional(),
  isActive: z.boolean().optional(),
});

export const createInvitationSchema = z.object({
  email: z.string().trim().email().max(200),
  roleKeys: z.array(z.string().trim().min(1).max(40)).min(1).max(5),
  expiresInDays: z.coerce.number().int().min(1).max(30).default(7),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(100),
});

export const acceptInvitationSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  password: z.string().min(8).max(100).optional(),
});

// ─────────────────────────── Miembros ───────────────────────────

export async function listMembers(ctx: BusinessContext) {
  const memberships = await prisma.businessMembership.findMany({
    where: { businessId: ctx.business.id },
    include: {
      user: { select: { id: true, name: true, email: true, isActive: true } },
      roles: { include: { role: true } },
    },
    orderBy: { joinedAt: "asc" },
  });
  const roles = await prisma.role.findMany({
    where: { businessId: ctx.business.id },
    include: { permissions: { include: { permission: true } } },
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
  });
  return {
    members: memberships.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      userActive: m.user.isActive,
      isActive: m.isActive,
      joinedAt: m.joinedAt,
      roleKeys: m.roles.map((r) => r.role.key),
    })),
    roles: roles.map((r) => ({
      key: r.key,
      name: r.name,
      isSystem: r.isSystem,
      permissions: r.permissions.map((p) => p.permission.key),
    })),
  };
}

export async function updateMember(ctx: BusinessContext, membershipId: string, rawInput: unknown) {
  const input = rawInput as z.infer<typeof updateMemberSchema>;
  const membership = await prisma.businessMembership.findFirst({
    where: { id: membershipId, businessId: ctx.business.id },
    include: { roles: { include: { role: true } } },
  });
  if (!membership) throw Errors.notFound("Membresía no encontrada");

  const isOwner = membership.roles.some((r) => r.role.key === "OWNER");
  if (isOwner) throw Errors.conflict("La membresía del propietario no puede modificarse");

  await prisma.$transaction(async (tx) => {
    if (input.roleKeys) {
      const validKeys = input.roleKeys.filter((k) => k !== "OWNER");
      for (const key of validKeys) {
        if (!isSystemRoleKey(key) && !isSystemRoleKey(key)) {
          // roles personalizados: verificar existencia en el negocio
        }
        const role = await tx.role.findFirst({ where: { businessId: ctx.business.id, key } });
        if (!role) throw Errors.conflict(`El rol "${key}" no existe en este negocio`);
        if (key === "OWNER") throw Errors.conflict("El rol OWNER no se puede asignar por equipo");
      }
      await tx.membershipRole.deleteMany({ where: { membershipId } });
      for (const key of validKeys) {
        const role = await tx.role.findFirstOrThrow({ where: { businessId: ctx.business.id, key } });
        await tx.membershipRole.create({ data: { membershipId, roleId: role.id } });
      }
    }
    if (input.isActive !== undefined) {
      await tx.businessMembership.update({ where: { id: membershipId }, data: { isActive: input.isActive } });
    }
    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "team.member.update",
      entityType: "BusinessMembership",
      entityId: membershipId,
      metadata: { roleKeys: input.roleKeys ?? null, isActive: input.isActive ?? null },
    });
  });

  return { updated: true };
}

// ─────────────────────────── Invitaciones ───────────────────────────

export async function listInvitations(ctx: BusinessContext) {
  const rows = await prisma.invitation.findMany({
    where: { businessId: ctx.business.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return rows.map((i) => ({
    id: i.id,
    email: i.email,
    roleKeys: i.roleKeys,
    status: i.status,
    expiresAt: i.expiresAt,
    createdAt: i.createdAt,
    token: i.token,
  }));
}

export async function createInvitation(ctx: BusinessContext, rawInput: unknown) {
  const input = rawInput as z.infer<typeof createInvitationSchema>;
  const email = input.email.toLowerCase();

  const existingMember = await prisma.businessMembership.findFirst({
    where: { businessId: ctx.business.id, user: { email }, isActive: true },
  });
  if (existingMember) throw Errors.conflict("Este usuario ya es miembro del negocio");

  for (const key of input.roleKeys) {
    if (key === "OWNER") throw Errors.conflict("El rol OWNER no se puede invitar");
    const role = await prisma.role.findFirst({ where: { businessId: ctx.business.id, key } });
    if (!role) throw Errors.conflict(`El rol "${key}" no existe en este negocio`);
  }

  const pending = await prisma.invitation.findFirst({
    where: { businessId: ctx.business.id, email, status: "PENDING", expiresAt: { gt: new Date() } },
  });
  if (pending) throw Errors.conflict("Ya existe una invitación pendiente para este correo");

  const invitation = await prisma.invitation.create({
    data: {
      businessId: ctx.business.id,
      email,
      roleKeys: input.roleKeys,
      invitedById: ctx.user.id,
      status: "PENDING",
      expiresAt: new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000),
    },
  });

  await audit(prisma, {
    businessId: ctx.business.id,
    userId: ctx.user.id,
    action: "team.invitation.create",
    entityType: "Invitation",
    entityId: invitation.id,
    metadata: { email, roleKeys: input.roleKeys },
  });

  // El envío de email es una integración externa; se entrega el enlace para compartir.
  return { id: invitation.id, token: invitation.token, email: invitation.email, expiresAt: invitation.expiresAt };
}

export async function revokeInvitation(ctx: BusinessContext, invitationId: string) {
  const invitation = await prisma.invitation.findFirst({
    where: { id: invitationId, businessId: ctx.business.id },
  });
  if (!invitation) throw Errors.notFound("Invitación no encontrada");
  if (invitation.status !== "PENDING") throw Errors.conflict("Solo se pueden revocar invitaciones pendientes");
  await prisma.invitation.update({ where: { id: invitationId }, data: { status: "REVOKED" } });
  return { revoked: true };
}

// ─────────────────────── Aceptación pública ───────────────────────

export async function getInvitationByToken(token: string) {
  const invitation = await prisma.invitation.findUnique({
    where: { token },
    include: { business: { select: { name: true, slug: true } } },
  });
  if (!invitation) throw Errors.notFound("Invitación no encontrada");

  let status = invitation.status;
  if (status === "PENDING" && invitation.expiresAt < new Date()) {
    status = "EXPIRED";
    await prisma.invitation.update({ where: { id: invitation.id }, data: { status: "EXPIRED" } });
  }
  return {
    email: invitation.email,
    businessName: invitation.business.name,
    roleKeys: invitation.roleKeys,
    status,
    expiresAt: invitation.expiresAt,
  };
}

/** Acepta invitación: crea usuario si no existe; requiere sesión válida si existe. */
export async function acceptInvitation(
  token: string,
  input: { name?: string; password?: string },
  session?: { userId: string; email: string } | null
) {
  const info = await getInvitationByToken(token);
  if (info.status !== "PENDING") throw Errors.conflict(`La invitación está ${info.status.toLowerCase()}`);

  const result = await prisma.$transaction(async (tx) => {
    const invitation = await tx.invitation.findUniqueOrThrow({ where: { token } });
    let userId: string;

    const existing = await tx.user.findUnique({ where: { email: invitation.email } });
    if (existing) {
      if (!session || session.email !== existing.email) {
        throw Errors.forbidden("Ya existe una cuenta con este correo. Inicia sesión y abre el enlace de nuevo.", "EXISTING_ACCOUNT");
      }
      userId = existing.id;
    } else {
      if (!input.name || !input.password) {
        throw Errors.validation(null, "Se requiere nombre y contraseña para crear la cuenta");
      }
      const bcrypt = (await import("bcryptjs")).default;
      const user = await tx.user.create({
        data: {
          email: invitation.email,
          name: input.name,
          passwordHash: await bcrypt.hash(input.password, 10),
        },
      });
      userId = user.id;
    }

    const membership = await tx.businessMembership.create({
      data: { businessId: invitation.businessId, userId, isActive: true },
    });
    for (const key of invitation.roleKeys) {
      const role = await tx.role.findFirst({ where: { businessId: invitation.businessId, key } });
      if (role) await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: role.id } });
    }

    await tx.invitation.update({ where: { id: invitation.id }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
    await audit(tx, {
      businessId: invitation.businessId,
      userId,
      action: "team.invitation.accept",
      entityType: "Invitation",
      entityId: invitation.id,
    });
    return { businessId: invitation.businessId, userId };
  });

  return result;
}

export async function registerUser(input: { name: string; email: string; password: string }) {
  const bcrypt = (await import("bcryptjs")).default;
  const email = input.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw Errors.conflict("Ya existe una cuenta con este correo");
  const user = await prisma.user.create({
    data: { email, name: input.name, passwordHash: await bcrypt.hash(input.password, 10) },
  });
  return { id: user.id, email: user.email, name: user.name };
}
