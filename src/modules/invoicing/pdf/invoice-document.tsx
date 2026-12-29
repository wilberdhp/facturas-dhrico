import React from "react";
import { Document, Page, Text, View, StyleSheet, Image } from "@react-pdf/renderer";

export interface PdfInvoiceData {
  business: { name: string; legalName?: string | null; taxId?: string | null; address?: string | null; email?: string | null; phone?: string | null; logoUrl?: string | null };
  invoice: {
    series: string; number: string; issueDate: string; type: "COMMERCIAL" | "FISCAL";
    documentType: "INVOICE" | "CREDIT_NOTE"; status: string; currencyCode: string; currencySymbol: string; decimals: number;
    subtotal: string; discountTotal: string; taxTotal: string; total: string;
    externalId?: string | null; authorizedAt?: string | null; notes?: string | null;
    relatedInvoice?: string | null;
  };
  customer: { name: string; taxId?: string | null; address?: string | null; email?: string | null };
  items: Array<{ description: string; quantity: string; unitPrice: string; discountAmount: string; taxRate: string; taxAmount: string; lineTotal: string }>;
  footer?: string | null;
  qrDataUrl?: string | null;
}

const money = (v: string, decimals: number) =>
  Number(v).toLocaleString("es-HN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const statusLabel: Record<string, string> = {
  ISSUED: "EMITIDA",
  AUTHORIZED: "AUTORIZADA",
  SUBMITTED: "ENVIADA",
  PENDING: "PENDIENTE",
  REJECTED: "RECHAZADA",
  DRAFT: "BORRADOR",
  VOIDED: "ANULADA",
  CANCELLED: "CANCELADA",
};

// ──────────────────────────── A4 ────────────────────────────

