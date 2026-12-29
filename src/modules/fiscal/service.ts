import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, Errors } from "@/lib/api";
import { audit } from "@/lib/audit";
import { getFiscalProvider, listFiscalProviders } from "@/integrations/fiscal/registry";
import type { FiscalInvoiceInput } from "@/integrations/fiscal/types";
import type { BusinessContext } from "@/lib/business-context";

// ─────────────────────────── Esquemas ───────────────────────────

export const updateFiscalConfigSchema = z.object({
  providerKey: z.string().trim().max(40).nullable(),
  jurisdiction: z.string().trim().max(10).nullable(),
  credentials: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])).nullable().optional(),
  settings: z.record(z.unknown()).nullable().optional(),
  isActive: z.boolean().optional(),
});

export type UpdateFiscalConfigInput = z.infer<typeof updateFiscalConfigSchema>;

// ─────────────────────────── Configuración ───────────────────────────

export async function getFiscalConfig(ctx: BusinessContext) {
  const [config, providers] = await Promise.all([
    prisma.fiscalConfiguration.findUnique({ where: { businessId: ctx.business.id } }),
    Promise.resolve(listFiscalProviders()),
  ]);
  return {
    providerKey: config?.providerKey ?? null,
    jurisdiction: config?.jurisdiction ?? null,
    isActive: config?.isActive ?? false,
    hasCredentials: !!config?.credentials,
    credentials: undefined, // nunca se devuelven las credenciales
    settings: config?.settings ?? null,
    providers,
  };
}

export async function updateFiscalConfig(ctx: BusinessContext, input: UpdateFiscalConfigInput) {
  if (input.providerKey) {
    const provider = getFiscalProvider(input.providerKey);
    if (!provider) throw Errors.conflict(`Proveedor fiscal "${input.providerKey}" no registrado`);
    if (input.isActive && input.providerKey === "manual") {
      throw Errors.conflict("El proveedor manual no puede activarse para emitir: registra un proveedor real");
    }
    const validation = provider.validateConfig({ credentials: input.credentials ?? null, settings: input.settings ?? null });
    if (!validation.ok && input.isActive) {
      throw Errors.validation(validation.errors, "La configuración del proveedor no es válida");
    }
  } else if (input.isActive) {
    throw Errors.conflict("No se puede activar la facturación fiscal sin proveedor");
  }

  const saved = await prisma.fiscalConfiguration.upsert({
    where: { businessId: ctx.business.id },
    create: {
      businessId: ctx.business.id,
      providerKey: input.providerKey,
      jurisdiction: input.jurisdiction,
      credentials: (input.credentials ?? null) as never,
      settings: (input.settings ?? null) as never,
      isActive: input.isActive ?? false,
    },
    update: {
      providerKey: input.providerKey,
      jurisdiction: input.jurisdiction,
      credentials: input.credentials === undefined ? undefined : ((input.credentials ?? null) as never),
      settings: input.settings === undefined ? undefined : ((input.settings ?? null) as never),
      isActive: input.isActive,
    },
  });

  await audit(prisma, {
    businessId: ctx.business.id,
    userId: ctx.user.id,
    action: "fiscal.config.update",
    entityType: "FiscalConfiguration",
    entityId: saved.id,
    metadata: { providerKey: input.providerKey, isActive: input.isActive ?? false },
  });

  return { providerKey: saved.providerKey, jurisdiction: saved.jurisdiction, isActive: saved.isActive };
}

// ─────────────────────────── Envío / cola ───────────────────────────

