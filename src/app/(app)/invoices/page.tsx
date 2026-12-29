"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiGet, type Paged } from "@/lib/client/api-client";
import { Input, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, THead, TBody, EmptyState } from "@/components/ui/table";
import { InvoiceStatusBadge } from "@/components/shared/status-badge";
import { Money } from "@/components/shared/money";
import { Search, Loader2, ReceiptText } from "lucide-react";

interface InvoiceRow {
  id: string; type: string; documentType: string; series: string; number: string; status: string; issueDate: string;
  currencySymbol: string; total: string; customerName: string | null; saleNumber: string | null; externalId: string | null;
}

export default function InvoicesPage() {
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");

  const query = new URLSearchParams({ pageSize: "50" });
  if (q) query.set("q", q);
  if (type) query.set("type", type);
  if (status) query.set("status", status);

  const { data, isLoading } = useQuery({
    queryKey: ["invoices", q, type, status],
    queryFn: () => apiGet<Paged<InvoiceRow>>(`/api/invoices?${query.toString()}`),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Facturas</h1>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="w-56 pl-8" placeholder="Buscar por número…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select className="w-44" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Ambos tipos</option>
          <option value="COMMERCIAL">Comercial</option>
          <option value="FISCAL">Fiscal</option>
        </Select>
        <Select className="w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Cualquier estado</option>
          <option value="ISSUED">Emitida</option>
          <option value="PENDING">Pendiente fiscal</option>
          <option value="SUBMITTED">Enviada</option>
          <option value="AUTHORIZED">Autorizada</option>
          <option value="REJECTED">Rechazada</option>
          <option value="VOIDED">Anulada</option>
          <option value="CANCELLED">Cancelada</option>
        </Select>
      </div>

      <Card className="p-0">
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (data?.data ?? []).length === 0 ? (
          <EmptyState icon={<ReceiptText className="h-10 w-10" />} title="Sin facturas" description="Emite facturas desde el POS o desde el detalle de una venta." />
        ) : (
          <Table>
            <THead><tr><th>Número</th><th>Tipo</th><th>Cliente</th><th>Fecha</th><th className="text-right">Total</th><th>Estado</th></tr></THead>
            <TBody>
              {(data?.data ?? []).map((inv) => (
                <tr key={inv.id}>
                  <td>
                    <Link href={`/invoices/${inv.id}`} className="font-medium text-primary hover:underline">{inv.series}-{inv.number}</Link>
                    {inv.saleNumber ? <p className="text-xs text-muted-foreground">venta {inv.saleNumber}</p> : null}
                  </td>
                  <td>
                    {inv.documentType === "CREDIT_NOTE"
                      ? <span className="text-xs font-medium text-destructive">Nota de crédito</span>
                      : inv.type === "FISCAL" ? "Fiscal" : "Comercial"}
                  </td>
                  <td>{inv.customerName ?? "—"}</td>
                  <td className="whitespace-nowrap text-muted-foreground">{new Date(inv.issueDate).toLocaleString("es-HN")}</td>
                  <td className="text-right font-semibold"><Money amount={inv.total} symbol={inv.currencySymbol} /></td>
                  <td><InvoiceStatusBadge status={inv.status} /></td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