const a4Styles = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 60, paddingHorizontal: 40, fontSize: 9, color: "#1a1a1a", fontFamily: "Helvetica" },
  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 18 },
  brandBlock: { maxWidth: 320 },
  brandName: { fontSize: 16, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  brandLine: { fontSize: 8.5, color: "#555", marginBottom: 1.5 },
  metaBlock: { alignItems: "flex-end" },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold", marginBottom: 3 },
  metaLine: { fontSize: 8.5, color: "#555", marginBottom: 1.5 },
  badge: { marginTop: 4, paddingVertical: 3, paddingHorizontal: 8, backgroundColor: "#eef2ff", borderRadius: 3, fontSize: 8, fontFamily: "Helvetica-Bold" },
  badgeVoid: { backgroundColor: "#fee2e2", color: "#b91c1c" },
  parties: { flexDirection: "row", gap: 12, marginBottom: 16 },
  partyBox: { flex: 1, padding: 10, backgroundColor: "#f8fafc", borderRadius: 4 },
  partyLabel: { fontSize: 7.5, color: "#64748b", marginBottom: 3, fontFamily: "Helvetica-Bold" },
  partyName: { fontSize: 10, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  partyLine: { fontSize: 8.5, color: "#444", marginBottom: 1 },
  tableHeader: { flexDirection: "row", backgroundColor: "#1e293b", color: "#fff", paddingVertical: 6, paddingHorizontal: 8, borderRadius: 3 },
  th: { fontSize: 8, fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row", paddingVertical: 6, paddingHorizontal: 8, borderBottomWidth: 0.7, borderBottomColor: "#e2e8f0" },
  cell: { fontSize: 8.5 },
  totalsBox: { marginTop: 14, alignSelf: "flex-end", width: 220 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  totalLabel: { fontSize: 9, color: "#555" },
  totalValue: { fontSize: 9 },
  grandTotal: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1.4, borderTopColor: "#1e293b", marginTop: 4, paddingTop: 6 },
  grandLabel: { fontSize: 11, fontFamily: "Helvetica-Bold" },
  grandValue: { fontSize: 11, fontFamily: "Helvetica-Bold" },
  footerBlock: { position: "absolute", bottom: 28, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  footerText: { fontSize: 7.5, color: "#64748b", maxWidth: 380 },
  qr: { width: 62, height: 62 },
});

const A4 = ({ data }: { data: PdfInvoiceData }) => {
  const { invoice, business, customer } = data;
  const docTitle = invoice.documentType === "CREDIT_NOTE" ? "NOTA DE CRÉDITO" : invoice.type === "FISCAL" ? "FACTURA ELECTRÓNICA" : "FACTURA COMERCIAL";
  const isVoid = ["VOIDED", "CANCELLED"].includes(invoice.status);
  return (
    <Document title={`${docTitle} ${invoice.series}-${invoice.number}`}>
      <Page size="A4" style={a4Styles.page}>
        <View style={a4Styles.header} fixed>
          <View style={a4Styles.brandBlock}>
            {business.logoUrl ? <Image style={{ width: 90, height: 40, objectFit: "contain", marginBottom: 6 }} src={business.logoUrl} /> : null}
            <Text style={a4Styles.brandName}>{business.name}</Text>
            {business.legalName ? <Text style={a4Styles.brandLine}>{business.legalName}</Text> : null}
            {business.taxId ? <Text style={a4Styles.brandLine}>RNC/NIT: {business.taxId}</Text> : null}
            {business.address ? <Text style={a4Styles.brandLine}>{business.address}</Text> : null}
            {business.phone || business.email ? (
              <Text style={a4Styles.brandLine}>{[business.phone, business.email].filter(Boolean).join(" · ")}</Text>
            ) : null}
          </View>
          <View style={a4Styles.metaBlock}>
            <Text style={a4Styles.title}>{docTitle}</Text>
            <Text style={a4Styles.metaLine}>{`N° ${invoice.series}-${invoice.number}`}</Text>
            <Text style={a4Styles.metaLine}>{`Fecha: ${invoice.issueDate}`}</Text>
            {invoice.externalId ? <Text style={a4Styles.metaLine}>{`Autorización: ${invoice.externalId}`}</Text> : null}
            {invoice.relatedInvoice ? <Text style={a4Styles.metaLine}>{`Ref: ${invoice.relatedInvoice}`}</Text> : null}
            <Text style={[a4Styles.badge, isVoid ? a4Styles.badgeVoid : {}]}>{statusLabel[invoice.status] ?? invoice.status}</Text>
          </View>
        </View>

        <View style={a4Styles.parties}>
          <View style={a4Styles.partyBox}>
            <Text style={a4Styles.partyLabel}>EMISOR</Text>
            <Text style={a4Styles.partyName}>{business.name}</Text>
            {business.taxId ? <Text style={a4Styles.partyLine}>RNC/NIT: {business.taxId}</Text> : null}
            {business.address ? <Text style={a4Styles.partyLine}>{business.address}</Text> : null}
          </View>
          <View style={a4Styles.partyBox}>
            <Text style={a4Styles.partyLabel}>CLIENTE</Text>
            <Text style={a4Styles.partyName}>{customer.name}</Text>
            {customer.taxId ? <Text style={a4Styles.partyLine}>RNC/NIT: {customer.taxId}</Text> : null}
            {customer.address ? <Text style={a4Styles.partyLine}>{customer.address}</Text> : null}
            {customer.email ? <Text style={a4Styles.partyLine}>{customer.email}</Text> : null}
          </View>
        </View>

        <View style={a4Styles.tableHeader}>
          <Text style={[a4Styles.th, { flex: 4 }]}>DESCRIPCIÓN</Text>
          <Text style={[a4Styles.th, { flex: 1, textAlign: "right" }]}>CANT.</Text>
          <Text style={[a4Styles.th, { flex: 1.6, textAlign: "right" }]}>P. UNIT.</Text>
          <Text style={[a4Styles.th, { flex: 1, textAlign: "right" }]}>DESC.</Text>
          <Text style={[a4Styles.th, { flex: 1, textAlign: "right" }]}>IMP. %</Text>
          <Text style={[a4Styles.th, { flex: 1.6, textAlign: "right" }]}>TOTAL</Text>
        </View>
        {data.items.map((item, i) => (
          <View key={i} style={a4Styles.row} wrap={false}>
            <Text style={[a4Styles.cell, { flex: 4 }]}>{item.description}</Text>
            <Text style={[a4Styles.cell, { flex: 1, textAlign: "right" }]}>{item.quantity}</Text>
            <Text style={[a4Styles.cell, { flex: 1.6, textAlign: "right" }]}>{money(item.unitPrice, invoice.decimals)}</Text>
            <Text style={[a4Styles.cell, { flex: 1, textAlign: "right" }]}>{Number(item.discountAmount) > 0 ? money(item.discountAmount, invoice.decimals) : "—"}</Text>
            <Text style={[a4Styles.cell, { flex: 1, textAlign: "right" }]}>{Number(item.taxRate) > 0 ? `${item.taxRate}%` : "—"}</Text>
            <Text style={[a4Styles.cell, { flex: 1.6, textAlign: "right" }]}>{money(item.lineTotal, invoice.decimals)}</Text>
          </View>
        ))}

        <View style={a4Styles.totalsBox}>
          <View style={a4Styles.totalRow}>
            <Text style={a4Styles.totalLabel}>Subtotal</Text>
            <Text style={a4Styles.totalValue}>{money(invoice.subtotal, invoice.decimals)}</Text>
          </View>
          {Number(invoice.discountTotal) > 0 ? (
            <View style={a4Styles.totalRow}>
              <Text style={a4Styles.totalLabel}>Descuentos</Text>
              <Text style={a4Styles.totalValue}>-{money(invoice.discountTotal, invoice.decimals)}</Text>
            </View>
          ) : null}
          <View style={a4Styles.totalRow}>
            <Text style={a4Styles.totalLabel}>Impuestos</Text>
            <Text style={a4Styles.totalValue}>{money(invoice.taxTotal, invoice.decimals)}</Text>
          </View>
          <View style={a4Styles.grandTotal}>
            <Text style={a4Styles.grandLabel}>TOTAL ({invoice.currencyCode})</Text>
            <Text style={a4Styles.grandValue}>{money(invoice.total, invoice.decimals)}</Text>
          </View>
        </View>

        {invoice.notes ? <Text style={{ marginTop: 16, fontSize: 8.5, color: "#444" }}>{`Notas: ${invoice.notes}`}</Text> : null}

        <View style={a4Styles.footerBlock} fixed>
          {data.qrDataUrl ? <Image style={a4Styles.qr} src={data.qrDataUrl} /> : null}
          <Text style={a4Styles.footerText}>
            {data.footer ?? "Documento generado por Facturas Dhrico"}
            {isVoid ? "  ·  DOCUMENTO ANULADO — NO VÁLIDO COMO COMPROBANTE" : ""}
          </Text>
        </View>
      </Page>
    </Document>
  );
};

// ──────────────────────── Ticket 80 mm ────────────────────────

const W = 226.77; // 80 mm en puntos
const tStyles = StyleSheet.create({
  page: { width: W, paddingTop: 14, paddingBottom: 14, paddingHorizontal: 12, fontSize: 7.5, fontFamily: "Helvetica" },
  center: { textAlign: "center", marginBottom: 2 },
  bold: { fontFamily: "Helvetica-Bold" },
  line: { borderBottomWidth: 0.7, borderBottomColor: "#999", marginVertical: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 1.5 },
  itemRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2 },
  itemName: { flex: 1 },
  totalsRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 1 },
  footer: { textAlign: "center", fontSize: 6.5, color: "#555", marginTop: 6 },
});

