import { prisma } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { computeSale, convert, crossRate, d, paymentAllocationInSaleCurrency, round, Decimal } from "@/lib/money";
import { allocateSequenceNumber } from "@/lib/sequences";
import { audit } from "@/lib/audit";
import { applyStockChanges } from "@/modules/inventory/service";
import { effectiveRate, resolveSaleCurrency } from "@/modules/currencies/service";
import { createInvoiceForSale } from "@/modules/invoicing/service";
import type { BusinessContext } from "@/lib/business-context";
import type { CreateSaleInput, ListSalesQuery, RefundSaleInput, VoidSaleInput } from "./schemas";

const saleInclude = {
  items: true,
  payments: { include: { currency: { select: { id: true, symbol: true, decimals: true } }, allocations: true } },
  refunds: true,
  invoices: { select: { id: true, type: true, status: true, series: true, number: true } },
  customer: { select: { id: true, name: true, taxId: true, email: true, phone: true, address: true } },
  user: { select: { name: true } },
  currency: { select: { id: true, symbol: true, decimals: true } },
} as const;

function serializeSale(sale: Awaited<ReturnType<typeof loadSale>>) {
  return {
    id: sale.id,
    businessId: sale.businessId,
    number: sale.number,
    customerId: sale.customerId,
    customer: sale.customer,
    sellerName: sale.user.name,
    currency: { id: sale.currency.id, symbol: sale.currency.symbol, decimals: sale.currency.decimals },
    exchangeRate: sale.exchangeRate.toString(),
    subtotal: sale.subtotal.toString(),
    discountTotal: sale.discountTotal.toString(),
    taxTotal: sale.taxTotal.toString(),
    total: sale.total.toString(),
    totalInPrimary: sale.totalInPrimary.toString(),
    paidTotal: sale.paidTotal.toString(),
    paymentStatus: sale.paymentStatus,
    status: sale.status,
    notes: sale.notes,
    voidedAt: sale.voidedAt,
    voidedReason: sale.voidedReason,
    idempotencyKey: sale.idempotencyKey,
    createdAt: sale.createdAt,
    items: sale.items.map((it) => ({
      id: it.id,
      productId: it.productId,
      name: it.name,
      sku: it.sku,
      quantity: it.quantity.toString(),
      unitPrice: it.unitPrice.toString(),
      discountRate: it.discountRate.toString(),
      discountAmount: it.discountAmount.toString(),
      taxRate: it.taxRate.toString(),
      taxAmount: it.taxAmount.toString(),
      lineTotal: it.lineTotal.toString(),
      unitCost: it.unitCost?.toString() ?? null,
    })),
    payments: sale.payments.map((p) => ({
      id: p.id,
      amount: p.amount.toString(),
      currencyId: p.currencyId,
      currencySymbol: p.currency.symbol,
      method: p.method,
      methodLabel: p.methodLabel,
      reference: p.reference,
      status: p.status,
      convertedAmount: p.convertedAmount.toString(),
      allocatedInSaleCurrency: p.allocations.reduce((acc, a) => acc.plus(a.amount), new Decimal(0)).toString(),
      paidAt: p.paidAt,
    })),
    refunds: sale.refunds.map((r) => ({
      id: r.id,
      kind: r.kind,
      amount: r.amount.toString(),
      currencyId: r.currencyId,
      method: r.method,
      restock: r.restock,
      reason: r.reason,
      createdAt: r.createdAt,
    })),
    invoices: sale.invoices,
  };
}

async function loadSale(businessId: string, saleId: string) {
  const sale = await prisma.sale.findFirst({ where: { id: saleId, businessId }, include: saleInclude });
  if (!sale) throw Errors.notFound("Venta no encontrada");
  return sale;
}

export async function getSale(ctx: BusinessContext, saleId: string) {
  const sale = await loadSale(ctx.business.id, saleId);
  return serializeSale(sale);
}

