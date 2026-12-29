import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { BusinessContext } from "@/lib/business-context";

export const listPaymentsQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE", "OTHER"]).optional(),
  saleId: z.string().trim().max(40).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;

export async function listPayments(ctx: BusinessContext, rawQuery: unknown) {
  const q = rawQuery as ListPaymentsQuery;
  const where = {
    businessId: ctx.business.id,
    ...(q.method ? { method: q.method } : {}),
    ...(q.saleId ? { saleId: q.saleId } : {}),
    ...(q.q ? { OR: [{ reference: { contains: q.q, mode: "insensitive" as const } }, { sale: { number: { contains: q.q, mode: "insensitive" as const } } }] } : {}),
    ...(q.from || q.to
      ? { paidAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } }
      : {}),
  };

  const [total, rows, totals] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      include: {
        sale: { select: { number: true } },
        customer: { select: { name: true } },
        currency: { select: { symbol: true, decimals: true } },
        user: { select: { name: true } },
      },
      orderBy: { paidAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    prisma.payment.aggregate({ where, _sum: { convertedAmount: true } }),
  ]);

  return {
    data: rows.map((p) => ({
      id: p.id,
      saleNumber: p.sale?.number ?? null,
      saleId: p.saleId,
      customerName: p.customer?.name ?? null,
      amount: p.amount.toString(),
      currencySymbol: p.currency.symbol,
      method: p.method,
      methodLabel: p.methodLabel,
      reference: p.reference,
      status: p.status,
      convertedAmount: p.convertedAmount.toString(),
      userName: p.user?.name ?? null,
      paidAt: p.paidAt,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total, totalConverted: totals._sum.convertedAmount?.toString() ?? "0" },
  };
}