/** Encola (o re-encola) el envío fiscal de una factura. */
export async function submitFiscalInvoice(ctx: BusinessContext, invoiceId: string) {
  const config = await prisma.fiscalConfiguration.findUnique({ where: { businessId: ctx.business.id } });
  if (!config?.isActive || !config.providerKey) {
    throw Errors.conflict(
      "No hay proveedor fiscal configurado y activo. La factura puede emitirse como comercial; el envío fiscal fallará honestamente sin simulación."
    );
  }

  const invoice = await prisma.invoice.findFirst({ where: { id: invoiceId, businessId: ctx.business.id } });
  if (!invoice) throw Errors.notFound("Factura no encontrada");
  if (invoice.type !== "FISCAL") throw Errors.conflict("La factura no es fiscal");
  if (["AUTHORIZED", "VOIDED", "CANCELLED"].includes(invoice.status)) {
    throw Errors.conflict(`La factura está en estado ${invoice.status} y no admite envío`);
  }

  const submission = await prisma.fiscalSubmission.create({
    data: {
      businessId: ctx.business.id,
      invoiceId: invoice.id,
      status: "QUEUED",
      maxAttempts: 5,
      nextRetryAt: new Date(),
    },
  });

  await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "PENDING" } });

  await audit(prisma, {
    businessId: ctx.business.id,
    userId: ctx.user.id,
    action: "fiscal.submit",
    entityType: "Invoice",
    entityId: invoice.id,
    metadata: { submissionId: submission.id },
  });

  // Procesamiento inmediato (idempotente: el processor bloquea por estado).
  await processOneSubmission(submission.id);

  return { submissionId: submission.id, enqueued: true };
}

export async function getFiscalStatus(ctx: BusinessContext, invoiceId: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, businessId: ctx.business.id },
    select: { id: true, status: true, externalId: true, authorizedAt: true, providerKey: true },
  });
  if (!invoice) throw Errors.notFound("Factura no encontrada");

  const [submissions, documents] = await Promise.all([
    prisma.fiscalSubmission.findMany({ where: { invoiceId }, orderBy: { createdAt: "desc" } }),
    prisma.fiscalDocument.findMany({ where: { invoiceId }, orderBy: { createdAt: "desc" } }),
  ]);

  return {
    invoice: {
      id: invoice.id,
      status: invoice.status,
      externalId: invoice.externalId,
      authorizedAt: invoice.authorizedAt,
      providerKey: invoice.providerKey,
    },
    submissions: submissions.map((s) => ({
      id: s.id,
      status: s.status,
      attempts: s.attempts,
      maxAttempts: s.maxAttempts,
      nextRetryAt: s.nextRetryAt,
      lastError: s.lastError,
      submittedAt: s.submittedAt,
      completedAt: s.completedAt,
      createdAt: s.createdAt,
    })),
    documents: documents.map((doc) => ({
      id: doc.id,
      documentType: doc.documentType,
      externalId: doc.externalId,
      status: doc.status,
      issuedAt: doc.issuedAt,
      createdAt: doc.createdAt,
    })),
  };
}

