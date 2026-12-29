import { z } from "zod";

const money = z.union([z.number(), z.string()]);

export const productPriceInputSchema = z.object({
  currencyId: z.string().trim().min(3).max(3).toUpperCase(),
  price: money,
});

export const createProductSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  barcode: z.string().trim().max(60).optional().nullable(),
  categoryId: z.string().trim().optional().nullable(),
  unitId: z.string().trim().min(1),
  imageUrl: z.string().trim().url().max(500).optional().nullable(),
  purchasePrice: money.optional().nullable(),
  purchaseCurrencyId: z.string().trim().min(3).max(3).toUpperCase().optional().nullable(),
  salePrice: money,
  saleCurrencyId: z.string().trim().min(3).max(3).toUpperCase(),
  taxRate: z.union([z.number().min(0).max(100), z.string()]).optional().nullable(),
  trackInventory: z.boolean().default(true),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  initialStock: money.optional().nullable(),
  lowStockThreshold: money.optional().nullable(),
  prices: z.array(productPriceInputSchema).max(20).optional(),
});

export const updateProductSchema = createProductSchema
  .partial()
  .omit({ initialStock: true })
  .extend({
    status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional(),
    lowStockThreshold: money.optional().nullable(),
  });

export const listProductsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  categoryId: z.string().trim().max(40).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED", "ALL"]).default("ACTIVE"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  color: z.string().trim().max(20).optional().nullable(),
  parentId: z.string().trim().optional().nullable(),
});

export const updateCategorySchema = createCategorySchema.partial();

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
