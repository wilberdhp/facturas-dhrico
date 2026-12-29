"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPost, ApiClientError } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Table, THead, TBody } from "@/components/ui/table";
import { PaymentStatusBadge, SaleStatusBadge, MethodLabel } from "@/components/shared/status-badge";
import { Money } from "@/components/shared/money";
import { usePermissions } from "@/lib/client/use-me";
import { ArrowLeft, Loader2, Ban, Undo2, ReceiptText } from "lucide-react";

interface SaleDetail {
  id: string; number: string; customer: { id: string; name: string } | null; sellerName: string;
  currency: { id: string; symbol: string; decimals: number }; subtotal: string; discountTotal: string; taxTotal: string; total: string;
  paidTotal: string; paymentStatus: string; status: string; notes: string | null; createdAt: string;
  items: Array<{ id: string; name: string; sku: string | null; quantity: string; unitPrice: string; discountRate: string; taxRate: string; lineTotal: string }>;
  payments: Array<{ id: string; amount: string; currencyId: string; currencySymbol: string; method: string; reference: string | null; status: string; paidAt: string }>;
  refunds: Array<{ id: string; kind: string; amount: string; method: string; restock: boolean; createdAt: string }>;
  invoices: Array<{ id: string; type: string; status: string; series: string; number: string }>;
}