export async function listFiscalSubmissions(ctx: BusinessContext, page: number, pageSize: number) {
  const where = { businessId: ctx.business.id };
  const [total, rows] = await Promise.all([
    prisma.fiscalSubmission.count({ where }),
    prisma.fiscalSubmission.findMany({
      where,
      include: {
        invoice: { select: { series: true, number: true, status: true, type: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return {
    data: rows.map((s) => ({
      id: s.id,
      invoiceId: s.invoiceId,
      invoice: s.invoice,
      status: s.status,
      attempts: s.attempts,
      maxAttempts: s.maxAttempts,
      nextRetryAt: s.nextRetryAt,
      lastError: s.lastError,
      createdAt: s.createdAt,
    })),
    meta: { page, pageSize, total },
  };
}

const RETRY_DELAYS_MS = [60_000, 300_000, 1_800_000, 7_200_000, 21_600_000]; // 1m,5m,30m,2h,6h

async function backoff(attempts: number): Promise<Date> {
  const delay = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)] ?? 21_600_000;
  return new Date(Date.now() + delay);
}

/** Procesa un envío: bloqueo optimista por estado + llamada real al proveedor. */
async function processOneSubmission(submissionId: string): Promise<void> {
  const locked = await prisma.fiscalSubmission.updateMany({
    where: { id: submissionId, status: "QUEUED" },
    data: { status: "PROCESSING" },
  });
  if (locked.count === 0) return; // ya procesado por otro worker

  const submission = await prisma.fiscalSubmission.findUnique({
    where: { id: submissionId },
    include: {
      invoice: { include: { items: true, business: true } },
    },
  });
  if (!submission) return;
  const invoice = submission.invoice;
  const config = await prisma.fiscalConfiguration.findUnique({ where: { businessId: invoice.businessId } });

  try {
    const provider = getFiscalProvider(config?.providerKey);
    if (!provider) throw Errors.conflict(`Proveedor fiscal "${config?.providerKey}" no registrado`);

    const input: FiscalInvoiceInput = {
      invoice: {
        id: invoice.id,
        series: invoice.series,
        number: invoice.number,
        issueDate: invoice.issueDate,
        currencyId: invoice.currencyId,
        exchangeRate: invoice.exchangeRate.toString(),
        subtotal: invoice.subtotal.toString(),
        discountTotal: invoice.discountTotal.toString(),
        taxTotal: invoice.taxTotal.toString(),
        total: invoice.total.toString(),
        notes: invoice.notes,
        documentType: invoice.documentType,
        relatedInvoiceNumber: null,
      },
      business: {
        id: invoice.business.id,
        name: invoice.business.name,
        legalName: invoice.business.legalName,
        taxId: invoice.business.taxId,
        address: invoice.business.address,
        email: invoice.business.email,
      },
      customer: (invoice.customerSnapshot ?? {}) as FiscalInvoiceInput["customer"],
      items: invoice.items.map((it) => ({
        description: it.description,
        quantity: it.quantity.toString(),
        unitPrice: it.unitPrice.toString(),
        discountAmount: it.discountAmount.toString(),
        taxRate: it.taxRate.toString(),
        taxAmount: it.taxAmount.toString(),
        lineTotal: it.lineTotal.toString(),
      })),
    };

    const validation = await provider.validateDocument(input);
    if (!validation.ok) throw Errors.validation(validation.errors, "El documento no pasa la validación fiscal");

    const payload = await provider.transform(input);
    const result = await provider.submit(payload, input);

    await prisma.fiscalDocument.create({
      data: {
        businessId: invoice.businessId,
        invoiceId: invoice.id,
        submissionId: submission.id,
        providerKey: provider.key,
        documentType: invoice.documentType,
        externalId: result.externalId ?? null,
        status: result.status,
        payload: payload as never,
        response: (result.raw ?? null) as never,
        issuedAt: result.status === "AUTHORIZED" ? new Date() : null,
      },
    });

    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        status: result.status,
        externalId: result.externalId ?? invoice.externalId,
        authorizedAt: result.status === "AUTHORIZED" ? new Date() : invoice.authorizedAt,
        providerResponse: (result.raw ?? null) as never,
        providerKey: provider.key,
      },
    });

    await prisma.fiscalSubmission.update({
      where: { id: submission.id },
      data: { status: "SUCCEEDED", completedAt: new Date(), lastError: result.message ?? null },
    });

    await audit(prisma, {
      businessId: invoice.businessId,
      action: "fiscal.processed",
      entityType: "Invoice",
      entityId: invoice.id,
      metadata: { result: result.status, externalId: result.externalId ?? null },
    });
  } catch (e) {
    const attempts = submission.attempts + 1;
    const isApi = e instanceof ApiError;
    const message = isApi ? `${(e as ApiError).code}: ${(e as ApiError).message}` : e instanceof Error ? e.message : "Error desconocido";

    await prisma.fiscalSubmission.update({
      where: { id: submission.id },
      data: {
        status: "FAILED",
        attempts,
        lastError: message.slice(0, 1000),
        nextRetryAt: attempts >= submission.maxAttempts ? null : await backoff(attempts),
      },
    });

    if (!["SUBMITTED", "AUTHORIZED"].includes(invoice.status)) {
      await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "PENDING" } }).catch(() => undefined);
    }
  }
}

/**
 * Procesa la cola de envíos fiscales (reintentos con backoff).
 * Invocable por cron (con CRON_SECRET) o manualmente por usuarios con fiscal:submit.
 */
export async function processFiscalQueue(limit = 10) {
  const due = await prisma.fiscalSubmission.findMany({
    where: {
      status: "QUEUED",
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: new Date() } }],
    },
    select: { id: true },
    take: limit,
    orderBy: { createdAt: "asc" },
  });

  const results: Array<{ id: string; processed: boolean }> = [];
  for (const row of due) {
    await processOneSubmission(row.id);
    results.push({ id: row.id, processed: true });
  }
  return { processed: results.length, items: results };
}
