"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { apiGet } from "@/lib/client/api-client";
import { Download, FileSpreadsheet } from "lucide-react";

interface Summary {
  period: { from: string; to: string };
  displayCurrency: { code: string; symbol: string; decimals: number };
  conversion: { applied: boolean; rate?: string; note?: string };
  totals: { salesCount: number; revenue: string; taxCollected: string; refunds: string; grossProfitEstimate: string; pendingInvoicesTotal: string };
  salesByDay: Array<{ day: string; revenue: string; count: number }>;
  topProducts: Array<{ name: string; quantity: string; revenue: string }>;
  paymentMethods: Array<{ method: string; amount: string }>;
}

export default function ReportsPage() {
  const [days, setDays] = useState(30);
  const [cur, setCur] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["reports-summary", days, cur],
    queryFn: () => apiGet<Summary>(`/api/reports/summary?days=${days}${cur ? `&currencyId=${cur}` : ""}`),
  });

  const currencies = useQuery({
    queryKey: ["currencies"],
    queryFn: () => apiGet<{ enabled: Array<{ code: string; isPrimary: boolean }> }>("/api/currencies"),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Informes</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="w-36">
            <option value={7}>7 días</option>
            <option value={30}>30 días</option>
            <option value={90}>90 días</option>
          </Select>
          <Select value={cur} onChange={(e) => setCur(e.target.value)} className="w-36" title="Moneda de visualización">
            <option value="">Moneda principal</option>
            {(currencies.data?.enabled ?? []).filter((c) => !c.isPrimary).map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
          </Select>
          <a href={`/api/reports/export?days=${days}${cur ? `&currencyId=${cur}` : ""}`}>
            <Button variant="outline" size="sm"><FileSpreadsheet className="h-4 w-4" /> Exportar Excel</Button>
          </a>
        </div>
      </div>

      {isLoading || !data ? (
        <Card className="h-40 animate-pulse bg-muted" />
      ) : (
        <>
          {data.conversion.applied ? (
            <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">⚠️ {data.conversion.note} (tasa: {data.conversion.rate}) — los históricos se recalculan siempre desde los registros originales</p>
          ) : null}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4"><p className="text-sm text-muted-foreground">Ingresos</p><p className="mt-1 text-xl font-bold"><Money amount={data.totals.revenue} symbol={data.displayCurrency.symbol} decimals={data.displayCurrency.decimals} /></p></Card>
            <Card className="p-4"><p className="text-sm text-muted-foreground">Impuestos</p><p className="mt-1 text-xl font-bold"><Money amount={data.totals.taxCollected} symbol={data.displayCurrency.symbol} decimals={data.displayCurrency.decimals} /></p></Card>
            <Card className="p-4"><p className="text-sm text-muted-foreground">Devoluciones</p><p className="mt-1 text-xl font-bold text-destructive"><Money amount={data.totals.refunds} symbol={data.displayCurrency.symbol} decimals={data.displayCurrency.decimals} /></p></Card>
            <Card className="p-4"><p className="text-sm text-muted-foreground">Ganancia est.</p><p className="mt-1 text-xl font-bold text-success"><Money amount={data.totals.grossProfitEstimate} symbol={data.displayCurrency.symbol} decimals={data.displayCurrency.decimals} /></p></Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-0">
              <h2 className="border-b px-4 py-3 text-sm font-semibold">Ventas por día</h2>
              <Table>
                <THead><tr><th>Día</th><th className="text-right">Ventas</th><th className="text-right">Ingresos</th></tr></THead>
                <TBody>
                  {data.salesByDay.length === 0 ? (
                    <tr><td colSpan={3} className="py-8 text-center text-muted-foreground">Sin datos</td></tr>
                  ) : data.salesByDay.map((d) => (
                    <tr key={d.day}>
                      <td>{d.day}</td>
                      <td className="text-right">{d.count}</td>
                      <td className="text-right"><Money amount={d.revenue} symbol={data.displayCurrency.symbol} decimals={data.displayCurrency.decimals} /></td>
                    </tr>
                  ))}
                </TBody>
              </Table>
            </Card>
            <div className="space-y-4">
              <Card className="p-0">
                <h2 className="border-b px-4 py-3 text-sm font-semibold">Productos más vendidos</h2>
                <Table>
                  <THead><tr><th>Producto</th><th className="text-right">Cant.</th><th className="text-right">Ingresos</th></tr></THead>
                  <TBody>
                    {data.topProducts.length === 0 ? (
                      <tr><td colSpan={3} className="py-8 text-center text-muted-foreground">Sin datos</td></tr>
                    ) : data.topProducts.map((p, i) => (
                      <tr key={i}>
                        <td className="max-w-[220px] truncate">{p.name}</td>
                        <td className="text-right">{Number(p.quantity)}</td>
                        <td className="text-right"><Money amount={p.revenue} symbol={data.displayCurrency.symbol} decimals={data.displayCurrency.decimals} /></td>
                      </tr>
                    ))}
                  </TBody>
                </Table>
              </Card>
              <Card className="p-0">
                <h2 className="border-b px-4 py-3 text-sm font-semibold">Métodos de pago</h2>
                <Table>
                  <THead><tr><th>Método</th><th className="text-right">Importe</th></tr></THead>
                  <TBody>
                    {data.paymentMethods.length === 0 ? (
                      <tr><td colSpan={2} className="py-8 text-center text-muted-foreground">Sin datos</td></tr>
                    ) : data.paymentMethods.map((m, i) => (
                      <tr key={i}>
                        <td>{m.method}</td>
                        <td className="text-right"><Money amount={m.amount} symbol={data.displayCurrency.symbol} decimals={data.displayCurrency.decimals} /></td>
                      </tr>
                    ))}
                  </TBody>
                </Table>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
