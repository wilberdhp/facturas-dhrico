"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Money } from "@/components/shared/money";
import { apiGet } from "@/lib/client/api-client";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar,
} from "recharts";
import { DollarSign, ReceiptText, TrendingUp, PackageOpen, AlertTriangle, FileWarning } from "lucide-react";

interface Summary {
  period: { from: string; to: string };
  displayCurrency: { code: string; symbol: string; decimals: number };
  conversion: { applied: boolean; rate?: string; note?: string };
  totals: {
    salesCount: number; revenue: string; taxCollected: string; refunds: string;
    grossProfitEstimate: string; pendingInvoicesTotal: string; pendingInvoicesByStatus: Record<string, number>;
  };
  salesByDay: Array<{ day: string; revenue: string; count: number }>;
  topProducts: Array<{ name: string; quantity: string; revenue: string }>;
  paymentMethods: Array<{ method: string; amount: string }>;
  lowStock: Array<{ productName: string; sku: string | null; quantity: string; threshold: string }>;
}

const METHOD_LABELS: Record<string, string> = { CASH: "Efectivo", CARD: "Tarjeta", BANK_TRANSFER: "Transferencia", MOBILE: "Móvil", OTHER: "Otro" };

export default function DashboardPage() {
  const [days, setDays] = useState(30);
  const { data, isLoading } = useQuery({
    queryKey: ["reports-summary", days],
    queryFn: () => apiGet<Summary>(`/api/reports/summary?days=${days}`),
  });

  if (isLoading || !data) {
    return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{[...Array(4)].map((_, i) => <Card key={i} className="h-28 animate-pulse bg-muted" />)}</div>;
  }

  const cur = data.displayCurrency;
  const chartData = data.salesByDay.map((d) => ({ ...d, revenue: Number(d.revenue), label: d.day.slice(5) }));
  const methodData = data.paymentMethods.map((m) => ({ name: METHOD_LABELS[m.method] ?? m.method, amount: Number(m.amount) }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Últimos {days} días · {new Date(data.period.from).toLocaleDateString("es-HN")} — {new Date(data.period.to).toLocaleDateString("es-HN")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="w-40">
            <option value={7}>Últimos 7 días</option>
            <option value={30}>Últimos 30 días</option>
            <option value={90}>Últimos 90 días</option>
          </Select>
        </div>
      </div>

      {data.conversion.applied ? (
        <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">⚠️ {data.conversion.note} (tasa: {data.conversion.rate})</p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Ingresos</p>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold"><Money amount={data.totals.revenue} symbol={cur.symbol} decimals={cur.decimals} /></p>
          <p className="text-xs text-muted-foreground">{data.totals.salesCount} ventas</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Ganancia bruta est.</p>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold text-success"><Money amount={data.totals.grossProfitEstimate} symbol={cur.symbol} decimals={cur.decimals} /></p>
          <p className="text-xs text-muted-foreground">Impuestos: <Money amount={data.totals.taxCollected} symbol={cur.symbol} decimals={cur.decimals} /></p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Facturas pendientes</p>
            <FileWarning className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold text-warning"><Money amount={data.totals.pendingInvoicesTotal} symbol={cur.symbol} decimals={cur.decimals} /></p>
          <Link href="/invoices" className="text-xs text-primary hover:underline">Ver facturas</Link>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Devoluciones</p>
            <ReceiptText className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold text-destructive"><Money amount={data.totals.refunds} symbol={cur.symbol} decimals={cur.decimals} /></p>
          <p className="text-xs text-muted-foreground">Del período</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-semibold">Ventas por día</h2>
          {chartData.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Sin ventas en el período</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" fontSize={11} />
                <YAxis fontSize={11} width={60} />
                <Tooltip formatter={(v) => `${cur.symbol}${Number(v).toFixed(cur.decimals)}`} />
                <Line type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-semibold">Métodos de pago</h2>
          {methodData.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Sin pagos en el período</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={methodData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} width={60} />
                <Tooltip formatter={(v) => `${cur.symbol}${Number(v).toFixed(cur.decimals)}`} />
                <Bar dataKey="amount" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><PackageOpen className="h-4 w-4" /> Productos más vendidos</h2>
          {data.topProducts.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Sin datos</p>
          ) : (
            <ul className="space-y-2">
              {data.topProducts.map((p, i) => (
                <li key={i} className="flex items-center justify-between text-sm">
                  <span className="min-w-0 truncate">{p.name} <span className="text-muted-foreground">×{Number(p.quantity)}</span></span>
                  <Money amount={p.revenue} symbol={cur.symbol} decimals={cur.decimals} className="font-medium" />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-warning"><AlertTriangle className="h-4 w-4" /> Stock bajo</h2>
          {data.lowStock.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Todo en orden</p>
          ) : (
            <ul className="space-y-2">
              {data.lowStock.map((p, i) => (
                <li key={i} className="flex items-center justify-between text-sm">
                  <span className="min-w-0 truncate">{p.productName} <span className="text-muted-foreground">{p.sku ?? ""}</span></span>
                  <span className="text-destructive font-medium">{p.quantity} / min {p.threshold}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
