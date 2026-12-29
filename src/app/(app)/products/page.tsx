"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPost, apiPatch, apiDelete, ApiClientError, type Paged } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Table, THead, TBody, EmptyState } from "@/components/ui/table";
import { Badge } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { Plus, Pencil, Archive, Search, Package, Loader2 } from "lucide-react";

interface ProductRow {
  id: string; name: string; sku: string | null; barcode: string | null; categoryId: string | null;
  category: { id: string; name: string } | null; unit: { id: string; name: string; symbol: string };
  purchasePrice: string | null; purchaseCurrencyId: string | null; salePrice: string; saleCurrencyId: string;
  taxRate: string; status: string; trackInventory: boolean; stock: string | null; lowStockThreshold: string | null;
}
interface CategoryRow { id: string; name: string; productCount: number }

const emptyForm = { name: "", sku: "", barcode: "", categoryId: "", unitKey: "", salePrice: "", purchasePrice: "", taxRate: "0", trackInventory: true, initialStock: "", lowStockThreshold: "5", description: "" };

export default function ProductsPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [editId, setEditId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [saving, setSaving] = useState(false);

  const products = useQuery({
    queryKey: ["products", q, status],
    queryFn: () => apiGet<Paged<ProductRow>>(`/api/products?q=${encodeURIComponent(q)}&status=${status}&pageSize=50`),
  });
  const units = useQuery({ queryKey: ["units"], queryFn: () => apiGet<Array<{ id: string; key: string; name: string; symbol: string }>>("/api/units"), staleTime: Infinity });
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => apiGet<CategoryRow[]>("/api/categories") });

  const openCreate = () => { setEditId(null); setForm(emptyForm); setFormOpen(true); };
  const openEdit = (p: ProductRow) => {
    setEditId(p.id);
    setForm({
      name: p.name, sku: p.sku ?? "", barcode: p.barcode ?? "", categoryId: p.categoryId ?? "",
      unitKey: "", salePrice: p.salePrice, purchasePrice: p.purchasePrice ?? "", taxRate: p.taxRate,
      trackInventory: p.trackInventory, initialStock: "", lowStockThreshold: p.lowStockThreshold ?? "5",
      description: "",
    });
    setFormOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const unitId = form.unitKey || (editId ? undefined : units.data?.find((u) => u.key === "unit")?.id);
      const body: Record<string, unknown> = {
        name: form.name,
        sku: form.sku || null,
        barcode: form.barcode || null,
        categoryId: form.categoryId || null,
        unitId,
        salePrice: form.salePrice,
        purchasePrice: form.purchasePrice || null,
        taxRate: form.taxRate || null,
        trackInventory: form.trackInventory,
        description: form.description || null,
      };
      if (!editId) {
        body.initialStock = form.initialStock || "0";
        body.lowStockThreshold = form.lowStockThreshold || "5";
      } else {
        body.lowStockThreshold = form.lowStockThreshold || "5";
      }
      if (editId) await apiPatch(`/api/products/${editId}`, body);
      else await apiPost("/api/products", body);
      toast.success(editId ? "Producto actualizado" : "Producto creado");
      setFormOpen(false);
      qc.invalidateQueries({ queryKey: ["products"] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const archive = async (p: ProductRow) => {
    try {
      await apiPatch(`/api/products/${p.id}`, { status: "ARCHIVED" });
      toast.success("Producto archivado");
      qc.invalidateQueries({ queryKey: ["products"] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    }
  };

  const createCategory = async () => {
    if (!newCat.trim()) return;
    try {
      await apiPost("/api/categories", { name: newCat.trim() });
      setNewCat("");
      qc.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Categoría creada");
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Productos</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="w-56 pl-8" placeholder="Buscar nombre, SKU, código…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36">
            <option value="ACTIVE">Activos</option>
            <option value="INACTIVE">Inactivos</option>
            <option value="ARCHIVED">Archivados</option>
            <option value="ALL">Todos</option>
          </Select>
          <Button variant="outline" size="sm" onClick={() => setCatOpen(true)}>Categorías</Button>
          <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> Nuevo producto</Button>
        </div>
      </div>

      <Card className="p-0">
        {products.isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (products.data?.data ?? []).length === 0 ? (
          <EmptyState icon={<Package className="h-10 w-10" />} title="Sin productos" description="Crea tu primer producto para venderlo en el POS." action={<Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> Nuevo producto</Button>} />
        ) : (
          <Table>
            <THead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th className="text-right">Stock</th><th>Estado</th><th className="text-right">Acciones</th></tr></THead>
            <TBody>
              {(products.data?.data ?? []).map((p) => (
                <tr key={p.id}>
                  <td>
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{[p.sku, p.barcode].filter(Boolean).join(" · ")}</p>
                  </td>
                  <td className="text-muted-foreground">{p.category?.name ?? "—"}</td>
                  <td><Money amount={p.salePrice} className="font-medium" /></td>
                  <td className="text-right">
                    {p.trackInventory && p.stock !== null ? (
                      <span className={Number(p.stock) <= Number(p.lowStockThreshold ?? 0) ? "font-semibold text-destructive" : ""}>{p.stock}</span>
                    ) : <span className="text-muted-foreground">n/a</span>}
                  </td>
                  <td><Badge variant={p.status === "ACTIVE" ? "success" : p.status === "INACTIVE" ? "secondary" : "outline"}>{p.status === "ACTIVE" ? "Activo" : p.status === "INACTIVE" ? "Inactivo" : "Archivado"}</Badge></td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(p)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                      {p.status !== "ARCHIVED" ? <Button variant="ghost" size="icon" onClick={() => archive(p)} aria-label="Archivar"><Archive className="h-4 w-4" /></Button> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <Dialog open={formOpen} onClose={() => setFormOpen(false)} title={editId ? "Editar producto" : "Nuevo producto"} size="lg">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2"><Label>Nombre *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>SKU</Label><Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Código de barras</Label><Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Categoría</Label>
            <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">Sin categoría</option>
              {(categories.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          {!editId ? (
            <div className="space-y-1.5"><Label>Unidad *</Label>
              <Select value={form.unitKey} onChange={(e) => setForm({ ...form, unitKey: e.target.value })}>
                <option value="">Seleccionar…</option>
                {(units.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.symbol})</option>)}
              </Select>
            </div>
          ) : <div />}
          <div className="space-y-1.5"><Label>Precio de venta *</Label><Input type="number" step="0.01" min={0} value={form.salePrice} onChange={(e) => setForm({ ...form, salePrice: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Precio de compra</Label><Input type="number" step="0.01" min={0} value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Impuesto %</Label><Input type="number" step="0.01" min={0} max={100} value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} /></div>
          {!editId ? (
            <>
              <div className="space-y-1.5"><Label>Stock inicial</Label><Input type="number" step="0.01" value={form.initialStock} onChange={(e) => setForm({ ...form, initialStock: e.target.value })} disabled={!form.trackInventory} /></div>
              <div className="space-y-1.5"><Label>Umbral stock bajo</Label><Input type="number" step="0.01" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} disabled={!form.trackInventory} /></div>
            </>
          ) : (
            <div className="space-y-1.5"><Label>Umbral stock bajo</Label><Input type="number" step="0.01" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} /></div>
          )}
          <div className="flex items-center gap-2 sm:col-span-2">
            <input id="trackInv" type="checkbox" checked={form.trackInventory} onChange={(e) => setForm({ ...form, trackInventory: e.target.checked })} />
            <Label htmlFor="trackInv">Controlar inventario</Label>
          </div>
          <div className="space-y-1.5 sm:col-span-2"><Label>Descripción</Label><Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setFormOpen(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving || !form.name || !form.salePrice}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Guardar</Button>
        </div>
      </Dialog>

      <Dialog open={catOpen} onClose={() => setCatOpen(false)} title="Categorías" size="sm">
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Nueva categoría" onKeyDown={(e) => e.key === "Enter" && createCategory()} />
            <Button onClick={createCategory}><Plus className="h-4 w-4" /></Button>
          </div>
          <ul className="divide-y text-sm">
            {(categories.data ?? []).map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2">
                {c.name}
                <span className="text-muted-foreground">{c.productCount} productos</span>
              </li>
            ))}
            {(categories.data ?? []).length === 0 ? <li className="py-3 text-center text-muted-foreground">Sin categorías</li> : null}
          </ul>
        </div>
      </Dialog>
    </div>
  );
}
