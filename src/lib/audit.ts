import type { PrismaTxOr } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export interface AuditInput {
  businessId: string;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
}

/** Registro de auditoría (acepta cliente o transacción). No bloquea la operación si falla. */
export async function audit(db: PrismaTxOr, input: AuditInput): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        businessId: input.businessId,
        userId: input.userId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  } catch (e) {
    console.error("[audit] no se pudo registrar:", e);
  }
}
