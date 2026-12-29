import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { d, Decimal } from "@/lib/money";
import { audit } from "@/lib/audit";
import type { BusinessContext } from "@/lib/business-context";

const money = z.union([z.number(), z.string()]);

export const openRegisterSchema = z.object({
  openingAmount: money.default(0),
  name: z.string().trim().max(60).optional(),
});

export const closeRegisterSchema = z.object({
  closingAmount: money,
  notes: z.string().trim().max(500).optional(),
});

export const cashMovementSchema = z.object({
  type: z.enum(["IN", "OUT"]),
  amount: money,
  reason: z.string().trim().min(3).max(300),
});

export async function getCurrentSession(ctx: BusinessContext) {
  const register = await prisma.cashRegister.findFirst({
    where: { businessId: ctx.business.id, status: "OPEN" },
    orderBy: { openedAt: "desc" },
  });
  if (!register) return { open: false as const };

  const movements = await prisma.cashMovement.findMany({
    where: { registerId: register.id },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const { ins, outs } = movements.reduce(
    (acc, m) => {
      if (m.type === "IN") acc.ins = acc.ins.plus(m.amount);
      else acc.outs = acc.outs.plus(m.amount);
      return acc;
    },
    { ins: new Decimal(0), outs: new Decimal(0) }
  );

  const expected = d(register.openingAmount).plus(ins).minus(outs);

  return {
    open: true as const,
    register: {
      id: register.id,
      name: register.name,
      openingAmount: register.openingAmount.toString(),
      currencyId: register.currencyId,
      openedAt: register.openedAt,
      openedByName: undefined,
    },
    expected: expected.toString(),
    movements: movements.map((m) => ({
      id: m.id,
      type: m.type,
      amount: m.amount.toString(),
      reason: m.reason,
      refType: m.refType,
      userName: m.user?.name ?? null,
      createdAt: m.createdAt,
    })),
  };
}

export async function openRegister(ctx: BusinessContext, rawInput: unknown) {
  const input = rawInput as z.infer<typeof openRegisterSchema>;
  const open = await prisma.cashRegister.findFirst({ where: { businessId: ctx.business.id, status: "OPEN" } });
  if (open) throw Errors.conflict("Ya hay una caja abierta en este negocio");

  const business = await prisma.business.findUniqueOrThrow({ where: { id: ctx.business.id } });
  const register = await prisma.$transaction(async (tx) => {
    const created = await tx.cashRegister.create({
      data: {
        businessId: ctx.business.id,
        name: input.name || "Caja principal",
        status: "OPEN",
        openingAmount: String(input.openingAmount ?? 0),
        currencyId: business.defaultCurrencyId,
        openedById: ctx.user.id,
      },
    });
    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "cash.open",
      entityType: "CashRegister",
      entityId: created.id,
      metadata: { opening: String(input.openingAmount ?? 0) },
    });
    return created;
  });

  return { id: register.id, openedAt: register.openedAt };
}

export async function closeRegister(ctx: BusinessContext, rawInput: unknown) {
  const input = rawInput as z.infer<typeof closeRegisterSchema>;
  const register = await prisma.cashRegister.findFirst({
    where: { businessId: ctx.business.id, status: "OPEN" },
  });
  if (!register) throw Errors.conflict("No hay caja abierta");

  const movements = await prisma.cashMovement.findMany({ where: { registerId: register.id } });
  const { ins, outs } = movements.reduce(
    (acc, m) => {
      if (m.type === "IN") acc.ins = acc.ins.plus(m.amount);
      else acc.outs = acc.outs.plus(m.amount);
      return acc;
    },
    { ins: new Decimal(0), outs: new Decimal(0) }
  );
  const expected = d(register.openingAmount).plus(ins).minus(outs);
  const closing = d(input.closingAmount);
  const difference = closing.minus(expected);

  const closed = await prisma.$transaction(async (tx) => {
    const updated = await tx.cashRegister.update({
      where: { id: register.id },
      data: {
        status: "CLOSED",
        closingAmount: closing,
        expectedAmount: expected,
        closedAt: new Date(),
        closedById: ctx.user.id,
        notes: input.notes || null,
      },
    });
    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "cash.close",
      entityType: "CashRegister",
      entityId: register.id,
      metadata: { expected: expected.toString(), closing: closing.toString(), difference: difference.toString() },
    });
    return updated;
  });

  return {
    id: closed.id,
    expected: expected.toString(),
    closing: closing.toString(),
    difference: difference.toString(),
    closedAt: closed.closedAt,
  };
}

export async function createCashMovement(ctx: BusinessContext, rawInput: unknown) {
  const input = rawInput as z.infer<typeof cashMovementSchema>;
  const register = await prisma.cashRegister.findFirst({
    where: { businessId: ctx.business.id, status: "OPEN" },
  });
  if (!register) throw Errors.conflict("No hay caja abierta");

  const amount = d(input.amount);
  if (amount.lte(0)) throw Errors.conflict("El importe debe ser positivo");
  if (input.type === "OUT" && amount.gt(d(register.openingAmount))) {
    // el saldo real se valida contra movimientos; OUT siempre permitido pero auditado
  }

  const movement = await prisma.$transaction(async (tx) => {
    const created = await tx.cashMovement.create({
      data: {
        businessId: ctx.business.id,
        registerId: register.id,
        type: input.type,
        amount,
        reason: input.reason,
        refType: "MANUAL",
        userId: ctx.user.id,
      },
    });
    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "cash.movement",
      entityType: "CashMovement",
      entityId: created.id,
      metadata: { type: input.type, amount: amount.toString(), reason: input.reason },
    });
    return created;
  });

  return { id: movement.id, type: movement.type, amount: movement.amount.toString() };
}

export async function listCashSessions(ctx: BusinessContext, page = 1, pageSize = 20) {
  const [total, rows] = await Promise.all([
    prisma.cashRegister.count({ where: { businessId: ctx.business.id } }),
    prisma.cashRegister.findMany({
      where: { businessId: ctx.business.id },
      include: { openedBy: { select: { name: true } }, closedBy: { select: { name: true } } },
      orderBy: { openedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return {
    data: rows.map((r) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      openingAmount: r.openingAmount.toString(),
      closingAmount: r.closingAmount?.toString() ?? null,
      expectedAmount: r.expectedAmount?.toString() ?? null,
      currencyId: r.currencyId,
      openedAt: r.openedAt,
      closedAt: r.closedAt,
      openedByName: r.openedBy.name,
      closedByName: r.closedBy?.name ?? null,
    })),
    meta: { page, pageSize, total },
  };
}
