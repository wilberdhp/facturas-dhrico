"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiGet, type Paged } from "@/lib/client/api-client";
import { Input, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, THead, TBody, EmptyState } from "@/components/ui/table";
import { PaymentStatusBadge, SaleStatusBadge } from "@/components/shared/status-badge";
import { Money } from "@/components/shared/money";
import { Search, Loader2, CreditCard } from "lucide-react";
import LinkButton from "@/components/shared/link-button";

interface SaleRow {
  id: string; number: string; customerName: string | null; sellerName: string; currencySymbol: string;
  total: string; totalInPrimary: string; paidTotal: string; paymentStatus: string; status: string; createdAt: string;
}

const datePresets = [
  { value: "7", label: "7 días" },
  { value: "30", label: "30 días" },
  { value: "90", label: "90 días" },
  { value: "all", label: "Todo" },
];

export default function SalesPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("COMPLETED");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [days, setDays] = useState("30");

  const from = days !== "all" ? new Date(Date.now() - Number(days) * 86400000).toISOString() : undefined;
  const query = new URLSearchParams({ pageSize: "50" });
  if (q) query.set("q", q);
  if (status !== "ALL") query.set("status", status);
  if (paymentStatus) query.set("paymentStatus", paymentStatus);
  if (from) query.set("from", from);

  const { data, isLoading } = useQuery({
    queryKey: ["sales", q, status, paymentStatus, days],
    queryFn: () => apiGet<Paged<SaleRow>>(`/api/sales?${query.toString()}`),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Ventas</h1>
        <LinkButton href="/pos">Ir al POS</LinkButton>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="w-56 pl-8" placeholder="Buscar por número o cliente…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select className="w-40" value={days} onChange={(e) => setDays(e.target.value)}>
          {datePresets.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </Select>
        <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="COMPLETED">Completadas</option>
          <option value="VOIDED">Anuladas</option>
          <option value="ALL">Todas</option>
        </Select>
        <Select className="w-40" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)}>
          <option value="">Cualquier pago</option>
          <option value="PAID">Pagadas</option>
          <option value="PARTIAL">Parciales</option>
          <option value="UNPAID">Sin pagar</option>
        </Select>
      </div>

      <Card className="p-0">
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (data?.data ?? []).length === 0 ? (
          <EmptyState icon={<CreditCard className="h-10 w-10" />} title="Sin ventas" description="Las ventas confirmadas en el POS aparecen aquí." />
        ) : (
          <Table>
            <THead><tr><th>Número</th><th>Cliente</th><th>Vendedor</th><th>Fecha</th><th className="text-right">Total</th><th>Pago</th><th>Estado</th></tr></THead>
            <TBody>
              {(data?.data ?? []).map((s) => (
                <tr key={s.id}>
                  <td><Link href={`/sales/${s.id}`} className="font-medium text-primary hover:underline">{s.number}</Link></td>
                  <td>{s.customerName ?? "Cliente general"}</td>
                  <td className="text-muted-foreground">{s.sellerName}</td>
                  <td className="whitespace-nowrap text-muted-foreground">{new Date(s.createdAt).toLocaleString("es-HN")}</td>
                  <td className="text-right font-semibold"><Money amount={s.total} symbol={s.currencySymbol} /></td>
                  <td><PaymentStatusBadge status={s.paymentStatus} /></td>
                  <td><SaleStatusBadge status={s.status} /></td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
