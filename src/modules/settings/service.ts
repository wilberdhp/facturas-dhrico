import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { audit } from "@/lib/audit";
import type { BusinessContext } from "@/lib/business-context";

export const updateSettingsSchema = z.object({
  timezone: z.string().trim().max(60).optional(),
  locale: z.string().trim().max(10).optional(),
  invoiceFooter: z.string().trim().max(500).optional().nullable(),
  receiptFooter: z.string().trim().max(500).optional().nullable(),
  allowNegativeStock: z.boolean().optional(),
  allowOverPayment: z.boolean().optional(),
  maxDiscountPercent: z.union([z.number().min(0).max(100), z.string().regex(/^\d*\.?\d+$/)]).optional(),
  defaultTaxRate: z.union([z.number().min(0).max(100), z.string().regex(/^\d*\.?\d+$/)]).optional(),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

export async function getSettings(ctx: BusinessContext) {
  const [business, settings, sequences, taxes, currencies] = await Promise.all([
    prisma.business.findUniqueOrThrow({ where: { id: ctx.business.id } }),
    prisma.businessSettings.findUnique({ where: { businessId: ctx.business.id } }),
    prisma.documentSequence.findMany({ where: { businessId: ctx.business.id } }),
    prisma.tax.findMany({ where: { businessId: ctx.business.id, isActive: true } }),
    prisma.businessCurrency.findMany({
      where: { businessId: ctx.business.id },
      include: { currency: true },
      orderBy: { isPrimary: "desc" },
    }),
  ]);

  return {
    business: {
      id: business.id,
      name: business.name,
      slug: business.slug,
      legalName: business.legalName,
      taxId: business.taxId,
      email: business.email,
      phone: business.phone,
      address: business.address,
      country: business.country,
      logoUrl: business.logoUrl,
    },
    settings: settings
      ? {
          timezone: settings.timezone,
          locale: settings.locale,
          invoiceFooter: settings.invoiceFooter,
          receiptFooter: settings.receiptFooter,
          allowNegativeStock: settings.allowNegativeStock,
          allowOverPayment: settings.allowOverPayment,
          maxDiscountPercent: settings.maxDiscountPercent.toString(),
          defaultTaxRate: settings.defaultTaxRate.toString(),
        }
      : null,
    sequences: sequences.map((s) => ({
      type: s.type,
      series: s.series,
      prefix: s.prefix,
      nextNumber: s.nextNumber,
      padding: s.padding,
      includeYear: s.includeYear,
    })),
    taxes: taxes.map((t) => ({ id: t.id, name: t.name, rate: t.rate.toString() })),
    currencies: currencies.map((bc) => ({
      code: bc.currencyId,
      name: bc.currency.name,
      symbol: bc.currency.symbol,
      decimals: bc.currency.decimals,
      isPrimary: bc.isPrimary,
      isActive: bc.isActive,
    })),
  };
}

export async function updateSettings(ctx: BusinessContext, input: UpdateSettingsInput) {
  const data = {
    timezone: input.timezone,
    locale: input.locale,
    invoiceFooter: input.invoiceFooter === undefined ? undefined : input.invoiceFooter || null,
    receiptFooter: input.receiptFooter === undefined ? undefined : input.receiptFooter || null,
    allowNegativeStock: input.allowNegativeStock,
    allowOverPayment: input.allowOverPayment,
    maxDiscountPercent: input.maxDiscountPercent === undefined ? undefined : String(input.maxDiscountPercent),
    defaultTaxRate: input.defaultTaxRate === undefined ? undefined : String(input.defaultTaxRate),
  };

  const settings = await prisma.businessSettings.upsert({
    where: { businessId: ctx.business.id },
    create: { businessId: ctx.business.id, ...data },
    update: data,
  });

  await audit(prisma, {
    businessId: ctx.business.id,
    userId: ctx.user.id,
    action: "settings.update",
    entityType: "BusinessSettings",
    entityId: settings.id,
    metadata: { fields: Object.keys(input) },
  });

  return {
    timezone: settings.timezone,
    locale: settings.locale,
    allowNegativeStock: settings.allowNegativeStock,
    allowOverPayment: settings.allowOverPayment,
    maxDiscountPercent: settings.maxDiscountPercent.toString(),
    defaultTaxRate: settings.defaultTaxRate.toString(),
  };
}

export async function toggleBusinessCurrency(ctx: BusinessContext, code: string, isActive: boolean) {
  const business = await prisma.business.findUniqueOrThrow({ where: { id: ctx.business.id } });
  if (code === business.defaultCurrencyId && !isActive) {
    throw Errors.conflict("No se puede desactivar la moneda principal");
  }
  const bc = await prisma.businessCurrency.update({
    where: { businessId_currencyId: { businessId: ctx.business.id, currencyId: code } },
    data: { isActive },
  });
  return { code: bc.currencyId, isActive: bc.isActive };
}
