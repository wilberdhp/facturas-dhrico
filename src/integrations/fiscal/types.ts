import type { ApiError } from "@/lib/api";

/**
 * Contrato de proveedor fiscal por jurisdicción.
 * Implementar una integración (AFIP-AR, SUNAT-PE, SAT-MX…) = crear un archivo
 * en `providers/` que implemente esta interfaz y registrarlo en registry.ts.
 * El núcleo de la plataforma NO cambia.
 */
export interface FiscalProviderConfig {
  credentials?: Record<string, unknown> | null;
  settings?: Record<string, unknown> | null;
}

export interface FiscalInvoiceInput {
  invoice: {
    id: string;
    series: string;
    number: string;
    issueDate: Date;
    currencyId: string;
    exchangeRate: string;
    subtotal: string;
    discountTotal: string;
    taxTotal: string;
    total: string;
    notes?: string | null;
    documentType: "INVOICE" | "CREDIT_NOTE";
    relatedInvoiceNumber?: string | null;
  };
  business: {
    id: string;
    name: string;
    legalName?: string | null;
    taxId?: string | null;
    address?: string | null;
    email?: string | null;
  };
  customer: { name: string; taxId?: string | null; address?: string | null; email?: string | null };
  items: Array<{
    description: string;
    quantity: string;
    unitPrice: string;
    discountAmount: string;
    taxRate: string;
    taxAmount: string;
    lineTotal: string;
  }>;
}

export interface ConfigValidation {
  ok: boolean;
  errors: string[];
}

export interface ValidationResult {
  ok: boolean;
  errors?: string[];
}

export type FiscalSubmitStatus = "SUBMITTED" | "AUTHORIZED" | "REJECTED";

export interface FiscalSubmitResult {
  externalId?: string | null;
  status: FiscalSubmitStatus;
  raw?: unknown;
  message?: string;
}

export interface FiscalStatusResult {
  status: "SUBMITTED" | "AUTHORIZED" | "REJECTED" | "CANCELLED" | "UNKNOWN";
  externalId?: string | null;
  raw?: unknown;
  message?: string;
}

export interface FiscalCancelResult {
  status: "CANCELLED" | "REJECTED";
  raw?: unknown;
  message?: string;
}

export interface FiscalProvider {
  key: string;
  /** "AR", "PE", "MX", "*" para el placeholder manual */
  jurisdiction: string;
  name: string;
  validateConfig(config: FiscalProviderConfig): ConfigValidation;
  validateDocument(input: FiscalInvoiceInput): Promise<ValidationResult>;
  transform(input: FiscalInvoiceInput): Promise<unknown>;
  submit(payload: unknown, input: FiscalInvoiceInput): Promise<FiscalSubmitResult>;
  fetchStatus(ref: { externalId: string | null; invoiceId: string }): Promise<FiscalStatusResult>;
  cancel(ref: { externalId: string | null; invoiceId: string }, reason: string): Promise<FiscalCancelResult>;
}

/** Error estándar que los proveedores deben lanzar ante fallos controlados. */
export type FiscalProviderError = ApiError;

export const FISCAL_PROVIDER_NOT_CONFIGURED = "FISCAL_PROVIDER_NOT_CONFIGURED";
