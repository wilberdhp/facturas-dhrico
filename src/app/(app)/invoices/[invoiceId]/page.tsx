"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPost, ApiClientError } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/card";
import { Table, THead, TBody } from "@/components/ui/table";
import { InvoiceStatusBadge } from "@/components/shared/status-badge";
import { Money } from "@/components/shared/money";
import { usePermissions } from "@/lib/client/use-me";
import { ArrowLeft, FileDown, Printer, Ban, Send, RefreshCw, Undo2, Loader2, Building2, User } from "lucide-react";

interface InvoiceDetail {
  id: string; type: "COMMERCIAL" | "FISCAL"; documentType: "INVOICE" | "CREDIT_NOTE"; series: string; number: string; status: string;
  issueDate: string; currency: { id: string; symbol: string; decimals: number }; subtotal: string; discountTotal: string;
  taxTotal: string; total: string; externalId: string | null; authorizedAt: string | null; providerKey: string | null;
  notes: string | null; voidedReason: string | null;
  customerSnapshot: { name?: string; taxId?: string | null; address?: string | null; email?: string | null };
  sale?: { id: string; number: string } | null;
  relatedInvoice?: { id: string; series: string; number: string } | null;
  business: { name: string; legalName: string | null; taxId: string | null; address: string | null; email: string | null; phone: string | null };
  items: Array<{ id: string; description: string; quantity: string; unitPrice: string; discountAmount: string; taxRate: string; taxAmount: string; lineTotal: string }>;
  submissions: Array<{ id: string; status: string; attempts: number; maxAttempts: number; nextRetryAt: string | null; lastError: string | null; createdAt: string }>;
}

