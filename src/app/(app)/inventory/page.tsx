"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPost, ApiClientError, type Paged } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Table, THead, TBody } from "@/components/ui/table";
import { Badge } from "@/components/ui/card";
import { Boxes, Loader2, SlidersHorizontal } from "lucide-react";
import { formatDate } from "@/lib/utils";

interface InventoryRow { productId: string; name: string; sku: string | null; unit: string; quantity: string; lowStockThreshold: string; isLow: boolean }
interface MovementRow { id: string; productName: string; sku: string | null; type: string; refType: string; quantity: string; balanceAfter: string; note: string | null; userName: string | null; createdAt: string }

export default function InventoryPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"stock" | "movements">("stock");
  const [q, setQ] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [adjustFor, setAdjustFor] = useState<InventoryRow | null>(null);
  const [adjustForm, setAdjustForm] = useState({ delta: "", reason: "" });

  const stock = useQuery({
    queryKey: ["inventory", q, lowOnly],
    queryFn: () => apiGet<Paged<InventoryRow>>(`/api/inventory?q=${encodeURIComponent(q)}${lowOnly ? "&lowStock=true" : ""}&pageSize=100`),
  });
  const movements = useQuery({
    queryKey: ["inventory-movements"],
    queryFn: () => apiGet<Paged<MovementRow>>("/api/inventory/movements?pageSize=50"),
    enabled: tab === "movements",
  });

  const submitAdjust = async () => {
    if (!adjustFor) return;
    try {
      await apiPost("/api/inventory/adjustments", { productId: adjustFor.productId, quantityDelta: adjustForm.delta, reason: adjustForm.reason });
      toast.success("Ajuste registrado");
      setAdjustFor(null);
      setAdjustForm({ delta: "", reason: "" });
      qc.invalidateQueries({ queryKey: ["inventory"] });
      qc.invalidateQueries({ queryKey: ["inventory-movements"] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error al ajustar");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Inventario</h1>
        <div className="flex gap-2">
          <Button size="sm" variant={tab === "stock" ? "default" : "outline"} onClick={() => setTab("stock")}>Stock</Button>
          <Button size="sm" variant={tab === "movements" ? "default" : "outline"} onClick={() => setTab("movements")}>Movimientos</Button>
        </div>
      </div>

      {tab === "stock" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input className="w-64" placeholder="Buscar producto…" value={q} onChange={(e) => setQ(e.target.value)} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
              Solo stock bajo
            </label>
          </div>
          <Card className="p-0">
            {stock.isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
              <Table>
                <THead><tr><th>Producto</th><th className="text-right">Stock</th><th className="text-right">Umbral</th><th>Estado</th><th className="text-right">Ajustar</th></tr></THead>
                <TBody>
                  {(stock.data?.data ?? []).length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-muted-foreground"><Boxes className="mx-auto mb-2 h-8 w-8" />Sin inventario</td></tr>
                  ) : (stock.data?.data ?? []).map((row) => (
                    <tr key={row.productId}>
                      <td><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.sku ?? ""}</p></td>
                      <td className="text-right font-semibold tabular-nums">{Number(row.quantity)} {row.unit}</td>
                      <td className="text-right text-muted-foreground">{Number(row.lowStockThreshold)}</td>
                      <td><Badge variant={Number(row.quantity) <= 0 ? "destructive" : row.isLow ? "warning" : "success"}>{Number(row.quantity) <= 0 ? "Sin stock" : row.isLow ? "Stock bajo" : "OK"}</Badge></td>
                      <td className="text-right"><Button variant="ghost" size="icon" onClick={() => setAdjustFor(row)}><SlidersHorizontal className="h-4 w-4" /></Button></td>
                    </tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </>
      ) : (
        <Card className="p-0">
          <Table>
            <THead><tr><th>Fecha</th><th>Producto</th><th>Tipo</th><th>Ref.</th><th className="text-right">Cantidad</th><th className="text-right">Saldo</th><th>Nota</th></tr></THead>
            <TBody>
              {movements.isLoading ? (
                <tr><td colSpan={7} className="py-12 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></td></tr>
              ) : (movements.data?.data ?? []).length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">Sin movimientos</td></tr>
              ) : (movements.data?.data ?? []).map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap text-muted-foreground">{formatDate(m.createdAt)}</td>
                  <td>{m.productName}</td>
                  <td><Badge variant={m.type === "IN" ? "success" : m.type === "OUT" ? "destructive" : "secondary"}>{m.type}</Badge></td>
                  <td className="text-muted-foreground">{m.refType}</td>
                  <td className="text-right tabular-nums">{Number(m.quantity)}</td>
                  <td className="text-right tabular-nums">{Number(m.balanceAfter)}</td>
                  <td className="max-w-[220px] truncate text-muted-foreground">{m.note ?? ""}</td>
                </tr>
              ))}
            </TBody>
          </Table>
        </Card>
      )}

      <Dialog open={!!adjustFor} onClose={() => setAdjustFor(null)} title="Ajuste de inventario" description={adjustFor?.name} size="sm">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Stock actual: <strong>{adjustFor ? Number(adjustFor.quantity) : 0}</strong></p>
          <div className="space-y-1.5">
            <Label>Cantidad (+ entra / − sale)</Label>
            <Input type="number" step="0.01" value={adjustForm.delta} onChange={(e) => setAdjustForm({ ...adjustForm, delta: e.target.value })} placeholder="p. ej. -3 o 10" />
          </div>
          <div className="space-y-1.5">
            <Label>Motivo *</Label>
            <Input value={adjustForm.reason} onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} placeholder="Conteo físico, merma, compra…" />
          </div>
          <Button className="w-full" onClick={submitAdjust} disabled={!adjustForm.reason || !adjustForm.delta}>Aplicar ajuste</Button>
        </div>
      </Dialog>
    </div>
  );
}
