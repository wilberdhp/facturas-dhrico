import type { PrismaTx } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import type { SequenceType } from "@prisma/client";

export interface AllocatedNumber {
  series: string;
  number: string;
}

/**
 * Asigna el siguiente número de una secuencia de forma atómica (UPDATE…RETURNING),
 * sin colisiones bajo concurrencia. Debe ejecutarse DENTRO de una transacción.
 */
export async function allocateSequenceNumber(
  tx: PrismaTx,
  businessId: string,
  type: SequenceType,
  series: string
): Promise<AllocatedNumber> {
  const rows = await tx.$queryRaw<{ seq: number; prefix: string; padding: number; includeYear: boolean }[]>`
    UPDATE "DocumentSequence"
    SET "nextNumber" = "nextNumber" + 1
    WHERE "businessId" = ${businessId}
      AND "type"::text = ${type}
      AND "series" = ${series}
    RETURNING "nextNumber" - 1 AS seq, "prefix", "padding", "includeYear"
  `;
  const row = rows[0];
  if (!row) throw new ApiError(500, "NO_SEQUENCE", `No existe secuencia ${type}/${series} para el negocio`);

  const padded = String(row.seq).padStart(Math.max(1, row.padding), "0");
  const year = row.includeYear ? `${new Date().getFullYear()}-` : "";
  const prefix = row.prefix ? `${row.prefix}-` : "";
  return { series, number: `${prefix}${year}${padded}` };
}

/** Crea las secuencias base de un negocio (idempotente con skipDuplicates). */
export async function createDefaultSequences(tx: PrismaTx, businessId: string): Promise<void> {
  await tx.documentSequence.createMany({
    data: [
      { businessId, type: "SALE", series: "A", prefix: "V", nextNumber: 1, padding: 6, includeYear: true },
      { businessId, type: "COMMERCIAL_INVOICE", series: "A", prefix: "F", nextNumber: 1, padding: 6, includeYear: true },
      { businessId, type: "FISCAL_INVOICE", series: "A", prefix: "FE", nextNumber: 1, padding: 6, includeYear: true },
    ],
    skipDuplicates: true,
  });
}