const Ticket = ({ data }: { data: PdfInvoiceData }) => {
  const { invoice, business, customer } = data;
  const dec = invoice.decimals;
  const isVoid = ["VOIDED", "CANCELLED"].includes(invoice.status);
  const lines = data.items.reduce((acc, it) => acc + 2 + (it.description.length > 30 ? 1 : 0), 0);
  const height = Math.min(842, 190 + lines * 13 + (data.items.length > 12 ? 60 : 0));
  return (
    <Document title={`Ticket ${invoice.series}-${invoice.number}`}>
      <Page size={[W, height]} style={tStyles.page}>
        <Text style={[tStyles.center, tStyles.bold, { fontSize: 10 }]}>{business.name}</Text>
        {business.taxId ? <Text style={tStyles.center}>{`RNC/NIT: ${business.taxId}`}</Text> : null}
        {business.address ? <Text style={tStyles.center}>{business.address}</Text> : null}
        {business.phone ? <Text style={tStyles.center}>{business.phone}</Text> : null}
        <View style={tStyles.line} />
        <Text style={tStyles.center}>{invoice.documentType === "CREDIT_NOTE" ? "NOTA DE CRÉDITO" : invoice.type === "FISCAL" ? "FACTURA ELECTRÓNICA" : "FACTURA"}</Text>
        <Text style={[tStyles.center, tStyles.bold]}>{`${invoice.series}-${invoice.number}`}</Text>
        <Text style={tStyles.center}>{invoice.issueDate}</Text>
        <Text style={[tStyles.center, tStyles.bold]}>{statusLabel[invoice.status] ?? invoice.status}</Text>
        {invoice.externalId ? <Text style={tStyles.center}>{`Autorización: ${invoice.externalId}`}</Text> : null}
        <Text style={tStyles.center}>{`Cliente: ${customer.name}`}</Text>
        <View style={tStyles.line} />
        {data.items.map((item, i) => (
          <View key={i}>
            <View style={tStyles.itemRow}>
              <Text style={tStyles.itemName}>{item.description.slice(0, 38)}</Text>
            </View>
            <View style={tStyles.row}>
              <Text>{`${item.quantity} x ${money(item.unitPrice, dec)}`}</Text>
              <Text>{money(item.lineTotal, dec)}</Text>
            </View>
          </View>
        ))}
        <View style={tStyles.line} />
        <View style={tStyles.totalsRow}>
          <Text>Subtotal</Text>
          <Text>{money(invoice.subtotal, dec)}</Text>
        </View>
        {Number(invoice.discountTotal) > 0 ? (
          <View style={tStyles.totalsRow}>
            <Text>Descuento</Text>
            <Text>{`-${money(invoice.discountTotal, dec)}`}</Text>
          </View>
        ) : null}
        <View style={tStyles.totalsRow}>
          <Text>Impuestos</Text>
          <Text>{money(invoice.taxTotal, dec)}</Text>
        </View>
        <View style={tStyles.totalsRow}>
          <Text style={tStyles.bold}>{`TOTAL ${invoice.currencyCode}`}</Text>
          <Text style={tStyles.bold}>{money(invoice.total, dec)}</Text>
        </View>
        <View style={tStyles.line} />
        {isVoid ? <Text style={[tStyles.center, { color: "#b91c1c" }]}>*** DOCUMENTO ANULADO ***</Text> : null}
        <Text style={tStyles.footer}>{data.footer ?? "¡Gracias por su compra!"}</Text>
      </Page>
    </Document>
  );
};

export function InvoiceDocumentA4({ data }: { data: PdfInvoiceData }) {
  return <A4 data={data} />;
}

export function InvoiceDocumentTicket({ data }: { data: PdfInvoiceData }) {
  return <Ticket data={data} />;
}
