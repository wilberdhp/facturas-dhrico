import { z } from "zod";
import { prisma, type PrismaTxOr } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { Decimal, d } from "@/lib/money";
import { audit } from "@/lib/audit";
import type { BusinessContext } from "@/lib/business-context";

// ─────────────────────────── Esquemas ───────────────────────────

export const setExchangeRateSchema = z
  .object({
    baseCurrencyId: z.string().trim().min(3).max(3).toUpperCase(),
    quoteCurrencyId: z.string().trim().min(3).max(3).toUpperCase(),
    rate: z.union([z.number().positive(), z.string().regex(/^\d*\.?\d+$/)]),
    validFrom: z.string().datetime().optional(),
  })
  .refine((v) => v.baseCurrencyId !== v.quoteCurrencyId, {
    message: "La base y la cotización deben ser monedas distintas",
  });

export type SetExchangeRateInput = z.infer<typeof setExchangeRateSchema>;

// ─────────────────────────── Consultas ───────────────────────────

/** Catálogo global + monedas habilitadas del negocio + tasas vigentes. */
export async function listCurrencies(ctx: BusinessContext) {
  const [catalog, enabled, rates] = await Promise.all([
    prisma.currency.findMany({ orderBy: { id: "asc" } }),
    prisma.businessCurrency.findMany({
      where: { businessId: ctx.business.id, isActive: true },
      orderBy: { isPrimary: "desc" },
      include: { currency: true },
    }),
    prisma.exchangeRate.findMany({
      where: { businessId: ctx.business.id, validFrom: { lte: new Date() } },
      orderBy: [{ baseCurrencyId: "asc" }, { quoteCurrencyId: "asc" }, { validFrom: "desc" }],
      take: 200,
    }),
  ]);

  const latest = new Map<string, (typeof rates)[number]>();
  for (const r of rates) {
    const key = `${r.baseCurrencyId}->${r.quoteCurrencyId}`;
    if (!latest.has(key)) latest.set(key, r);
  }

  return {
    catalog: catalog.map((c) => ({ code: c.id, name: c.name, symbol: c.symbol, decimals: c.decimals })),
    enabled: enabled.map((bc) => ({
      code: bc.currencyId,
      name: bc.currency.name,
      symbol: bc.currency.symbol,
      decimals: bc.currency.decimals,
      isPrimary: bc.isPrimary,
    })),
    rates: [...latest.values()].map((r) => ({
      baseCurrencyId: r.baseCurrencyId,
      quoteCurrencyId: r.quoteCurrencyId,
      rate: r.rate.toString(),
      source: r.source,
      validFrom: r.validFrom.toISOString(),
    })),
  };
}

/**
 * Tasa efectiva from→to con la semántica: 1 unidad de from = resultado unidades de to.
 * Resolución: directa → inversa → cruzada vía la moneda principal del negocio.
 * Debe llamarse con un cliente/tx de Prisma (compatible con transacciones).
 */
export async function effectiveRate(
  db: PrismaTxOr,
  businessId: string,
  primaryCurrencyId: string,
  fromId: string,
  toId: string
): Promise<Decimal> {
  if (fromId === toId) return new Decimal(1);

  const direct = await db.exchangeRate.findFirst({
    where: { businessId, baseCurrencyId: fromId, quoteCurrencyId: toId, validFrom: { lte: new Date() } },
    orderBy: { validFrom: "desc" },
  });
  if (direct) return d(direct.rate);

  const inverse = await db.exchangeRate.findFirst({
    where: { businessId, baseCurrencyId: toId, quoteCurrencyId: fromId, validFrom: { lte: new Date() } },
    orderBy: { validFrom: "desc" },
  });
  if (inverse) {
    const r = d(inverse.rate);
    if (r.isZero()) throw Errors.conflict("Tasa de cambio inválida (cero)");
    return new Decimal(1).div(r);
  }

  // Cruce vía moneda principal: rate(from→P) / rate(to→P)
  if (primaryCurrencyId !== fromId && primaryCurrencyId !== toId) {
    const leg = async (a: string, b: string) => {
      if (a === b) return new Decimal(1);
      const dir = await db.exchangeRate.findFirst({
        where: { businessId, baseCurrencyId: a, quoteCurrencyId: b, validFrom: { lte: new Date() } },
        orderBy: { validFrom: "desc" },
      });
      if (dir) return d(dir.rate);
      const inv = await db.exchangeRate.findFirst({
        where: { businessId, baseCurrencyId: b, quoteCurrencyId: a, validFrom: { lte: new Date() } },
        orderBy: { validFrom: "desc" },
      });
      if (!inv) throw Errors.conflict(`No hay tipo de cambio configurado para ${a}→${b}`);
      const r = d(inv.rate);
      if (r.isZero()) throw Errors.conflict("Tasa de cambio inválida (cero)");
      return new Decimal(1).div(r);
    };
    const fromToPrimary = await leg(fromId, primaryCurrencyId);
    const toToPrimary = await leg(toId, primaryCurrencyId);
    if (toToPrimary.isZero()) throw Errors.conflict("Tasa de cambio inválida (cero)");
    return fromToPrimary.div(toToPrimary);
  }

  throw Errors.conflict(`No hay tipo de cambio configurado para ${fromId}→${toId}. Configúralo en Monedas.`);
}

/** Resuelve tasa y precisión para la moneda de una venta (histórico inmutable). */
export async function resolveSaleCurrency(
  db: PrismaTxOr,
  ctx: { business: { id: string; defaultCurrencyId: string } },
  currencyId: string
): Promise<{ currencyId: string; rate: Decimal; decimals: number }> {
  const enabled = await db.businessCurrency.findFirst({
    where: { businessId: ctx.business.id, currencyId, isActive: true },
    include: { currency: true },
  });
  if (!enabled) throw Errors.conflict(`La moneda ${currencyId} no está habilitada para este negocio`);

  const rate = await effectiveRate(db, ctx.business.id, ctx.business.defaultCurrencyId, currencyId, ctx.business.defaultCurrencyId);
  return { currencyId, rate, decimals: enabled.currency.decimals };
}

// ─────────────────────────── Mutaciones ───────────────────────────

export async function setExchangeRate(ctx: BusinessContext, input: SetExchangeRateInput) {
  const enabled = await prisma.businessCurrency.findMany({
    where: { businessId: ctx.business.id, isActive: true },
    select: { currencyId: true },
  });
  const codes = new Set(enabled.map((e) => e.currencyId));
  if (!codes.has(input.baseCurrencyId) || !codes.has(input.quoteCurrencyId)) {
    throw Errors.conflict("Ambas monedas deben estar habilitadas en el negocio");
  }

  const rate = d(input.rate);
  if (rate.lte(0)) throw Errors.conflict("La tasa debe ser positiva");

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.exchangeRate.create({
      data: {
        businessId: ctx.business.id,
        baseCurrencyId: input.baseCurrencyId,
        quoteCurrencyId: input.quoteCurrencyId,
        rate,
        source: "MANUAL",
        validFrom: input.validFrom ? new Date(input.validFrom) : new Date(),
        userId: ctx.user.id,
      },
    });
    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "exchangeRate.create",
      entityType: "ExchangeRate",
      entityId: row.id,
      metadata: { base: input.baseCurrencyId, quote: input.quoteCurrencyId, rate: rate.toString() },
    });
    return row;
  });

  return {
    id: created.id,
    baseCurrencyId: created.baseCurrencyId,
    quoteCurrencyId: created.quoteCurrencyId,
    rate: created.rate.toString(),
    validFrom: created.validFrom.toISOString(),
  };
}
