import { ApiError } from "@/lib/api";
import { FISCAL_PROVIDER_NOT_CONFIGURED, type FiscalProvider } from "../types";

/**
 * Proveedor "manual": placeholder HONESTO.
 *
 * NO emite ni autoriza facturas fiscales y NUNCA simula una autorización.
 * Su submit falla con FISCAL_PROVIDER_NOT_CONFIGURED para que la cola registre
 * el fallo de forma explícita y la factura permanezca PENDING hasta que el
 * negocio configure un proveedor real para su jurisdicción.
 */
export const manualFiscalProvider: FiscalProvider = {
  key: "manual",
  jurisdiction: "*",
  name: "Manual (sin integración de emisión)",

  validateConfig() {
    return {
      ok: false,
      errors: [
        "El proveedor manual no puede emitir facturas fiscales. Configura un proveedor real para tu jurisdicción (p. ej. afip-ar, sunat-pe).",
      ],
    };
  },

  async validateDocument() {
    return { ok: true };
  },

  async transform(input) {
    // Estructura neutral del documento (sin semántica de ninguna jurisdicción).
    return {
      documentType: input.invoice.documentType,
      series: input.invoice.series,
      number: input.invoice.number,
      issuer: { name: input.business.name, taxId: input.business.taxId },
      receiver: { name: input.customer.name, taxId: input.customer.taxId },
      currency: input.invoice.currencyId,
      total: input.invoice.total,
      items: input.items,
    };
  },

  async submit() {
    throw new ApiError(
      409,
      FISCAL_PROVIDER_NOT_CONFIGURED,
      "No hay un proveedor fiscal configurado para este negocio. La factura permanece pendiente; no se simula ninguna autorización."
    );
  },

  async fetchStatus() {
    throw new ApiError(409, FISCAL_PROVIDER_NOT_CONFIGURED, "No hay proveedor fiscal configurado");
  },

  async cancel() {
    throw new ApiError(409, FISCAL_PROVIDER_NOT_CONFIGURED, "No hay proveedor fiscal configurado");
  },
};
