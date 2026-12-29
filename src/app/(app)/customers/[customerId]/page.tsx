"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { apiGet } from "@/lib/client/api-client";
import { Card } from "@/components/ui/card";
import { Table, THead, TBody } from "@/components/ui/table";
import { PaymentStatusBadge, SaleStatusBadge } from "@/components/shared/status-badge";
import { Money } from "@/components/shared/money";
import { ArrowLeft, Loader2 } from "lucide-react";

interface CustomerDetail {
  id: string; name: string; email: string | null; phone: string | null; taxId: string | null; address: string | null; notes: string | null;
  summary: { salesCount: number; totalPurchases: string; lastSale: { id: string; number: string; createdAt: string; total: string; currencyId: string } | null };
  recentSales: Array<{ id: string; number: string; createdAt: string; total: string; currencyId: string; paymentStatus: string; status: string }>;
}

export default function CustomerDetailPage({ params }: { params: Promise<{ customerId: string }> }) {
  const { customerId } = use(params);
  const { data, isLoading } = useQuery({
    queryKey: ["customer", customerId],
    queryFn: () => apiGet<CustomerDetail>(`/api/customers/${customerId}`),
  });

  if (isLoading || !data) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/customers" className="rounded p-1.5 hover:bg-accent"><ArrowLeft className="h-4 w-4" /></Link>
        <div>
          <h1 className="text-xl font-bold">{data.name}</h1>
          <p className="text-sm text-muted-foreground">{[data.taxId, data.email, data.phone].filter(Boolean).join(" · ") || "Sin datos de contacto"}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-sm text-muted-foreground">Compras totales</p><p className="mt-1 text-xl font-bold">{data.summary.salesCount}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted-foreground">Facturado</p><p className="mt-1 text-xl font-bold"><Money amount={data.summary.totalPurchases} /></p></Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Última venta</p>
          {data.summary.lastSale ? (
            <Link href={`/sales/${data.summary.lastSale.id}`} className="mt-1 block text-sm text-primary hover:underline">
              {data.summary.lastSale.number} · {new Date(data.summary.lastSale.createdAt).toLocaleDateString("es-HN")}
            </Link>
          ) : <p className="mt-1 text-sm text-muted-foreground">—</p>}
        </Card>
      </div>

      <Card className="p-0">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Historial de ventas</h2>
        <Table>
          <THead><tr><th>Número</th><th>Fecha</th><th className="text-right">Total</th><th>Pago</th><th>Estado</th></tr></THead>
          <TBody>
            {data.recentSales.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">Sin ventas registradas</td></tr>
            ) : data.recentSales.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/sales/${s.id}`} className="text-primary hover:underline">{s.number}</Link></td>
                <td className="text-muted-foreground">{new Date(s.createdAt).toLocaleString("es-HN")}</td>
                <td className="text-right"><Money amount={s.total} /></td>
                <td><PaymentStatusBadge status={s.paymentStatus} /></td>
                <td><SaleStatusBadge status={s.status} /></td>
              </tr>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  );
}
