import { z } from "zod";
import { prisma, type PrismaTx } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { allocateSequenceNumber } from "@/lib/sequences";
import { audit } from "@/lib/audit";
import type { BusinessContext } from "@/lib/business-context";

// ─────────────────────────── Esquemas ───────────────────────────

export const listInvoicesQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  type: z.enum(["COMMERCIAL", "FISCAL"]).optional(),
  status: z
    .enum(["DRAFT", "PENDING", "SUBMITTED", "AUTHORIZED", "REJECTED", "CANCELLED", "ISSUED", "VOIDED"])
    .optional(),
  saleId: z.string().trim().max(40).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const voidInvoiceSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;

// ─────────────────────── Emisión desde venta ───────────────────────

export interface InvoiceFromSaleArgs {
  businessId: string;
  saleId: string;
  type: "COMMERCIAL" | "FISCAL";
  userId: string;
  currencyId: string;
  // Los campos numéricos se aceptan como Decimal/string/number (Prisma Decimal fields).
  exchangeRate: unknown;
  subtotal: unknown;
  discountTotal: unknown;
  taxTotal: unknown;
  total: unknown;
  customerSnapshot: Record<string, unknown>;
  notes?: string | null;
  items: Array<{
    description: string;
    quantity: unknown;
    unitPrice: unknown;
    discountAmount: unknown;
    taxRate: unknown;
    taxAmount: unknown;
    lineTotal: unknown;
  }>;
}

/**
 * Crea la factura a partir de una venta DENTRO de la misma transacción.
 * - COMMERCIAL → ISSUED (inmediata, inmutable).
 * - FISCAL     → PENDING + FiscalSubmission QUEUED si hay proveedor configurado.
 *   Sin proveedor: queda PENDING (sin simulación de autorización).
 */
export async function createInvoiceForSale(tx: PrismaTx, args: InvoiceFromSaleArgs) {
  const sequenceType = args.type === "FISCAL" ? "FISCAL_INVOICE" : "COMMERCIAL_INVOICE";
  const { series, number } = await allocateSequenceNumber(tx, args.businessId, sequenceType, "A");

  // Configuración fiscal (para encolar el envío si corresponde).
  const fiscalConfig = args.type === "FISCAL"
    ? await tx.fiscalConfiguration.findUnique({ where: { businessId: args.businessId } })
    : null;
  const providerReady = !!(fiscalConfig && fiscalConfig.isActive && fiscalConfig.providerKey);

  const invoice = await tx.invoice.create({
    data: {
      businessId: args.businessId,
      saleId: args.saleId,
      type: args.type,
      documentType: "INVOICE",
      series,
      number,
      status: args.type === "COMMERCIAL" ? "ISSUED" : "PENDING",
      currencyId: args.currencyId,
      exchangeRate: args.exchangeRate as never,
      subtotal: args.subtotal as never,
      discountTotal: args.discountTotal as never,
      taxTotal: args.taxTotal as never,
      total: args.total as never,
      customerSnapshot: args.customerSnapshot as never,
      notes: args.notes || null,
      providerKey: args.type === "FISCAL" ? fiscalConfig?.providerKey ?? null : null,
      items: {
        create: args.items.map((it) => ({
          description: it.description,
          quantity: it.quantity as never,
          unitPrice: it.unitPrice as never,
          discountAmount: it.discountAmount as never,
          taxRate: it.taxRate as never,
          taxAmount: it.taxAmount as never,
          lineTotal: it.lineTotal as never,
        })),
      },
    },
  });

  if (args.type === "FISCAL" && providerReady) {
    await tx.fiscalSubmission.create({
      data: { businessId: args.businessId, invoiceId: invoice.id, status: "QUEUED", maxAttempts: 5 },
    });
  }

  return invoice;
}

