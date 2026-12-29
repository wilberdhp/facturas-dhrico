"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPost, ApiClientError } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Table, THead, TBody } from "@/components/ui/table";
import { Badge } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { Loader2, Calculator, ArrowDownCircle, ArrowUpCircle, History } from "lucide-react";
import { formatDate } from "@/lib/utils";

interface Session {
  open: boolean;
  register?: { id: string; name: string; openingAmount: string; currencyId: string; openedAt: string };
  expected?: string;
  movements?: Array<{ id: string; type: string; amount: string; reason: string; refType: string | null; userName: string | null; createdAt: string }>;
}
interface SessionHistory { id: string; name: string; status: string; openingAmount: string; closingAmount: string | null; expectedAmount: string | null; currencyId: string; openedAt: string; closedAt: string | null; openedByName: string; closedByName: string | null }

export default function CashPage() {
  const qc = useQueryClient();
  const [openDialog, setOpenDialog] = useState<"open" | "close" | "movement" | null>(null);
  const [form, setForm] = useState({ opening: "0", closing: "", type: "IN", amount: "", reason: "", notes: "" });
  const [showHistory, setShowHistory] = useState(false);
  const [busy, setBusy] = useState(false);

  const session = useQuery({ queryKey: ["cash"], queryFn: () => apiGet<Session>("/api/cash") });
  const history = useQuery({ queryKey: ["cash-history"], queryFn: () => apiGet<{ data: SessionHistory[] }>("/api/cash?history=true"), enabled: showHistory });

  const run = async (path: string, body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      await apiPost(path, body);
      toast.success(msg);
      setOpenDialog(null);
      qc.invalidateQueries({ queryKey: ["cash"] });
      qc.invalidateQueries({ queryKey: ["cash-history"] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    } finally { setBusy(false); }
  };

  if (session.isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  const s = session.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Caja</h1>
        <Button variant="outline" size="sm" onClick={() => setShowHistory(!showHistory)}><History className="h-4 w-4" /> {showHistory ? "Ver sesión actual" : "Ver historial"}</Button>
      </div>

      {showHistory ? (
        <Card className="p-0">
          <Table>
            <THead><tr><th>Caja</th><th>Estado</th><th>Apertura</th><th className="text-right">Apertura</th><th className="text-right">Esperado</th><th className="text-right">Contado</th><th>Dif.</th></tr></THead>
            <TBody>
              {(history.data?.data ?? []).map((r) => {
                const diff = r.expectedAmount != null && r.closingAmount != null ? Number(r.closingAmount) - Number(r.expectedAmount) : null;
                return (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td><Badge variant={r.status === "OPEN" ? "success" : "secondary"}>{r.status === "OPEN" ? "Abierta" : "Cerrada"}</Badge></td>
                    <td className="whitespace-nowrap text-muted-foreground">{formatDate(r.openedAt)}</td>
                    <td className="text-right"><Money amount={r.openingAmount} /></td>
                    <td className="text-right">{r.expectedAmount ? <Money amount={r.expectedAmount} /> : "—"}</td>
                    <td className="text-right">{r.closingAmount ? <Money amount={r.closingAmount} /> : "—"}</td>
                    <td className={`text-right ${diff && diff !== 0 ? "font-semibold text-destructive" : ""}`}>{diff === null ? "—" : diff.toFixed(2)}</td>
                  </tr>
                );
              })}
              {(history.data?.data ?? []).length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">Sin sesiones</td></tr> : null}
            </TBody>
          </Table>
        </Card>
      ) : !s?.open ? (
        <Card className="p-8 text-center">
          <Calculator className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="font-medium">No hay caja abierta</p>
          <p className="mb-4 text-sm text-muted-foreground">Abre una sesión para registrar ventas en efectivo y movimientos de caja.</p>
          <Button onClick={() => { setForm({ ...form, opening: "0" }); setOpenDialog("open"); }}>Abrir caja</Button>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card className="p-4">
              <p className="text-sm text-muted-foreground">Sesión abierta</p>
              <p className="text-lg font-semibold">{s.register?.name}</p>
              <p className="text-xs text-muted-foreground">{s.register ? formatDate(s.register.openedAt) : ""}</p>
            </Card>
            <Card className="p-4">
              <p className="text-sm text-muted-foreground">Apertura</p>
              <p className="text-lg font-semibold"><Money amount={s.register?.openingAmount ?? "0"} /></p>
            </Card>
            <Card className="p-4">
              <p className="text-sm text-muted-foreground">Esperado en caja</p>
              <p className="text-2xl font-bold text-success"><Money amount={s.expected ?? "0"} symbol="" /></p>
            </Card>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setForm({ ...form, type: "IN", amount: "", reason: "" }); setOpenDialog("movement"); }}><ArrowDownCircle className="h-4 w-4" /> Entrada</Button>
            <Button variant="outline" onClick={() => { setForm({ ...form, type: "OUT", amount: "", reason: "" }); setOpenDialog("movement"); }}><ArrowUpCircle className="h-4 w-4" /> Salida</Button>
            <Button variant="secondary" className="ml-auto" onClick={() => { setForm({ ...form, closing: s.expected ?? "" }); setOpenDialog("close"); }}>Cerrar caja</Button>
          </div>

          <Card className="p-0">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Movimientos de la sesión</h2>
            <Table>
              <THead><tr><th>Fecha</th><th>Tipo</th><th>Motivo</th><th>Ref.</th><th>Usuario</th><th className="text-right">Importe</th></tr></THead>
              <TBody>
                {(s.movements ?? []).length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">Sin movimientos</td></tr>
                ) : (s.movements ?? []).map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap text-muted-foreground">{formatDate(m.createdAt)}</td>
                    <td><Badge variant={m.type === "IN" ? "success" : "destructive"}>{m.type === "IN" ? "Entrada" : "Salida"}</Badge></td>
                    <td>{m.reason}</td>
                    <td className="text-muted-foreground">{m.refType ?? ""}</td>
                    <td className="text-muted-foreground">{m.userName ?? ""}</td>
                    <td className={`text-right font-medium ${m.type === "OUT" ? "text-destructive" : "text-success"}`}><Money amount={m.type === "OUT" ? -Number(m.amount) : m.amount} /></td>
                  </tr>
                ))}
              </TBody>
            </Table>
          </Card>
        </>
      )}

      <Dialog open={openDialog === "open"} onClose={() => setOpenDialog(null)} title="Abrir caja" size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Fondo inicial</Label><Input type="number" step="0.01" min={0} value={form.opening} onChange={(e) => setForm({ ...form, opening: e.target.value })} /></div>
          <Button className="w-full" onClick={() => run("/api/cash/open", { openingAmount: form.opening || "0" }, "Caja abierta")} disabled={busy}>Abrir</Button>
        </div>
      </Dialog>

      <Dialog open={openDialog === "close"} onClose={() => setOpenDialog(null)} title="Cerrar caja" description={`Esperado: ${s?.expected ?? ""}`} size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Conteo físico</Label><Input type="number" step="0.01" value={form.closing} onChange={(e) => setForm({ ...form, closing: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Notas</Label><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <Button className="w-full" onClick={() => run("/api/cash/close", { closingAmount: form.closing, notes: form.notes || undefined }, "Caja cerrada")} disabled={busy || !form.closing}>Cerrar</Button>
        </div>
      </Dialog>

      <Dialog open={openDialog === "movement"} onClose={() => setOpenDialog(null)} title={form.type === "IN" ? "Entrada de caja" : "Salida de caja"} size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Importe</Label><Input type="number" step="0.01" min={0.01} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Motivo *</Label><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Retiro, gasto, depósito…" /></div>
          <Button className="w-full" onClick={() => run("/api/cash/movements", { type: form.type, amount: form.amount, reason: form.reason }, "Movimiento registrado")} disabled={busy || !form.reason || !(parseFloat(form.amount) > 0)}>Registrar</Button>
        </div>
      </Dialog>
    </div>
  );
}