export default function InvoiceDetailPage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = use(params);
  const qc = useQueryClient();
  const { can } = usePermissions();
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [ncOpen, setNcOpen] = useState(false);
  const [ncReason, setNcReason] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: inv, isLoading } = useQuery({
    queryKey: ["invoice", invoiceId],
    queryFn: () => apiGet<InvoiceDetail>(`/api/invoices/${invoiceId}`),
  });

  if (isLoading || !inv) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const doVoid = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/invoices/${invoiceId}/void`, { reason: voidReason });
      toast.success("Factura anulada");
      setVoidOpen(false);
      qc.invalidateQueries({ queryKey: ["invoice", invoiceId] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    } finally { setBusy(false); }
  };

  const doFiscalSubmit = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/invoices/${invoiceId}/fiscal/submit`, {});
      toast.success("Envío fiscal procesado (verifica el estado)");
      qc.invalidateQueries({ queryKey: ["invoice", invoiceId] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    } finally { setBusy(false); }
  };

  const doCreditNote = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/invoices/${invoiceId}/credit-notes`, { reason: ncReason });
      toast.success("Nota de crédito creada (encolada para envío fiscal)");
      setNcOpen(false);
      qc.invalidateQueries({ queryKey: ["invoice", invoiceId] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    } finally { setBusy(false); }
  };

  const canVoid = inv.type === "COMMERCIAL" ? can("invoices:void") && ["ISSUED", "DRAFT"].includes(inv.status) : can("invoices:void") && ["PENDING", "REJECTED"].includes(inv.status);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/invoices" className="rounded p-1.5 hover:bg-accent"><ArrowLeft className="h-4 w-4" /></Link>
        <h1 className="text-xl font-bold">{inv.series}-{inv.number}</h1>
        <InvoiceStatusBadge status={inv.status} />
        {inv.documentType === "CREDIT_NOTE" ? <Badge variant="destructive">Nota de crédito</Badge> : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <a href={`/api/invoices/${invoiceId}/pdf`} target="_blank"><Button variant="outline" size="sm"><FileDown className="h-4 w-4" /> PDF A4</Button></a>
          <a href={`/api/invoices/${invoiceId}/ticket`} target="_blank"><Button variant="outline" size="sm"><Printer className="h-4 w-4" /> Ticket</Button></a>
          {inv.type === "FISCAL" && can("fiscal:submit") && !["AUTHORIZED", "VOIDED", "CANCELLED"].includes(inv.status) ? (
            <Button variant="outline" size="sm" onClick={doFiscalSubmit} disabled={busy}><Send className="h-4 w-4" /> {inv.status === "REJECTED" ? "Reintentar envío" : "Enviar fiscal"}</Button>
          ) : null}
          {canVoid ? <Button variant="destructive" size="sm" onClick={() => setVoidOpen(true)}><Ban className="h-4 w-4" /> Anular</Button> : null}
          {inv.type === "FISCAL" && inv.status === "AUTHORIZED" && can("invoices:create") ? (
            <Button variant="secondary" size="sm" onClick={() => setNcOpen(true)}><Undo2 className="h-4 w-4" /> Nota de crédito</Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
        <Card className="p-0">
          <Table>
            <THead><tr><th>Descripción</th><th className="text-right">Cant.</th><th className="text-right">P. unit.</th><th className="text-right">Imp.</th><th className="text-right">Total</th></tr></THead>
            <TBody>
              {inv.items.map((it) => (
                <tr key={it.id}>
                  <td>{it.description}</td>
                  <td className="text-right">{Number(it.quantity)}</td>
                  <td className="text-right"><Money amount={it.unitPrice} symbol={inv.currency.symbol} decimals={inv.currency.decimals} /></td>
                  <td className="text-right">{Number(it.taxRate)}%</td>
                  <td className="text-right font-medium"><Money amount={it.lineTotal} symbol={inv.currency.symbol} decimals={inv.currency.decimals} /></td>
                </tr>
              ))}
            </TBody>
          </Table>
          <div className="border-t px-4 py-3 text-sm">
            <div className="ml-auto w-full max-w-xs space-y-1">
              <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><Money amount={inv.subtotal} symbol={inv.currency.symbol} decimals={inv.currency.decimals} /></div>
              <div className="flex justify-between text-muted-foreground"><span>Impuestos</span><Money amount={inv.taxTotal} symbol={inv.currency.symbol} decimals={inv.currency.decimals} /></div>
              <div className="flex justify-between border-t pt-1 text-base font-bold"><span>Total</span><Money amount={inv.total} symbol={inv.currency.symbol} decimals={inv.currency.decimals} /></div>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-4 text-sm">
            <h2 className="mb-2 flex items-center gap-1.5 font-semibold"><Building2 className="h-4 w-4" /> Emisor</h2>
            <p className="font-medium">{inv.business.name}</p>
            <p className="text-muted-foreground">{inv.business.taxId ?? ""}</p>
            <p className="text-muted-foreground">{inv.business.address ?? ""}</p>
            <h2 className="mb-1 mt-3 flex items-center gap-1.5 font-semibold"><User className="h-4 w-4" /> Cliente</h2>
            <p className="font-medium">{inv.customerSnapshot.name ?? "—"}</p>
            <p className="text-muted-foreground">{inv.customerSnapshot.taxId ?? ""}</p>
          </Card>

          {inv.type === "FISCAL" ? (
            <Card className="p-4 text-sm">
              <h2 className="mb-2 font-semibold">Datos fiscales</h2>
              <dl className="space-y-1.5">
                <div className="flex justify-between"><dt className="text-muted-foreground">Proveedor</dt><dd>{inv.providerKey ?? "—"}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">ID externo</dt><dd className="max-w-[140px] truncate">{inv.externalId ?? "—"}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Autorizada</dt><dd>{inv.authorizedAt ? new Date(inv.authorizedAt).toLocaleString("es-HN") : "—"}</dd></div>
              </dl>
              {inv.submissions.length > 0 ? (
                <div className="mt-3 border-t pt-2">
                  <p className="mb-1.5 text-xs font-semibold text-muted-foreground">HISTORIAL DE ENVÍOS</p>
                  <ul className="space-y-1.5">
                    {inv.submissions.map((s) => (
                      <li key={s.id} className="rounded border p-2 text-xs">
                        <div className="flex items-center justify-between">
                          <Badge variant={s.status === "SUCCEEDED" ? "success" : s.status === "FAILED" ? "destructive" : "warning"}>{s.status}</Badge>
                          <span className="text-muted-foreground">{s.attempts}/{s.maxAttempts} intentos</span>
                        </div>
                        {s.lastError ? <p className="mt-1 line-clamp-2 text-destructive">{s.lastError}</p> : null}
                        <p className="mt-1 text-muted-foreground">{new Date(s.createdAt).toLocaleString("es-HN")}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {inv.status === "PENDING" && inv.submissions.length === 0 ? (
                <p className="mt-2 rounded bg-warning/10 p-2 text-xs text-warning">Sin proveedor fiscal configurado: la factura permanece pendiente (no se simulan autorizaciones). Configura el proveedor en Ajustes → Fiscal.</p>
              ) : null}
            </Card>
          ) : null}

          {inv.voidedReason ? (
            <Card className="p-4 text-sm"><p className="font-semibold text-destructive">Anulada</p><p className="text-muted-foreground">{inv.voidedReason}</p></Card>
          ) : null}
          {inv.notes ? <Card className="p-4 text-sm text-muted-foreground">“{inv.notes}”</Card> : null}
        </div>
      </div>

      <Dialog open={voidOpen} onClose={() => setVoidOpen(false)} title="Anular factura" size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Motivo *</Label><Input value={voidReason} onChange={(e) => setVoidReason(e.target.value)} /></div>
          <Button variant="destructive" className="w-full" onClick={doVoid} disabled={busy || voidReason.length < 3}>Anular</Button>
        </div>
      </Dialog>

      <Dialog open={ncOpen} onClose={() => setNcOpen(false)} title="Nota de crédito" description="Se creará una nota de crédito fiscal vinculada a esta factura" size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Motivo *</Label><Textarea rows={2} value={ncReason} onChange={(e) => setNcReason(e.target.value)} /></div>
          <Button className="w-full" onClick={doCreditNote} disabled={busy || ncReason.length < 3}><Loader2 className={busy ? "h-4 w-4 animate-spin" : "hidden"} /> Crear nota de crédito</Button>
        </div>
      </Dialog>
    </div>
  );
}
