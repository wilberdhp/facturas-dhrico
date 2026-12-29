"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiGet, type Paged } from "@/lib/client/api-client";
import { Input, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, THead, TBody, EmptyState } from "@/components/ui/table";
import { MethodLabel } from "@/components/shared/status-badge";
import { Money } from "@/components/shared/money";
import { Search, Loader2, CreditCard } from "lucide-react";

interface PaymentRow {
  id: string; saleNumber: string | null; saleId: string | null; customerName: string | null;
  amount: string; currencySymbol: string; method: string; methodLabel: string | null; reference: string | null;
  status: string; convertedAmount: string; userName: string | null; paidAt: string;
}

export default function PaymentsPage() {
  const [q, setQ] = useState("");
  const [method, setMethod] = useState("");
  const query = new URLSearchParams({ pageSize: "50" });
  if (q) query.set("q", q);
  if (method) query.set("method", method);

  const { data, isLoading } = useQuery({
    queryKey: ["payments", q, method],
    queryFn: () => apiGet<Paged<PaymentRow>>(`/api/payments?${query.toString()}`),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Pagos</h1>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="w-56 pl-8" placeholder="Buscar por venta o referencia…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select className="w-44" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">Todos los métodos</option>
          <option value="CASH">Efectivo</option>
          <option value="CARD">Tarjeta</option>
          <option value="BANK_TRANSFER">Transferencia</option>
          <option value="MOBILE">Móvil</option>
          <option value="OTHER">Otro</option>
        </Select>
      </div>

      <Card className="p-0">
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (data?.data ?? []).length === 0 ? (
          <EmptyState icon={<CreditCard className="h-10 w-10" />} title="Sin pagos" />
        ) : (
          <Table>
            <THead><tr><th>Venta</th><th>Cliente</th><th>Método</th><th>Fecha</th><th className="text-right">Importe</th><th className="text-right">Convertido</th><th>Estado</th></tr></THead>
            <TBody>
              {(data?.data ?? []).map((p) => (
                <tr key={p.id}>
                  <td>{p.saleId ? <Link href={`/sales/${p.saleId}`} className="text-primary hover:underline">{p.saleNumber}</Link> : "—"}</td>
                  <td>{p.customerName ?? "—"}</td>
                  <td><MethodLabel method={p.method} />{p.reference ? <span className="text-muted-foreground"> · {p.reference}</span> : null}</td>
                  <td className="whitespace-nowrap text-muted-foreground">{new Date(p.paidAt).toLocaleString("es-HN")}</td>
                  <td className="text-right font-medium"><Money amount={p.amount} symbol={p.currencySymbol} /></td>
                  <td className="text-right text-muted-foreground"><Money amount={p.convertedAmount} /></td>
                  <td>{p.status === "COMPLETED" ? "Completado" : "Anulado"}</td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
