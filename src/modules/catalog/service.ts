import { prisma } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { d, Decimal } from "@/lib/money";
import { audit } from "@/lib/audit";
import type { BusinessContext } from "@/lib/business-context";
import { round } from "@/lib/money";
import {
  createProductSchema,
  updateProductSchema,
  createCategorySchema,
  updateCategorySchema,
  type CreateProductInput,
  type UpdateProductInput,
  type CreateCategoryInput,
  type UpdateCategoryInput,
} from "./schemas";
import { listProductsQuerySchema } from "./schemas";

// ─────────────────────────── Productos ───────────────────────────

async function assertCurrencyEnabled(ctx: BusinessContext, code: string) {
  const bc = await prisma.businessCurrency.findFirst({
    where: { businessId: ctx.business.id, currencyId: code, isActive: true },
  });
  if (!bc) throw Errors.conflict(`La moneda ${code} no está habilitada en este negocio`);
}

export async function listProducts(ctx: BusinessContext, rawQuery: unknown) {
  const q = listProductsQuerySchema.parse(rawQuery);
  const where = {
    businessId: ctx.business.id,
    ...(q.status !== "ALL" ? { status: q.status as "ACTIVE" | "INACTIVE" | "ARCHIVED" } : {}),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.q
      ? {
          OR: [
            { name: { contains: q.q, mode: "insensitive" as const } },
            { sku: { contains: q.q, mode: "insensitive" as const } },
            { barcode: { contains: q.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: {
        category: { select: { id: true, name: true, color: true } },
        unit: true,
        inventory: { select: { quantity: true, lowStockThreshold: true } },
        prices: true,
        tax: { select: { rate: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  return {
    data: items.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      sku: p.sku,
      barcode: p.barcode,
      categoryId: p.categoryId,
      category: p.category,
      unit: { id: p.unit.id, name: p.unit.name, symbol: p.unit.symbol },
      imageUrl: p.imageUrl,
      purchasePrice: p.purchasePrice?.toString() ?? null,
      purchaseCurrencyId: p.purchaseCurrencyId,
      salePrice: p.salePrice.toString(),
      saleCurrencyId: p.saleCurrencyId,
      taxRate: p.tax?.rate.toString() ?? "0",
      status: p.status,
      trackInventory: p.trackInventory,
      stock: p.inventory ? p.inventory.quantity.toString() : null,
      lowStockThreshold: p.inventory ? p.inventory.lowStockThreshold.toString() : null,
      prices: p.prices.map((pp) => ({ currencyId: pp.currencyId, price: pp.price.toString() })),
      createdAt: p.createdAt,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}

export async function getProduct(ctx: BusinessContext, productId: string) {
  const p = await prisma.product.findFirst({
    where: { id: productId, businessId: ctx.business.id },
    include: {
      category: true,
      unit: true,
      inventory: true,
      prices: true,
      tax: true,
      variants: true,
    },
  });
  if (!p) throw Errors.notFound("Producto no encontrado");
  return {
    ...p,
    salePrice: p.salePrice.toString(),
    purchasePrice: p.purchasePrice?.toString() ?? null,
    inventory: p.inventory
      ? { ...p.inventory, quantity: p.inventory.quantity.toString(), lowStockThreshold: p.inventory.lowStockThreshold.toString() }
      : null,
    prices: p.prices.map((pp) => ({ currencyId: pp.currencyId, price: pp.price.toString() })),
  };
}

async function assertUniqueSkuBarcode(ctx: BusinessContext, sku?: string | null, barcode?: string | null, excludeId?: string) {
  if (sku) {
    const dup = await prisma.product.findFirst({
      where: { businessId: ctx.business.id, sku, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    });
    if (dup) throw Errors.conflict(`El SKU "${sku}" ya existe en este negocio`);
  }
  if (barcode) {
    const dup = await prisma.product.findFirst({
      where: { businessId: ctx.business.id, barcode, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    });
    if (dup) throw Errors.conflict(`El código de barras "${barcode}" ya existe en este negocio`);
  }
}

export async function createProduct(ctx: BusinessContext, rawInput: unknown) {
  const input = createProductSchema.parse(rawInput);
  await assertCurrencyEnabled(ctx, input.saleCurrencyId);
  if (input.purchaseCurrencyId) await assertCurrencyEnabled(ctx, input.purchaseCurrencyId);
  await assertUniqueSkuBarcode(ctx, input.sku || null, input.barcode || null);

  if (input.categoryId) {
    const cat = await prisma.category.findFirst({ where: { id: input.categoryId, businessId: ctx.business.id } });
    if (!cat) throw Errors.conflict("Categoría inexistente en este negocio");
  }

  const created = await prisma.$transaction(async (tx) => {
    // Tax opcional: buscar por tasa en el negocio; si no existe y >0, crearlo.
    let taxId: string | null = null;
    const taxRate = input.taxRate == null || input.taxRate === "" ? null : d(input.taxRate as number | string);
    if (taxRate && taxRate.gt(0)) {
      const rateValue = round(taxRate, 2);
      const existing = await tx.tax.findFirst({
        where: { businessId: ctx.business.id, rate: rateValue },
      });
      taxId = existing
        ? existing.id
        : (
            await tx.tax.create({
              data: { businessId: ctx.business.id, name: `Impuesto ${rateValue.toFixed(2)}%`, rate: rateValue },
            })
          ).id;
    }

    const product = await tx.product.create({
      data: {
        businessId: ctx.business.id,
        name: input.name,
        description: input.description || null,
        sku: input.sku || null,
        barcode: input.barcode || null,
        categoryId: input.categoryId || null,
        unitId: input.unitId,
        imageUrl: input.imageUrl || null,
        purchasePrice: input.purchasePrice == null || input.purchasePrice === "" ? null : d(input.purchasePrice as number | string),
        purchaseCurrencyId: input.purchaseCurrencyId || null,
        salePrice: d(input.salePrice as number | string),
        saleCurrencyId: input.saleCurrencyId,
        taxId,
        status: input.status,
        trackInventory: input.trackInventory,
        prices: input.prices?.length
          ? {
              create: input.prices.map((pp) => ({
                currencyId: pp.currencyId,
                price: d(pp.price as number | string),
              })),
            }
          : undefined,
      },
    });

    if (product.trackInventory) {
      const qty = round(d(input.initialStock as number | string | null | undefined ?? 0), 4);
      const threshold = round(d(input.lowStockThreshold as number | string | null | undefined ?? 5), 4);
      const inventory = await tx.inventory.create({
        data: { businessId: ctx.business.id, productId: product.id, quantity: qty, lowStockThreshold: threshold },
      });
      await tx.inventoryMovement.create({
        data: {
          businessId: ctx.business.id,
          inventoryId: inventory.id,
          type: "IN",
          refType: "OPENING",
          quantity: qty,
          balanceAfter: qty,
          note: "Stock inicial",
          userId: ctx.user.id,
        },
      });
    }

    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "product.create",
      entityType: "Product",
      entityId: product.id,
      metadata: { name: input.name },
    });
    return product;
  });

  return { id: created.id, name: created.name };
}

export async function updateProduct(ctx: BusinessContext, productId: string, rawInput: unknown) {
  const input = updateProductSchema.parse(rawInput);
  const existing = await prisma.product.findFirst({ where: { id: productId, businessId: ctx.business.id } });
  if (!existing) throw Errors.notFound("Producto no encontrado");

  await assertUniqueSkuBarcode(ctx, input.sku ?? null, input.barcode ?? null, productId);

  const updated = await prisma.$transaction(async (tx) => {
    let taxId: string | null | undefined = undefined;
    if (input.taxRate !== undefined) {
      const taxRate = input.taxRate === null || input.taxRate === "" ? null : d(input.taxRate as number | string);
      if (taxRate && taxRate.gt(0)) {
        const rateValue = round(taxRate, 2);
        const existingTax = await tx.tax.findFirst({ where: { businessId: ctx.business.id, rate: rateValue } });
        if (existingTax) {
          taxId = existingTax.id;
        } else {
          const createdTax = await tx.tax.create({
            data: { businessId: ctx.business.id, name: `Impuesto ${rateValue.toFixed(2)}%`, rate: rateValue },
          });
          taxId = createdTax.id;
        }
      } else if (taxRate === null) {
        taxId = null;
      }
    }

    const product = await tx.product.update({
      where: { id: productId },
      data: {
        name: input.name,
        description: input.description === undefined ? undefined : input.description || null,
        sku: input.sku === undefined ? undefined : input.sku || null,
        barcode: input.barcode === undefined ? undefined : input.barcode || null,
        categoryId: input.categoryId === undefined ? undefined : input.categoryId || null,
        unitId: input.unitId,
        imageUrl: input.imageUrl === undefined ? undefined : input.imageUrl || null,
        purchasePrice:
          input.purchasePrice === undefined
            ? undefined
            : input.purchasePrice === null || input.purchasePrice === ""
              ? null
              : d(input.purchasePrice as number | string),
        purchaseCurrencyId: input.purchaseCurrencyId === undefined ? undefined : input.purchaseCurrencyId || null,
        salePrice: input.salePrice === undefined ? undefined : d(input.salePrice as number | string),
        saleCurrencyId: input.saleCurrencyId,
        taxId,
        trackInventory: input.trackInventory,
        status: input.status,
      },
    });

    if (input.lowStockThreshold !== undefined && product.trackInventory) {
      const threshold = round(d(input.lowStockThreshold as number | string | null ?? 5), 4);
      await tx.inventory.updateMany({ where: { productId }, data: { lowStockThreshold: threshold } });
    }

    if (input.prices) {
      for (const pp of input.prices) {
        const price = d(pp.price as number | string);
        await tx.productPrice.upsert({
          where: { productId_currencyId: { productId, currencyId: pp.currencyId } },
          create: { productId, currencyId: pp.currencyId, price },
          update: { price },
        });
      }
    }

    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "product.update",
      entityType: "Product",
      entityId: productId,
      metadata: { fields: Object.keys(input) },
    });
    return product;
  });

  return { id: updated.id, name: updated.name };
}

// ─────────────────────────── Categorías ───────────────────────────

export async function listCategories(ctx: BusinessContext) {
  const rows = await prisma.category.findMany({
    where: { businessId: ctx.business.id },
    include: { _count: { select: { products: true } } },
    orderBy: { name: "asc" },
  });
  return rows.map((c) => ({ id: c.id, name: c.name, color: c.color, parentId: c.parentId, productCount: c._count.products }));
}

export async function createCategory(ctx: BusinessContext, rawInput: unknown) {
  const input = createCategorySchema.parse(rawInput);
  const dup = await prisma.category.findFirst({ where: { businessId: ctx.business.id, name: input.name } });
  if (dup) throw Errors.conflict("Ya existe una categoría con ese nombre");
  const created = await prisma.category.create({
    data: {
      businessId: ctx.business.id,
      name: input.name,
      color: input.color || null,
      parentId: input.parentId || null,
    },
  });
  return { id: created.id, name: created.name };
}

export async function updateCategory(ctx: BusinessContext, categoryId: string, rawInput: unknown) {
  const input = updateCategorySchema.parse(rawInput);
  const existing = await prisma.category.findFirst({ where: { id: categoryId, businessId: ctx.business.id } });
  if (!existing) throw Errors.notFound("Categoría no encontrada");
  const updated = await prisma.category.update({
    where: { id: categoryId },
    data: { name: input.name, color: input.color === undefined ? undefined : input.color || null },
  });
  return { id: updated.id, name: updated.name };
}

export async function deleteCategory(ctx: BusinessContext, categoryId: string) {
  const existing = await prisma.category.findFirst({
    where: { id: categoryId, businessId: ctx.business.id },
    include: { _count: { select: { products: true } } },
  });
  if (!existing) throw Errors.notFound("Categoría no encontrada");
  if (existing._count.products > 0) throw Errors.conflict("No se puede eliminar: tiene productos asociados");
  await prisma.category.delete({ where: { id: categoryId } });
  return { deleted: true };
}

// ─────────────────────────── Unidades ───────────────────────────

export async function listUnits() {
  const units = await prisma.unitOfMeasure.findMany({ orderBy: { name: "asc" } });
  return units.map((u) => ({ id: u.id, key: u.key, name: u.name, symbol: u.symbol }));
}

export type { Decimal };
