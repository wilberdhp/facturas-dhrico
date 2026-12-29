import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Decimal, convert, d } from "@/lib/money";
import { effectiveRate } from "@/modules/currencies/service";
import type { BusinessContext } from "@/lib/business-context";

export const summaryQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
  currencyId: z.string().trim().min(3).max(3).toUpperCase().optional(),
});

export type SummaryQuery = z.infer<typeof summaryQuerySchema>;

function rangeOf(q: SummaryQuery): { from: Date; to: Date } {
  if (q.from && q.to) return { from: new Date(q.from), to: new Date(q.to) };
  const to = new Date();
  const from = new Date(to.getTime() - q.days * 24 * 60 * 60 * 1000);
  return { from, to };
}

/** Informes en la moneda principal; si se pide otra moneda de visualización se convierte con la tasa vigente (identificada). */
export async function getSummary(ctx: BusinessContext, rawQuery: unknown) {
  const q = rawQuery as SummaryQuery;
  const { from, to } = rangeOf(q);
  const primary = ctx.business.defaultCurrencyId;
  const display = q.currencyId && q.currencyId !== primary ? q.currencyId : primary;

  let displayRate = new Decimal(1);
  let converted = false;
  if (display !== primary) {
    displayRate = await effectiveRate(prisma, ctx.business.id, primary, primary, display);
    converted = true;
  }
  const displayCur = await prisma.currency.findUniqueOrThrow({ where: { id: display } });
  const toDisplay = (amountPrimary: Decimal) => convert(amountPrimary, displayRate, displayCur.decimals);

  const [sales, refunds, payments, lowStock, pendingInvoices] = await Promise.all([
    prisma.sale.findMany({
      where: { businessId: ctx.business.id, status: "COMPLETED", createdAt: { gte: from, lte: to } },
      select: {
        id: true, createdAt: true, totalInPrimary: true, taxTotal: true,
        exchangeRate: true, total: true,
        items: { select: { lineTotal: true, taxAmount: true, quantity: true, unitCost: true, productId: true, name: true } },
        currency: { select: { decimals: true } },
      },
    }),
    prisma.refund.findMany({
      where: { businessId: ctx.business.id, createdAt: { gte: from, lte: to } },
      include: { sale: { select: { exchangeRate: true } } },
    }),
    prisma.payment.findMany({
      where: { businessId: ctx.business.id, status: "COMPLETED", paidAt: { gte: from, lte: to } },
      select: { method: true, convertedAmount: true },
    }),
    prisma.inventory.findMany({
      where: { businessId: ctx.business.id, product: { trackInventory: true, status: "ACTIVE" } },
      include: { product: { select: { name: true, sku: true } } },
      orderBy: { quantity: "asc" },
      take: 200,
    }),
    prisma.invoice.findMany({
      where: { businessId: ctx.business.id, status: { in: ["ISSUED", "PENDING", "SUBMITTED"] } },
      select: { status: true, total: true, exchangeRate: true },
    }),
  ]);

  // Ventas por día + totales + ganancia estimada.
  const byDay = new Map<string, { revenue: Decimal; count: number }>();
  let revenuePrimary = new Decimal(0);
  let taxPrimary = new Decimal(0);
  let grossProfitPrimary = new Decimal(0);

  for (const sale of sales) {
    const rate = d(sale.exchangeRate);
    const dayKey = sale.createdAt.toISOString().slice(0, 10);
    const bucket = byDay.get(dayKey) ?? { revenue: new Decimal(0), count: 0 };
    bucket.revenue = bucket.revenue.plus(d(sale.totalInPrimary));
    bucket.count += 1;
    byDay.set(dayKey, bucket);

    revenuePrimary = revenuePrimary.plus(d(sale.totalInPrimary));
    const taxInPrimary = d(sale.taxTotal).mul(rate);
    taxPrimary = taxPrimary.plus(taxInPrimary);

    for (const item of sale.items) {
      const lineRevenue = d(item.lineTotal).minus(d(item.taxAmount)).mul(rate);
      const cost = item.unitCost == null ? null : d(item.unitCost).mul(d(item.quantity)).mul(rate);
      grossProfitPrimary = grossProfitPrimary.plus(lineRevenue.minus(cost ?? new Decimal(0)));
    }
  }

  // Top productos.
  const productMap = new Map<string, { name: string; quantity: Decimal; revenue: Decimal }>();
  for (const sale of sales) {
    const rate = d(sale.exchangeRate);
    for (const item of sale.items) {
      const key = item.productId ?? `custom:${item.name}`;
      const bucket = productMap.get(key) ?? { name: item.name, quantity: new Decimal(0), revenue: new Decimal(0) };
      bucket.quantity = bucket.quantity.plus(d(item.quantity));
      bucket.revenue = bucket.revenue.plus(d(item.lineTotal).minus(d(item.taxAmount)).mul(rate));
      productMap.set(key, bucket);
    }
  }
  const topProducts = [...productMap.values()]
    .sort((a, b) => b.revenue.comparedTo(a.revenue))
    .slice(0, 10)
    .map((p) => ({ name: p.name, quantity: p.quantity.toString(), revenue: toDisplay(p.revenue).toString() }));

  // Métodos de pago (ya en moneda principal vía convertedAmount histórico).
  const methodTotals = new Map<string, Decimal>();
  for (const p of payments) {
    methodTotals.set(p.method, (methodTotals.get(p.method) ?? new Decimal(0)).plus(d(p.convertedAmount)));
  }

  const refundsTotalPrimary = refunds.reduce((acc, r) => acc.plus(d(r.amount).mul(d(r.sale.exchangeRate))), new Decimal(0));
  const pendingInvoicesTotal = pendingInvoices.reduce((acc, inv) => acc.plus(d(inv.total).mul(d(inv.exchangeRate))), new Decimal(0));
  const pendingByStatus = pendingInvoices.reduce<Record<string, number>>((acc, inv) => {
    acc[inv.status] = (acc[inv.status] ?? 0) + 1;
    return acc;
  }, {});

  const lowStockItems = lowStock
    .filter((i) => i.quantity.lte(i.lowStockThreshold))
    .slice(0, 12)
    .map((i) => ({
      productName: i.product.name,
      sku: i.product.sku,
      quantity: i.quantity.toString(),
      threshold: i.lowStockThreshold.toString(),
    }));

  return {
    period: { from: from.toISOString(), to: to.toISOString() },
    displayCurrency: { code: display, symbol: displayCur.symbol, decimals: displayCur.decimals },
    conversion: converted ? { applied: true, rate: displayRate.toString(), note: `Importes convertidos de ${primary} a ${display} con la tasa vigente` } : { applied: false },
    totals: {
      salesCount: sales.length,
      revenue: toDisplay(revenuePrimary).toString(),
      taxCollected: toDisplay(taxPrimary).toString(),
      refunds: toDisplay(refundsTotalPrimary).toString(),
      grossProfitEstimate: toDisplay(grossProfitPrimary).toString(),
      pendingInvoicesTotal: toDisplay(pendingInvoicesTotal).toString(),
      pendingInvoicesByStatus: pendingByStatus,
    },
    salesByDay: [...byDay.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([day, v]) => ({ day, revenue: toDisplay(v.revenue).toString(), count: v.count })),
    topProducts,
    paymentMethods: [...methodTotals.entries()].map(([method, amount]) => ({
      method,
      amount: toDisplay(amount).toString(),
    })),
    lowStock: lowStockItems,
  };
}