export default function SaleDetailPage({ params }: { params: Promise<{ saleId: string }> }) {
  const { saleId } = use(params);
  const qc = useQueryClient();
  const { can } = usePermissions();
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundForm, setRefundForm] = useState<{ kind: "FULL" | "PARTIAL"; amount: string; method: string; restock: boolean; reason: string }>({ kind: "FULL", amount: "", method: "CASH", restock: false, reason: "" });
  const [busy, setBusy] = useState(false);

  const { data: sale, isLoading } = useQuery({
    queryKey: ["sale", saleId],
    queryFn: () => apiGet<SaleDetail>(`/api/sales/${saleId}`),
  });

  if (isLoading || !sale) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const activeInvoice = sale.invoices.find((i) => !["VOIDED", "CANCELLED"].includes(i.status));

  const doVoid = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/sales/${saleId}/void`, { reason: voidReason });
      toast.success("Venta anulada; inventario revertido");
      setVoidOpen(false);
      qc.invalidateQueries({ queryKey: ["sale", saleId] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  const doRefund = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/sales/${saleId}/refunds`, {
        kind: refundForm.kind,
        amount: refundForm.kind === "PARTIAL" ? refundForm.amount : undefined,
        method: refundForm.method,
        restock: refundForm.restock,
        reason: refundForm.reason || undefined,
      });
      toast.success("Devolución registrada");
      setRefundOpen(false);
      qc.invalidateQueries({ queryKey: ["sale", saleId] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  const issueInvoice = async (type: "COMMERCIAL" | "FISCAL") => {
    try {
      const inv = await apiPost<{ id: string }>(`/api/sales/${saleId}/invoices`, { type });
      toast.success(`Factura ${type === "FISCAL" ? "fiscal (pendiente de envío)" : "comercial"} emitida`);
      qc.invalidateQueries({ queryKey: ["sale", saleId] });
      return inv;
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/sales" className="rounded p-1.5 hover:bg-accent"><ArrowLeft className="h-4 w-4" /></Link>
        <h1 className="text-xl font-bold">{sale.number}</h1>
        <SaleStatusBadge status={sale.status} />
        <PaymentStatusBadge status={sale.paymentStatus} />
        <div className="ml-auto flex flex-wrap gap-2">
          {activeInvoice ? (
            <>
              <a href={`/api/invoices/${activeInvoice.id}/pdf`} target="_blank"><Button variant="outline" size="sm"><ReceiptText className="h-4 w-4" /> Factura A4</Button></a>
              <a href={`/api/invoices/${activeInvoice.id}/ticket`} target="_blank"><Button variant="outline" size="sm">Ticket</Button></a>
              <Link href={`/invoices/${activeInvoice.id}`}><Button variant="outline" size="sm">Ver factura</Button></Link>
            </>
          ) : can("invoices:create") && sale.status === "COMPLETED" ? (
            <>
              <Button variant="outline" size="sm" onClick={() => issueInvoice("COMMERCIAL")}>Emitir factura comercial</Button>
              {can("fiscal:submit") ? <Button variant="outline" size="sm" onClick={() => issueInvoice("FISCAL")}>Emitir factura fiscal</Button> : null}
            </>
          ) : null}
          {can("sales:refund") && sale.status === "COMPLETED" && Number(sale.paidTotal) > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => { setRefundForm({ kind: "FULL", amount: sale.paidTotal, method: "CASH", restock: false, reason: "" }); setRefundOpen(true); }}><Undo2 className="h-4 w-4" /> Devolución</Button>
          ) : null}
          {can("sales:void") && sale.status === "COMPLETED" ? (
            <Button variant="destructive" size="sm" onClick={() => setVoidOpen(true)}><Ban className="h-4 w-4" /> Anular</Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
        <Card className="p-0">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">Artículos</h2>
          <Table>
            <THead><tr><th>Producto</th><th className="text-right">Cant.</th><th className="text-right">P. unit.</th><th className="text-right">Desc.</th><th className="text-right">Imp.</th><th className="text-right">Total</th></tr></THead>
            <TBody>
              {sale.items.map((it) => (
                <tr key={it.id}>
                  <td><p className="font-medium">{it.name}</p><p className="text-xs text-muted-foreground">{it.sku ?? "personalizado"}</p></td>
                  <td className="text-right">{Number(it.quantity)}</td>
                  <td className="text-right"><Money amount={it.unitPrice} symbol={sale.currency.symbol} decimals={sale.currency.decimals} /></td>
                  <td className="text-right">{Number(it.discountRate)}%</td>
                  <td className="text-right">{Number(it.taxRate)}%</td>
                  <td className="text-right font-medium"><Money amount={it.lineTotal} symbol={sale.currency.symbol} decimals={sale.currency.decimals} /></td>
                </tr>
              ))}
            </TBody>
          </Table>
          <div className="border-t px-4 py-3 text-sm">
            <div className="ml-auto w-full max-w-xs space-y-1">
              <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><Money amount={sale.subtotal} symbol={sale.currency.symbol} decimals={sale.currency.decimals} /></div>
              {Number(sale.discountTotal) > 0 ? <div className="flex justify-between text-warning"><span>Descuentos</span><Money amount={-Number(sale.discountTotal)} symbol={sale.currency.symbol} decimals={sale.currency.decimals} /></div> : null}
              <div className="flex justify-between text-muted-foreground"><span>Impuestos</span><Money amount={sale.taxTotal} symbol={sale.currency.symbol} decimals={sale.currency.decimals} /></div>
              <div className="flex justify-between border-t pt-1 text-base font-bold"><span>Total</span><Money amount={sale.total} symbol={sale.currency.symbol} decimals={sale.currency.decimals} /></div>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold">Información</h2>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Cliente</dt><dd>{sale.customer?.name ?? "Cliente general"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Vendedor</dt><dd>{sale.sellerName}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Fecha</dt><dd>{new Date(sale.createdAt).toLocaleString("es-HN")}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Moneda</dt><dd>{sale.currency.id}</dd></div>
              {sale.notes ? <div className="pt-1 text-muted-foreground">“{sale.notes}”</div> : null}
            </dl>
          </Card>
          <Card className="p-0">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Pagos</h2>
            <ul className="divide-y text-sm">
              {sale.payments.length === 0 ? <li className="px-4 py-3 text-muted-foreground">Sin pagos (venta a crédito)</li> : sale.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between px-4 py-2">
                  <span><MethodLabel method={p.method} /> <span className="text-muted-foreground">({p.currencyId})</span></span>
                  <span className="font-medium"><Money amount={p.amount} symbol={p.currencySymbol} /></span>
                </li>
              ))}
            </ul>
            <div className="border-t px-4 py-2 text-sm text-muted-foreground">Pagado: <strong className="text-foreground"><Money amount={sale.paidTotal} symbol={sale.currency.symbol} decimals={sale.currency.decimals} /></strong></div>
          </Card>
          {sale.refunds.length > 0 ? (
            <Card className="p-0">
              <h2 className="border-b px-4 py-3 text-sm font-semibold text-destructive">Devoluciones</h2>
              <ul className="divide-y text-sm">
                {sale.refunds.map((r) => (
                  <li key={r.id} className="flex items-center justify-between px-4 py-2">
                    <span>{r.kind === "FULL" ? "Total" : "Parcial"} · <MethodLabel method={r.method} />{r.restock ? " · reingreso" : ""}</span>
                    <span className="font-medium"><Money amount={-Number(r.amount)} symbol={sale.currency.symbol} decimals={sale.currency.decimals} /></span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>

      <Dialog open={voidOpen} onClose={() => setVoidOpen(false)} title="Anular venta" description="Se revertirá el inventario. Requiere permiso sales:void." size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Motivo *</Label><Input value={voidReason} onChange={(e) => setVoidReason(e.target.value)} /></div>
          <Button variant="destructive" className="w-full" onClick={doVoid} disabled={busy || voidReason.length < 3}><Loader2 className={busy ? "h-4 w-4 animate-spin" : "hidden"} /> Anular venta</Button>
        </div>
      </Dialog>

      <Dialog open={refundOpen} onClose={() => setRefundOpen(false)} title="Registrar devolución" size="sm">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={refundForm.kind} onChange={(e) => setRefundForm({ ...refundForm, kind: e.target.value as "FULL" | "PARTIAL", amount: e.target.value === "FULL" ? sale.paidTotal : "" })}>
                <option value="FULL">Total ({sale.currency.symbol}{Number(sale.paidTotal).toFixed(2)})</option>
                <option value="PARTIAL">Parcial</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Método</Label>
              <Select value={refundForm.method} onChange={(e) => setRefundForm({ ...refundForm, method: e.target.value })}>
                <option value="CASH">Efectivo</option><option value="CARD">Tarjeta</option><option value="BANK_TRANSFER">Transferencia</option><option value="MOBILE">Móvil</option><option value="OTHER">Otro</option>
              </Select>
            </div>
          </div>
          {refundForm.kind === "PARTIAL" ? (
            <div className="space-y-1.5"><Label>Importe ({sale.currency.id})</Label><Input type="number" step="0.01" min={0.01} max={Number(sale.paidTotal)} value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} /></div>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={refundForm.restock} disabled={refundForm.kind !== "FULL"} onChange={(e) => setRefundForm({ ...refundForm, restock: e.target.checked })} />
            Reingresar productos al inventario (solo total)
          </label>
          <div className="space-y-1.5"><Label>Motivo</Label><Input value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} /></div>
          <Button className="w-full" onClick={doRefund} disabled={busy || (refundForm.kind === "PARTIAL" && !(parseFloat(refundForm.amount) > 0))}><Loader2 className={busy ? "h-4 w-4 animate-spin" : "hidden"} /> Registrar devolución</Button>
        </div>
      </Dialog>
    </div>
  );
}