/** Emisión posterior a la venta (POST /api/sales/[id]/invoices). */
export async function issueInvoiceForExistingSale(
  ctx: BusinessContext,
  saleId: string,
  type: "COMMERCIAL" | "FISCAL"
) {
  const invoice = await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, businessId: ctx.business.id },
      include: { items: true, customer: true, invoices: true },
    });
    if (!sale) throw Errors.notFound("Venta no encontrada");
    if (sale.status === "VOIDED") throw Errors.conflict("No se puede facturar una venta anulada");

    const existing = sale.invoices.find((i) => !["VOIDED", "CANCELLED"].includes(i.status));
    if (existing) throw Errors.conflict(`La venta ya tiene una factura ${existing.series}-${existing.number}`);

    return createInvoiceForSale(tx, {
      businessId: ctx.business.id,
      saleId: sale.id,
      type,
      userId: ctx.user.id,
      currencyId: sale.currencyId,
      exchangeRate: sale.exchangeRate,
      subtotal: sale.subtotal,
      discountTotal: sale.discountTotal,
      taxTotal: sale.taxTotal,
      total: sale.total,
      customerSnapshot: {
        name: sale.customer?.name ?? "Cliente general",
        taxId: sale.customer?.taxId ?? null,
        email: sale.customer?.email ?? null,
        address: sale.customer?.address ?? null,
      },
      notes: sale.notes,
      items: sale.items.map((it) => ({
        description: it.name,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountAmount: it.discountAmount,
        taxRate: it.taxRate,
        taxAmount: it.taxAmount,
        lineTotal: it.lineTotal,
      })),
    });
  });

  await audit(prisma, {
    businessId: ctx.business.id,
    userId: ctx.user.id,
    action: "invoice.create",
    entityType: "Invoice",
    entityId: invoice.id,
    metadata: { type, series: invoice.series, number: invoice.number, saleId },
  });

  return { id: invoice.id, type: invoice.type, status: invoice.status, series: invoice.series, number: invoice.number };
}

// ─────────────────────────── Consultas ───────────────────────────

export async function getInvoice(ctx: BusinessContext, invoiceId: string) {
  const inv = await prisma.invoice.findFirst({
    where: { id: invoiceId, businessId: ctx.business.id },
    include: {
      items: true,
      currency: { select: { id: true, symbol: true, decimals: true } },
      sale: { select: { id: true, number: true, createdAt: true } },
      submissions: { orderBy: { createdAt: "desc" } },
      documents: { orderBy: { createdAt: "desc" } },
      relatedInvoice: { select: { id: true, series: true, number: true, type: true } },
      business: { select: { name: true, legalName: true, taxId: true, address: true, email: true, phone: true, logoUrl: true } },
    },
  });
  if (!inv) throw Errors.notFound("Factura no encontrada");

  return {
    ...inv,
    exchangeRate: inv.exchangeRate.toString(),
    subtotal: inv.subtotal.toString(),
    discountTotal: inv.discountTotal.toString(),
    taxTotal: inv.taxTotal.toString(),
    total: inv.total.toString(),
    items: inv.items.map((it) => ({
      ...it,
      quantity: it.quantity.toString(),
      unitPrice: it.unitPrice.toString(),
      discountAmount: it.discountAmount.toString(),
      taxRate: it.taxRate.toString(),
      taxAmount: it.taxAmount.toString(),
      lineTotal: it.lineTotal.toString(),
    })),
  };
}

