import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { audit } from "@/lib/audit";
import type { BusinessContext } from "@/lib/business-context";

const money = z.union([z.number(), z.string()]);

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200).optional().nullable().or(z.literal("")),
  phone: z.string().trim().max(50).optional().nullable(),
  taxId: z.string().trim().max(50).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  creditLimit: money.optional().nullable(),
});

export const updateCustomerSchema = createCustomerSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const listCustomersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export async function listCustomers(ctx: BusinessContext, rawQuery: unknown) {
  const q = listCustomersQuerySchema.parse(rawQuery);
  const where = {
    businessId: ctx.business.id,
    ...(q.q
      ? {
          OR: [
            { name: { contains: q.q, mode: "insensitive" as const } },
            { email: { contains: q.q, mode: "insensitive" as const } },
            { phone: { contains: q.q, mode: "insensitive" as const } },
            { taxId: { contains: q.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  return {
    data: rows.map((c) => ({
      ...c,
      creditLimit: c.creditLimit?.toString() ?? null,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}

export async function getCustomer(ctx: BusinessContext, customerId: string) {
  const c = await prisma.customer.findFirst({ where: { id: customerId, businessId: ctx.business.id } });
  if (!c) throw Errors.notFound("Cliente no encontrado");

  const [salesCount, totals, lastSale] = await Promise.all([
    prisma.sale.count({ where: { businessId: ctx.business.id, customerId, status: "COMPLETED" } }),
    prisma.sale.aggregate({
      where: { businessId: ctx.business.id, customerId, status: "COMPLETED" },
      _sum: { totalInPrimary: true },
    }),
    prisma.sale.findFirst({
      where: { businessId: ctx.business.id, customerId },
      orderBy: { createdAt: "desc" },
      select: { id: true, number: true, createdAt: true, total: true, currencyId: true },
    }),
  ]);

  return {
    ...c,
    creditLimit: c.creditLimit?.toString() ?? null,
    summary: {
      salesCount,
      totalPurchases: totals._sum.totalInPrimary?.toString() ?? "0",
      lastSale: lastSale
        ? { id: lastSale.id, number: lastSale.number, createdAt: lastSale.createdAt, total: lastSale.total.toString(), currencyId: lastSale.currencyId }
        : null,
    },
  };
}

export async function listCustomerSales(ctx: BusinessContext, customerId: string, page = 1, pageSize = 20) {
  const where = { businessId: ctx.business.id, customerId };
  const [total, rows] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, number: true, createdAt: true, total: true, currencyId: true,
        paymentStatus: true, status: true,
      },
    }),
  ]);
  return {
    data: rows.map((s) => ({ ...s, total: s.total.toString() })),
    meta: { page, pageSize, total },
  };
}

export async function createCustomer(ctx: BusinessContext, rawInput: unknown) {
  const input = createCustomerSchema.parse(rawInput);
  const created = await prisma.$transaction(async (tx) => {
    const c = await tx.customer.create({
      data: {
        businessId: ctx.business.id,
        name: input.name,
        email: input.email || null,
        phone: input.phone || null,
        taxId: input.taxId || null,
        address: input.address || null,
        notes: input.notes || null,
        creditLimit: input.creditLimit == null || input.creditLimit === "" ? null : String(input.creditLimit),
      },
    });
    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "customer.create",
      entityType: "Customer",
      entityId: c.id,
      metadata: { name: input.name },
    });
    return c;
  });
  return { id: created.id, name: created.name };
}

export async function updateCustomer(ctx: BusinessContext, customerId: string, rawInput: unknown) {
  const input = updateCustomerSchema.parse(rawInput);
  const existing = await prisma.customer.findFirst({ where: { id: customerId, businessId: ctx.business.id } });
  if (!existing) throw Errors.notFound("Cliente no encontrado");

  const updated = await prisma.customer.update({
    where: { id: customerId },
    data: {
      name: input.name,
      email: input.email === undefined ? undefined : input.email || null,
      phone: input.phone === undefined ? undefined : input.phone || null,
      taxId: input.taxId === undefined ? undefined : input.taxId || null,
      address: input.address === undefined ? undefined : input.address || null,
      notes: input.notes === undefined ? undefined : input.notes || null,
      creditLimit:
        input.creditLimit === undefined ? undefined : input.creditLimit == null || input.creditLimit === "" ? null : String(input.creditLimit),
      isActive: input.isActive,
    },
  });
  return { id: updated.id, name: updated.name };
}