export async function listSales(ctx: BusinessContext, rawQuery: unknown) {
  const q = rawQuery as ListSalesQuery; // ya validado por el handler
  const where = {
    businessId: ctx.business.id,
    ...(q.status !== "ALL" ? { status: q.status as "COMPLETED" | "VOIDED" } : {}),
    ...(q.paymentStatus ? { paymentStatus: q.paymentStatus } : {}),
    ...(q.customerId ? { customerId: q.customerId } : {}),
    ...(q.q
      ? {
          OR: [
            { number: { contains: q.q, mode: "insensitive" as const } },
            { customer: { name: { contains: q.q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(q.from || q.to
      ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      include: {
        customer: { select: { name: true } },
        user: { select: { name: true } },
        currency: { select: { symbol: true, decimals: true } },
        invoices: { select: { id: true, type: true, status: true, series: true, number: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  return {
    data: rows.map((s) => ({
      id: s.id,
      number: s.number,
      customerName: s.customer?.name ?? null,
      sellerName: s.user.name,
      currencySymbol: s.currency.symbol,
      total: s.total.toString(),
      totalInPrimary: s.totalInPrimary.toString(),
      paidTotal: s.paidTotal.toString(),
      paymentStatus: s.paymentStatus,
      status: s.status,
      createdAt: s.createdAt,
      invoices: s.invoices,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}

// ─────────────────────── Creación de venta (crítica) ───────────────────────

export interface CreateSaleResult {
  sale: ReturnType<typeof serializeSale>;
  idempotentReplay: boolean;
}

export async function createSale(
  ctx: BusinessContext,
  rawInput: unknown,
  meta: { ip?: string | null; userAgent?: string | null }
): Promise<CreateSaleResult> {
  const input = rawInput as CreateSaleInput;
  const businessId = ctx.business.id;

  // Camino rápido de idempotencia (fuera de transacción).
  if (input.idempotencyKey) {
    const existing = await prisma.sale.findUnique({
      where: { businessId_idempotencyKey: { businessId, idempotencyKey: input.idempotencyKey } },
    });
    if (existing) {
      const full = await loadSale(businessId, existing.id);
      return { sale: serializeSale(full), idempotentReplay: true };
    }
  }

  if (input.customerId) {
    const customer = await prisma.customer.findFirst({
      where: { id: input.customerId, businessId },
      select: { id: true },
    });
    if (!customer) throw Errors.conflict("Cliente inexistente en este negocio");
  }

  const settings = await prisma.businessSettings.findUnique({ where: { businessId } });
  const maxDiscount = settings ? Number(settings.maxDiscountPercent) : 50;
  const defaultTaxRate = settings ? Number(settings.defaultTaxRate) : 0;
  const allowOverPayment = settings?.allowOverPayment ?? false;

  const sale = await prisma.$transaction(async (tx) => {
    // Moneda de venta: habilitada + tasa histórica hacia la moneda principal.
    const saleCur = await resolveSaleCurrency(tx, ctx, input.currencyId);
    const primary = ctx.business.defaultCurrencyId;
    const primaryDecimals = (await tx.currency.findUniqueOrThrow({ where: { id: primary } })).decimals;

    // Productos implicados (fuente de verdad de precios).
    const productIds = input.items.map((i) => i.productId).filter((id): id is string => !!id);
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, businessId },
      include: { tax: true, prices: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    // Tasas necesarias para costos/precios en otras monedas (cache por moneda).
    const rateCache = new Map<string, Decimal>();
    const rateFor = async (currencyId: string) => {
      const cached = rateCache.get(currencyId);
      if (cached) return cached;
      const r = await effectiveRate(tx, businessId, primary, currencyId, primary);
      rateCache.set(currencyId, r);
      return r;
    };
    await rateFor(input.currencyId);

    const lineInputs = [];
    for (const item of input.items) {
      let unitPrice: Decimal;
      let taxRate: Decimal;
      let unitCost: Decimal | null = null;

      if (item.productId) {
        const p = productMap.get(item.productId);
        if (!p) throw Errors.conflict("Producto no encontrado en este negocio");
        if (p.status === "ARCHIVED") throw Errors.conflict(`El producto "${p.name}" está archivado`);

        // Precio autoritativo: precio por moneda → precio base convertido.
        const priceInSale = p.prices.find((pp) => pp.currencyId === input.currencyId);
        if (priceInSale) {
          unitPrice = d(priceInSale.price);
        } else if (p.saleCurrencyId === input.currencyId) {
          unitPrice = d(p.salePrice);
        } else {
          const srcRate = await rateFor(p.saleCurrencyId);
          const priceInPrimary = srcRate.mul(d(p.salePrice));
          unitPrice = round(priceInPrimary.div(saleCur.rate), saleCur.decimals);
        }

        taxRate = p.tax ? d(p.tax.rate) : d(defaultTaxRate);

        if (p.purchasePrice != null && p.purchaseCurrencyId) {
          const purRate = await rateFor(p.purchaseCurrencyId);
          const costInPrimary = purRate.mul(d(p.purchasePrice));
          unitCost = round(costInPrimary.div(saleCur.rate), saleCur.decimals);
        }
      } else {
        // Producto personalizado: precio provisto por el usuario, validado en servidor.
        unitPrice = d(item.unitPrice);
        if (unitPrice.lt(0)) throw Errors.conflict("El precio unitario no puede ser negativo");
        taxRate = d(item.taxRate ?? defaultTaxRate);
      }

      const discountRate = d(item.discountRate);
      if (discountRate.gt(maxDiscount)) {
        throw Errors.conflict(`El descuento máximo permitido es ${maxDiscount}%`);
      }

      lineInputs.push({
        quantity: d(item.quantity).toString(),
        unitPrice: unitPrice.toString(),
        discountRate: discountRate.toString(),
        taxRate: taxRate.toString(),
        unitCost: unitCost?.toString() ?? null,
      });
    }

    const totals = computeSale(lineInputs, saleCur.decimals);

    const { number } = await allocateSequenceNumber(tx, businessId, "SALE", "A");

    // Validación de asignación de pagos (en la moneda de la venta).
    let allocated = new Decimal(0);
    for (const p of input.payments) {
      const payEnabled = await tx.businessCurrency.findFirst({
        where: { businessId, currencyId: p.currencyId, isActive: true },
      });
      if (!payEnabled) throw Errors.conflict(`La moneda de pago ${p.currencyId} no está habilitada`);
      const amount = d(p.amount);
      if (amount.lte(0)) throw Errors.conflict("Los pagos deben ser positivos");
      const payRate = await rateFor(p.currencyId);
      const alloc = paymentAllocationInSaleCurrency(amount, payRate, saleCur.rate, saleCur.decimals);
      allocated = allocated.plus(alloc);
    }
    if (!allowOverPayment && allocated.gt(totals.total)) {
      throw Errors.conflict(
        `El total de pagos (${allocated.toFixed(saleCur.decimals)}) excede el total de la venta (${totals.total.toFixed(saleCur.decimals)})`
      );
    }

    const sale = await tx.sale.create({
      data: {
        businessId,
        number,
        customerId: input.customerId || null,
        userId: ctx.user.id,
        currencyId: input.currencyId,
        exchangeRate: saleCur.rate,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        totalInPrimary: convert(totals.total, saleCur.rate, primaryDecimals),
        paidTotal: allocated,
        paymentStatus: allocated.lte(0) ? "UNPAID" : allocated.gte(totals.total) ? "PAID" : "PARTIAL",
        status: "COMPLETED",
        idempotencyKey: input.idempotencyKey ?? null,
        notes: input.notes || null,
      },
    });

    await tx.saleItem.createMany({
      data: totals.lines.map((line, idx) => ({
        saleId: sale.id,
        productId: input.items[idx]!.productId ?? null,
        name: input.items[idx]!.productId ? productMap.get(input.items[idx]!.productId!)!.name : input.items[idx]!.name!,
        sku: input.items[idx]!.productId ? productMap.get(input.items[idx]!.productId!)!.sku : null,
        unitId: input.items[idx]!.productId ? productMap.get(input.items[idx]!.productId!)!.unitId : null,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountRate: line.discountRate,
        discountAmount: line.discountAmount,
        taxRate: line.taxRate,
        taxAmount: line.taxAmount,
        lineTotal: line.lineTotal,
        unitCost: line.unitCost,
      })),
    });

    // Pagos + asignaciones + conversiones + caja.
    for (const p of input.payments) {
      const payRate = await rateFor(p.currencyId);
      const payDecimals = (await tx.currency.findUniqueOrThrow({ where: { id: p.currencyId } })).decimals;
      const amount = d(p.amount);
      const converted = convert(amount, payRate, primaryDecimals);
      const alloc = paymentAllocationInSaleCurrency(amount, payRate, saleCur.rate, saleCur.decimals);

      const payment = await tx.payment.create({
        data: {
          businessId,
          saleId: sale.id,
          customerId: input.customerId || null,
          amount,
          currencyId: p.currencyId,
          exchangeRate: payRate,
          convertedAmount: converted,
          method: p.method,
          methodLabel: p.methodLabel || null,
          reference: p.reference || null,
          status: "COMPLETED",
          userId: ctx.user.id,
        },
      });
      await tx.paymentAllocation.create({
        data: { paymentId: payment.id, saleId: sale.id, businessId, amount: alloc },
      });
      await tx.currencyConversion.create({
        data: {
          businessId,
          sourceCurrencyId: p.currencyId,
          targetCurrencyId: input.currencyId,
          sourceAmount: amount,
          convertedAmount: alloc,
          rate: crossRate(payRate, saleCur.rate),
          refType: "PAYMENT",
          refId: payment.id,
        },
      });

      if (p.method === "CASH") {
        const openRegister = await tx.cashRegister.findFirst({ where: { businessId, status: "OPEN" } });
        if (openRegister && openRegister.currencyId === p.currencyId) {
          await tx.cashMovement.create({
            data: {
              businessId,
              registerId: openRegister.id,
              type: "IN",
              amount,
              reason: `Venta ${number}`,
              refType: "SALE",
              refId: sale.id,
              userId: ctx.user.id,
            },
          });
        }
      }
    }

    // Conversión histórica de la venta a la moneda principal.
    await tx.currencyConversion.create({
      data: {
        businessId,
        sourceCurrencyId: input.currencyId,
        targetCurrencyId: primary,
        sourceAmount: totals.total,
        convertedAmount: convert(totals.total, saleCur.rate, primaryDecimals),
        rate: saleCur.rate,
        refType: "SALE",
        refId: sale.id,
      },
    });

    // Inventario (bloqueo FOR UPDATE interno).
    await applyStockChanges(
      tx,
      businessId,
      ctx.user.id,
      input.items
        .filter((i) => i.productId)
        .map((i) => ({
          productId: i.productId!,
          delta: d(i.quantity).neg().toString(),
          refType: "SALE" as const,
          refId: sale.id,
        }))
    );

    // Factura (comercial emitida o fiscal en cola).
    if (input.issueInvoice) {
      const customer = input.customerId
        ? await tx.customer.findFirst({ where: { id: input.customerId, businessId } })
        : null;
      await createInvoiceForSale(tx, {
        businessId,
        saleId: sale.id,
        type: input.invoiceType,
        userId: ctx.user.id,
        currencyId: input.currencyId,
        exchangeRate: saleCur.rate,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        customerSnapshot: {
          name: customer?.name ?? "Cliente general",
          taxId: customer?.taxId ?? null,
          email: customer?.email ?? null,
          address: customer?.address ?? null,
        },
        notes: input.notes || null,
        items: totals.lines.map((line, idx) => ({
          description: input.items[idx]!.productId
            ? productMap.get(input.items[idx]!.productId!)!.name
            : input.items[idx]!.name!,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountAmount: line.discountAmount,
          taxRate: line.taxRate,
          taxAmount: line.taxAmount,
          lineTotal: line.lineTotal,
        })),
      });
    }

    await audit(tx, {
      businessId,
      userId: ctx.user.id,
      action: "sale.create",
      entityType: "Sale",
      entityId: sale.id,
      metadata: {
        number,
        total: totals.total.toString(),
        currency: input.currencyId,
        payments: input.payments.length,
        items: input.items.length,
        invoice: input.issueInvoice ? input.invoiceType : null,
      },
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });

    return sale;
  });

  const full = await loadSale(businessId, sale.id);
  return { sale: serializeSale(full), idempotentReplay: false };
}

// ─────────────────────── Anulación ───────────────────────

export async function voidSale(ctx: BusinessContext, saleId: string, rawInput: unknown) {
  const input = rawInput as VoidSaleInput;
  await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, businessId: ctx.business.id },
      include: { items: true, invoices: true, refunds: true, payments: { include: { allocations: true } } },
    });
    if (!sale) throw Errors.notFound("Venta no encontrada");
    if (sale.status === "VOIDED") throw Errors.conflict("La venta ya está anulada");

    const activePayments = sale.payments.filter((p) => p.status === "COMPLETED");
    if (activePayments.length > 0) {
      throw Errors.conflict("La venta tiene pagos registrados: realiza primero la devolución del dinero");
    }
    if (sale.refunds.length > 0) throw Errors.conflict("La venta tiene devoluciones registradas");

    const activeInvoice = sale.invoices.find((i) => !["VOIDED", "CANCELLED"].includes(i.status));
    if (activeInvoice) {
      throw Errors.conflict("Anula primero la factura asociada antes de anular la venta");
    }

    // Reversa de inventario (solo productos con control).
    await applyStockChanges(
      tx,
      ctx.business.id,
      ctx.user.id,
      sale.items
        .filter((i) => i.productId)
        .map((i) => ({
          productId: i.productId!,
          delta: d(i.quantity).toString(),
          refType: "VOID" as const,
          refId: sale.id,
          note: `Anulación de venta ${sale.number}`,
        }))
    );

    await tx.sale.update({
      where: { id: sale.id },
      data: { status: "VOIDED", voidedAt: new Date(), voidedReason: input.reason, voidedById: ctx.user.id },
    });

    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "sale.void",
      entityType: "Sale",
      entityId: sale.id,
      metadata: { number: sale.number, reason: input.reason },
    });
  });
  return { voided: true };
}

// ─────────────────────── Devoluciones ───────────────────────

export async function refundSale(ctx: BusinessContext, saleId: string, rawInput: unknown) {
  const input = rawInput as RefundSaleInput;
  const result = await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, businessId: ctx.business.id },
      include: { items: true, refunds: true },
    });
    if (!sale) throw Errors.notFound("Venta no encontrada");
    if (sale.status === "VOIDED") throw Errors.conflict("No se puede devolver una venta anulada");

    const refundedTotal = sale.refunds.reduce((acc, r) => acc.plus(r.amount), new Decimal(0));
    const paid = d(sale.paidTotal);
    const refundable = paid.minus(refundedTotal);
    if (refundable.lte(0)) throw Errors.conflict("La venta no tiene saldo pagado pendiente de devolución");

    let amount: Decimal;
    if (input.kind === "FULL") {
      amount = refundable;
    } else {
      const cur = await tx.currency.findUniqueOrThrow({ where: { id: sale.currencyId } });
      amount = round(d(input.amount), cur.decimals);
      if (amount.lte(0) || amount.gt(refundable)) {
        throw Errors.conflict(`El importe a devolver debe ser entre 0 y ${refundable.toFixed(cur.decimals)}`);
      }
    }
    }

    const refund = await tx.refund.create({
      data: {
        businessId: ctx.business.id,
        saleId: sale.id,
        kind: input.kind,
        amount,
        currencyId: sale.currencyId,
        method: input.method,
        restock: input.restock,
        reason: input.reason || null,
        userId: ctx.user.id,
      },
    });

    if (input.method === "CASH") {
      const openRegister = await tx.cashRegister.findFirst({ where: { businessId: ctx.business.id, status: "OPEN" } });
      if (openRegister && openRegister.currencyId === sale.currencyId) {
        await tx.cashMovement.create({
          data: {
            businessId: ctx.business.id,
            registerId: openRegister.id,
            type: "OUT",
            amount,
            reason: `Devolución venta ${sale.number}`,
            refType: "REFUND",
            refId: refund.id,
            userId: ctx.user.id,
          },
        });
      }
    }

    // Reingreso a stock solo en devoluciones totales (política v1).
    if (input.restock) {
      if (input.kind !== "FULL") {
        throw Errors.conflict("El reingreso a inventario solo está disponible en devoluciones totales");
      }
      await applyStockChanges(
        tx,
        ctx.business.id,
        ctx.user.id,
        sale.items
          .filter((i) => i.productId)
          .map((i) => ({
            productId: i.productId!,
            delta: d(i.quantity).toString(),
            refType: "RETURN" as const,
            refId: refund.id,
            note: `Devolución de venta ${sale.number}`,
          }))
      );
    }

    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "sale.refund",
      entityType: "Sale",
      entityId: sale.id,
      metadata: { refundId: refund.id, kind: input.kind, amount: amount.toString(), restock: input.restock },
    });

    return { refundId: refund.id, amount: amount.toString(), currencyId: sale.currencyId };
  });
  return result;
}