export async function listInvoices(ctx: BusinessContext, rawQuery: unknown) {
  const q = rawQuery as ListInvoicesQuery;
  const where = {
    businessId: ctx.business.id,
    ...(q.type ? { type: q.type } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.saleId ? { saleId: q.saleId } : {}),
    ...(q.q
      ? {
          OR: [
            { number: { contains: q.q, mode: "insensitive" as const } },
            { series: { contains: q.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(q.from || q.to
      ? { issueDate: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      include: {
        currency: { select: { symbol: true, decimals: true } },
        sale: { select: { number: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  return {
    data: rows.map((inv) => ({
      id: inv.id,
      type: inv.type,
      documentType: inv.documentType,
      series: inv.series,
      number: inv.number,
      status: inv.status,
      issueDate: inv.issueDate,
      currencySymbol: inv.currency.symbol,
      total: inv.total.toString(),
      customerName: (inv.customerSnapshot as { name?: string } | null)?.name ?? null,
      saleNumber: inv.sale?.number ?? null,
      externalId: inv.externalId,
      providerKey: inv.providerKey,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}

// ─────────────────────────── Anulación ───────────────────────────

/**
 * Anulación con política conservadora:
 * - COMMERCIAL ISSUED/DRAFT → VOIDED (motivo obligatorio).
 * - FISCAL PENDING/REJECTED → CANCELLED.
 * - FISCAL SUBMITTED/AUTHORIZED → rechazado (la cancelación la ejecuta el proveedor
 *   o se emite una nota de crédito; jamás se borra ni reescribe el documento).
 */
export async function voidInvoice(ctx: BusinessContext, invoiceId: string, rawInput: unknown) {
  const input = rawInput as { reason: string };
  const invoice = await prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId: ctx.business.id } });
    if (!inv) throw Errors.notFound("Factura no encontrada");
    if (["VOIDED", "CANCELLED"].includes(inv.status)) throw Errors.conflict("La factura ya está anulada");

    if (inv.type === "COMMERCIAL") {
      if (!["ISSUED", "DRAFT"].includes(inv.status)) {
        throw Errors.conflict(`No se puede anular una factura comercial en estado ${inv.status}`);
      }
      return tx.invoice.update({
        where: { id: inv.id },
        data: { status: "VOIDED", voidedAt: new Date(), voidedReason: input.reason, voidedById: ctx.user.id },
      });
    }

    // Fiscal
    if (["SUBMITTED", "AUTHORIZED"].includes(inv.status)) {
      throw Errors.conflict(
        "Una factura fiscal enviada/autorizada solo puede cancelarse mediante el proveedor fiscal o una nota de crédito"
      );
    }
    return tx.invoice.update({
      where: { id: inv.id },
      data: { status: "CANCELLED", voidedAt: new Date(), voidedReason: input.reason, voidedById: ctx.user.id },
    });
  });

  await audit(prisma, {
    businessId: ctx.business.id,
    userId: ctx.user.id,
    action: "invoice.void",
    entityType: "Invoice",
    entityId: invoice.id,
    metadata: { reason: input.reason, type: invoice.type, number: invoice.number },
  });

  return { id: invoice.id, status: invoice.status };
}

// ─────────────────────── Notas de crédito ───────────────────────

export async function createCreditNote(ctx: BusinessContext, invoiceId: string, reason: string) {
  const result = await prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({
      where: { id: invoiceId, businessId: ctx.business.id },
      include: { items: true },
    });
    if (!inv) throw Errors.notFound("Factura no encontrada");
    if (inv.type !== "FISCAL") throw Errors.conflict("Las notas de crédito se emiten sobre facturas fiscales");
    if (inv.status !== "AUTHORIZED") throw Errors.conflict("Solo facturas fiscales autorizadas admiten nota de crédito");
    if (inv.documentType === "CREDIT_NOTE") throw Errors.conflict("No se puede emitir una nota de crédito sobre otra nota de crédito");

    const { series, number } = await allocateSequenceNumber(tx, ctx.business.id, "FISCAL_INVOICE", "A");

    const fiscalConfig = await tx.fiscalConfiguration.findUnique({ where: { businessId: ctx.business.id } });
    const providerReady = !!(fiscalConfig?.isActive && fiscalConfig.providerKey);

    const note = await tx.invoice.create({
      data: {
        businessId: ctx.business.id,
        relatedInvoiceId: inv.id,
        saleId: inv.saleId,
        type: "FISCAL",
        documentType: "CREDIT_NOTE",
        series,
        number,
        status: "PENDING",
        currencyId: inv.currencyId,
        exchangeRate: inv.exchangeRate,
        subtotal: inv.subtotal,
        discountTotal: inv.discountTotal,
        taxTotal: inv.taxTotal,
        total: inv.total,
        customerSnapshot: inv.customerSnapshot as never,
        notes: `Nota de crédito de ${inv.series}-${inv.number}: ${reason}`,
        providerKey: fiscalConfig?.providerKey ?? null,
        items: {
          create: inv.items.map((it) => ({
            description: `NC: ${it.description}`,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            discountAmount: it.discountAmount,
            taxRate: it.taxRate,
            taxAmount: it.taxAmount,
            lineTotal: it.lineTotal,
          })),
        },
      },
    });

    if (providerReady) {
      await tx.fiscalSubmission.create({
        data: { businessId: ctx.business.id, invoiceId: note.id, status: "QUEUED", maxAttempts: 5 },
      });
    }

    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "invoice.creditNote",
      entityType: "Invoice",
      entityId: note.id,
      metadata: { relatedInvoiceId: inv.id, reason },
    });
    return note;
  });

  return { id: result.id, series: result.series, number: result.number, status: result.status };
}
