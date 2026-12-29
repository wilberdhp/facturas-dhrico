import { z } from "zod";

// Importes aceptados como número o string decimal (se normalizan con Decimal en el servicio).
const money = z.union([z.number(), z.string()]);

export const saleItemInputSchema = z.object({
  productId: z.string().trim().min(1).optional().nullable(),
  name: z.string().trim().min(1).max(300).optional(),
  quantity: money,
  unitPrice: money.optional(), // solo para productos personalizados (sin productId)
  discountRate: z.union([z.number().min(0).max(100), z.string().regex(/^\d*\.?\d+$/)]).default(0),
  taxRate: z.union([z.number().min(0).max(100), z.string().regex(/^\d*\.?\d+$/)]).optional(),
});

export const paymentInputSchema = z.object({
  method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE", "OTHER"]),
  amount: money,
  currencyId: z.string().trim().min(3).max(3).toUpperCase(),
  reference: z.string().trim().max(200).optional(),
  methodLabel: z.string().trim().max(100).optional(),
});

export const createSaleSchema = z
  .object({
    items: z.array(saleItemInputSchema).min(1).max(300),
    customerId: z.string().trim().min(1).optional().nullable(),
    currencyId: z.string().trim().min(3).max(3).toUpperCase(),
    payments: z.array(paymentInputSchema).max(20).default([]),
    notes: z.string().trim().max(2000).optional(),
    issueInvoice: z.boolean().default(false),
    invoiceType: z.enum(["COMMERCIAL", "FISCAL"]).default("COMMERCIAL"),
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
  })
  .refine(
    (v) => v.items.every((i) => (i.productId ? true : !!i.name && i.unitPrice !== undefined)),
    { message: "Los productos personalizados requieren nombre y precio unitario" }
  );

export const voidSaleSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const refundSaleSchema = z
  .object({
    kind: z.enum(["FULL", "PARTIAL"]),
    amount: money.optional(),
    method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE", "OTHER"]).default("CASH"),
    restock: z.boolean().default(false),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.kind === "FULL" || (v.amount !== undefined && Number(v.amount) > 0), {
    message: "La devolución parcial requiere un importe positivo",
  });

export const listSalesQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  customerId: z.string().trim().max(40).optional(),
  status: z.enum(["COMPLETED", "VOIDED", "ALL"]).default("COMPLETED"),
  paymentStatus: z.enum(["UNPAID", "PARTIAL", "PAID"]).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type SaleItemInput = z.infer<typeof saleItemInputSchema>;
export type PaymentInput = z.infer<typeof paymentInputSchema>;
export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type VoidSaleInput = z.infer<typeof voidSaleSchema>;
export type RefundSaleInput = z.infer<typeof refundSaleSchema>;
export type ListSalesQuery = z.infer<typeof listSalesQuerySchema>;
