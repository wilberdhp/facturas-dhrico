import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma, type PrismaTx } from "@/lib/prisma";
import { Errors } from "@/lib/api";
import { d, round } from "@/lib/money";
import { audit } from "@/lib/audit";
import type { BusinessContext } from "@/lib/business-context";
import type { InventoryRefType } from "@prisma/client";

// ─────────────────────────── Esquemas ───────────────────────────

export const adjustInventorySchema = z.object({
  productId: z.string().trim().min(1),
  quantityDelta: z.union([z.number(), z.string()]),
  reason: z.string().trim().min(3).max(300),
});

export const listMovementsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  productId: z.string().trim().max(40).optional(),
  type: z.enum(["IN", "OUT", "ADJUSTMENT"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdjustInventoryInput = z.infer<typeof adjustInventorySchema>;

// ─────────────────────────── Núcleo ───────────────────────────

export interface StockChange {
  productId: string;
  delta: string; // + entra, − sale (negativo)
  refType: InventoryRefType;
  refId?: string | null;
  unitCost?: string | null;
  note?: string | null;
}

/**
 * Aplica cambios de stock dentro de una transacción con bloqueo de filas
 * (SELECT … FOR UPDATE) para garantizar consistencia bajo concurrencia.
 * Respeta allowNegativeStock de la configuración del negocio.
 */
export async function applyStockChanges(
  tx: PrismaTx,
  businessId: string,
  userId: string,
  changes: StockChange[]
): Promise<void> {
  const effective = changes.filter((c) => d(c.delta).abs().gt(0));
  if (effective.length === 0) return;

  const settings = await tx.businessSettings.findUnique({ where: { businessId } });
  const allowNegative = settings?.allowNegativeStock ?? false;

  const productIds = [...new Set(effective.map((c) => c.productId))];
  // Bloqueo pesimista de las filas de inventario implicadas.
  const inventories = await tx.$queryRaw<{ id: string; "productId": string; quantity: string }[]>`
    SELECT id, "productId", quantity::text AS quantity
    FROM "Inventory"
    WHERE "businessId" = ${businessId} AND "productId" IN (${Prisma.join(productIds)})
    FOR UPDATE
  `;
  const byProduct = new Map(inventories.map((i) => [i.productId, i]));
  const missing = productIds.filter((pid) => !byProduct.has(pid));
  if (missing.length) {
    const rows = await tx.inventory.findMany({ where: { businessId, productId: { in: missing } } });
    for (const r of rows) byProduct.set(r.productId, { id: r.id, productId: r.productId, quantity: r.quantity.toString() });
  }

  const productRows = await tx.product.findMany({
    where: { id: { in: productIds }, businessId },
    select: { id: true, name: true, trackInventory: true },
  });
  const productById = new Map(productRows.map((p) => [p.id, p]));

  for (const change of effective) {
    const product = productById.get(change.productId);
    if (!product || !product.trackInventory) continue; // venta sin control de existencias

    const inv = byProduct.get(change.productId);
    if (!inv) throw Errors.conflict(`El producto "${product.name}" no tiene inventario inicializado`);

    const delta = d(change.delta);
    const current = d(inv.quantity);
    const newQty = current.plus(delta);

    if (newQty.lt(0) && !allowNegative) {
      throw Errors.conflict(`Stock insuficiente para "${product.name}" (disponible: ${current.toFixed(2)})`);
    }

    const finalQty = round(newQty, 4);
    await tx.inventory.update({ where: { id: inv.id }, data: { quantity: finalQty } });
    await tx.inventoryMovement.create({
      data: {
        businessId,
        inventoryId: inv.id,
        type: delta.gt(0) ? "IN" : "OUT",
        refType: change.refType,
        refId: change.refId ?? null,
        quantity: delta.abs(),
        balanceAfter: finalQty,
        unitCost: change.unitCost == null ? null : d(change.unitCost),
        note: change.note ?? null,
        userId,
      },
    });
  }
}

// ─────────────────────────── Consultas ───────────────────────────

export async function listInventory(ctx: BusinessContext, opts: { q?: string; lowStock?: boolean; page: number; pageSize: number }) {
  const productWhere = {
    businessId: ctx.business.id,
    ...(opts.q
      ? {
          OR: [
            { name: { contains: opts.q, mode: "insensitive" as const } },
            { sku: { contains: opts.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.inventory.count({ where: { businessId: ctx.business.id, product: productWhere } }),
    prisma.inventory.findMany({
      where: { businessId: ctx.business.id, product: productWhere },
      include: { product: { include: { unit: true } } },
      orderBy: { updatedAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);

  let items = rows.map((inv) => ({
    productId: inv.productId,
    name: inv.product.name,
    sku: inv.product.sku,
    unit: inv.product.unit.symbol,
    quantity: inv.quantity.toString(),
    lowStockThreshold: inv.lowStockThreshold.toString(),
    isLow: inv.quantity.lte(inv.lowStockThreshold),
    updatedAt: inv.updatedAt,
  }));

  if (opts.lowStock) items = items.filter((i) => i.isLow);

  return { data: items, meta: { page: opts.page, pageSize: opts.pageSize, total } };
}

export async function listMovements(ctx: BusinessContext, rawQuery: unknown) {
  const q = listMovementsQuerySchema.parse(rawQuery);
  const where = {
    businessId: ctx.business.id,
    ...(q.productId ? { inventory: { productId: q.productId } } : {}),
    ...(q.type ? { type: q.type } : {}),
    ...(q.q ? { note: { contains: q.q, mode: "insensitive" as const } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.inventoryMovement.count({ where }),
    prisma.inventoryMovement.findMany({
      where,
      include: { inventory: { include: { product: { select: { name: true, sku: true } } } }, user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  return {
    data: rows.map((m) => ({
      id: m.id,
      productName: m.inventory.product.name,
      sku: m.inventory.product.sku,
      type: m.type,
      refType: m.refType,
      refId: m.refId,
      quantity: m.quantity.toString(),
      balanceAfter: m.balanceAfter.toString(),
      note: m.note,
      userName: m.user?.name ?? null,
      createdAt: m.createdAt,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}

// ─────────────────────────── Mutaciones ───────────────────────────

export async function adjustInventory(ctx: BusinessContext, rawInput: unknown) {
  const input = adjustInventorySchema.parse(rawInput);
  const delta = d(input.quantityDelta);
  if (delta.isZero()) throw Errors.conflict("El ajuste no puede ser cero");

  const product = await prisma.product.findFirst({
    where: { id: input.productId, businessId: ctx.business.id },
    include: { inventory: true },
  });
  if (!product) throw Errors.notFound("Producto no encontrado");
  if (!product.trackInventory) throw Errors.conflict("El producto no tiene control de inventario");
  if (!product.inventory) throw Errors.conflict("El producto no tiene inventario inicializado");

  await prisma.$transaction(async (tx) => {
    await applyStockChanges(tx, ctx.business.id, ctx.user.id, [
      { productId: product.id, delta: delta.toString(), refType: "ADJUSTMENT", note: input.reason },
    ]);
    const inv = await tx.inventory.findUnique({ where: { id: product.inventory!.id } });
    const movement = await tx.inventoryMovement.findFirst({
      where: { inventoryId: product.inventory!.id, refType: "ADJUSTMENT", note: input.reason },
      orderBy: { createdAt: "desc" },
    });
    await tx.stockAdjustment.create({
      data: {
        businessId: ctx.business.id,
        inventoryId: product.inventory!.id,
        quantityDelta: delta,
        reason: input.reason,
        movementId: movement?.id ?? null,
        userId: ctx.user.id,
      },
    });
    await audit(tx, {
      businessId: ctx.business.id,
      userId: ctx.user.id,
      action: "inventory.adjust",
      entityType: "Inventory",
      entityId: product.inventory!.id,
      metadata: { product: product.name, delta: delta.toString(), newQty: inv?.quantity.toString(), reason: input.reason },
    });
  });

  return { adjusted: true, productId: product.id };
}
