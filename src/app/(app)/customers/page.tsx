"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPost, apiPatch, ApiClientError, type Paged } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Table, THead, TBody, EmptyState } from "@/components/ui/table";
import { Users, Pencil, Search, Loader2, Eye, Plus } from "lucide-react";

interface CustomerRow { id: string; name: string; email: string | null; phone: string | null; taxId: string | null; isActive: boolean }

const emptyForm = { name: "", email: "", phone: "", taxId: "", address: "", notes: "" };

export default function CustomersPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const customers = useQuery({
    queryKey: ["customers", q],
    queryFn: () => apiGet<Paged<CustomerRow>>(`/api/customers?q=${encodeURIComponent(q)}&pageSize=50`),
  });

  const openEdit = (c: CustomerRow) => {
    setEditId(c.id);
    setForm({ name: c.name, email: c.email ?? "", phone: c.phone ?? "", taxId: c.taxId ?? "", address: "", notes: "" });
    setOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = { name: form.name, email: form.email || null, phone: form.phone || null, taxId: form.taxId || null, address: form.address || null, notes: form.notes || null };
      if (editId) await apiPatch(`/api/customers/${editId}`, body);
      else await apiPost("/api/customers", body);
      toast.success(editId ? "Cliente actualizado" : "Cliente creado");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["customers"] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Clientes</h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="w-56 pl-8" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button size="sm" onClick={() => { setEditId(null); setForm(emptyForm); setOpen(true); }}><Plus /> Nuevo</Button>
        </div>
      </div>

      <Card className="p-0">
        {customers.isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (customers.data?.data ?? []).length === 0 ? (
          <EmptyState icon={<Users className="h-10 w-10" />} title="Sin clientes" description="Los clientes pertenecen a este negocio y mantienen su historial independiente." />
        ) : (
          <Table>
            <THead><tr><th>Cliente</th><th>Contacto</th><th>RNC/NIT</th><th>Estado</th><th className="text-right">Acciones</th></tr></THead>
            <TBody>
              {(customers.data?.data ?? []).map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.name}</td>
                  <td className="text-muted-foreground">{[c.email, c.phone].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="text-muted-foreground">{c.taxId ?? "—"}</td>
                  <td>{c.isActive ? "Activo" : "Inactivo"}</td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Link href={`/customers/${c.id}`}><Button variant="ghost" size="icon" aria-label="Ver"><Eye className="h-4 w-4" /></Button></Link>
                      <Button variant="ghost" size="icon" onClick={() => openEdit(c)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <Dialog open={open} onClose={() => setOpen(false)} title={editId ? "Editar cliente" : "Nuevo cliente"}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2"><Label>Nombre *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Teléfono</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>RNC/NIT</Label><Input value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Dirección</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving || !form.name}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Guardar</Button>
        </div>
      </Dialog>
    </div>
  );
}
