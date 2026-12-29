import "server-only";
import QRCode from "qrcode";
import { getInvoice } from "@/modules/invoicing/service";
import type { BusinessContext } from "@/lib/business-context";
import type { PdfInvoiceData } from "./invoice-document";

export type PdfFormat = "a4" | "ticket";

function formatDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("es-HN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Renderiza el PDF de una factura (A4 o ticket 80 mm) para el contexto dado. */
export async function renderInvoicePdf(
  ctx: BusinessContext,
  invoiceId: string,
  format: PdfFormat,
  origin: string
): Promise<{ buffer: Buffer; fileName: string }> {
  const invoice = await getInvoice(ctx, invoiceId);

  const verificationUrl = `${origin}/invoices/${invoice.id}`;
  const qrDataUrl = await QRCode.toDataURL(verificationUrl, { margin: 1, width: 240, errorCorrectionLevel: "M" });

  const data: PdfInvoiceData = {
    business: {
      name: invoice.business.name,
      legalName: invoice.business.legalName,
      taxId: invoice.business.taxId,
      address: invoice.business.address,
      email: invoice.business.email,
      phone: invoice.business.phone,
      logoUrl: invoice.business.logoUrl,
    },
    invoice: {
      series: invoice.series,
      number: invoice.number,
      issueDate: formatDate(invoice.issueDate),
      type: invoice.type,
      documentType: invoice.documentType,
      status: invoice.status,
      currencyCode: invoice.currency.id,
      currencySymbol: invoice.currency.symbol,
      decimals: invoice.currency.decimals,
      subtotal: invoice.subtotal,
      discountTotal: invoice.discountTotal,
      taxTotal: invoice.taxTotal,
      total: invoice.total,
      externalId: invoice.externalId,
      authorizedAt: invoice.authorizedAt ? formatDate(invoice.authorizedAt) : null,
      notes: invoice.notes,
      relatedInvoice: invoice.relatedInvoice ? `${invoice.relatedInvoice.series}-${invoice.relatedInvoice.number}` : null,
    },
    customer: invoice.customerSnapshot as { name: string; taxId?: string | null; address?: string | null; email?: string | null },
    items: invoice.items.map((it) => ({
      description: it.description,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      discountAmount: it.discountAmount,
      taxRate: it.taxRate,
      taxAmount: it.taxAmount,
      lineTotal: it.lineTotal,
    })),
    qrDataUrl,
  };

  const settings = await import("@/modules/settings/service").then((m) => m.getSettings(ctx));
  data.footer = format === "a4" ? settings.settings?.invoiceFooter ?? "Documento generado por Facturas Dhrico" : settings.settings?.receiptFooter ?? "¡Gracias por su compra!";

  const { InvoiceDocumentA4, InvoiceDocumentTicket } = await import("./invoice-document");
  const { renderToBuffer } = await import("@react-pdf/renderer");
  const element = format === "a4" ? <InvoiceDocumentA4 data={data} /> : <InvoiceDocumentTicket data={data} />;
  const buffer = await renderToBuffer(element);

  return {
    buffer,
    fileName: `${invoice.series}-${invoice.number}${format === "ticket" ? "-ticket" : ""}.pdf`,
  };
}
