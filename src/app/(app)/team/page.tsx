"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPost, apiPatch, ApiClientError } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Table, THead, TBody } from "@/components/ui/table";
import { Badge } from "@/components/ui/card";
import { Loader2, UserPlus, Copy, Check } from "lucide-react";
import { formatDate } from "@/lib/utils";

interface MembersResponse {
  members: Array<{ membershipId: string; userId: string; name: string; email: string; isActive: boolean; joinedAt: string; roleKeys: string[] }>;
  roles: Array<{ key: string; name: string; isSystem: boolean; permissions: string[] }>;
}
interface InvitationRow { id: string; email: string; roleKeys: string[]; status: string; expiresAt: string; createdAt: string; token: string }

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Propietario", ADMIN: "Administrador", SELLER: "Vendedor",
  INVENTORY_MANAGER: "Inventario", ACCOUNTANT: "Contador",
};

export default function TeamPage() {
  const qc = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: "", roleKeys: ["SELLER"] });
  const [editMember, setEditMember] = useState<MembersResponse["members"][number] | null>(null);
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);

  const { data, isLoading } = useQuery({ queryKey: ["team"], queryFn: () => apiGet<MembersResponse>("/api/team/members") });

  const loadInvitations = async () => {
    try {
      const rows = await apiGet<InvitationRow[]>("/api/team/invitations");
      setInvitations(rows);
    } catch {}
  };

  const openInvitations = () => {
    setInviteOpen(true);
    loadInvitations();
  };

  const invite = async () => {
    setBusy(true);
    try {
      await apiPost("/api/team/invitations", { email: inviteForm.email, roleKeys: inviteForm.roleKeys });
      toast.success("Invitación creada — comparte el enlace");
      setInviteForm({ email: "", roleKeys: ["SELLER"] });
      loadInvitations();
      qc.invalidateQueries({ queryKey: ["team"] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    } finally { setBusy(false); }
  };

  const revoke = async (id: string) => {
    try {
      await apiPost(`/api/team/invitations/${id}/revoke`, {});
      loadInvitations();
      toast.success("Invitación revocada");
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    }
  };

  const copyLink = (token: string) => {
    const url = `${window.location.origin}/invite/${token}`;
    navigator.clipboard.writeText(url);
    setCopied(token);
    toast.success("Enlace copiado");
    setTimeout(() => setCopied(null), 2000);
  };

  const saveMember = async () => {
    if (!editMember) return;
    setBusy(true);
    try {
      await apiPatch(`/api/team/members/${editMember.membershipId}`, { roleKeys: editRoles });
      toast.success("Membresía actualizada");
      setEditMember(null);
      qc.invalidateQueries({ queryKey: ["team"] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    } finally { setBusy(false); }
  };

  const toggleActive = async (m: MembersResponse["members"][number]) => {
    try {
      await apiPatch(`/api/team/members/${m.membershipId}`, { isActive: !m.isActive });
      qc.invalidateQueries({ queryKey: ["team"] });
      toast.success(m.isActive ? "Membresía desactivada" : "Membresía activada");
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error");
    }
  };

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Equipo</h1>
        <Button size="sm" onClick={openInvitations}><UserPlus className="h-4 w-4" /> Invitar</Button>
      </div>

      <Card className="p-0">
        <Table>
          <THead><tr><th>Usuario</th><th>Roles</th><th>Ingreso</th><th>Estado</th><th className="text-right">Acciones</th></tr></THead>
          <TBody>
            {(data?.members ?? []).map((m) => (
              <tr key={m.membershipId}>
                <td><p className="font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{m.email}</p></td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {m.roleKeys.map((r) => <Badge key={r} variant={r === "OWNER" ? "default" : "secondary"}>{ROLE_LABELS[r] ?? r}</Badge>)}
                  </div>
                </td>
                <td className="text-muted-foreground">{formatDate(m.joinedAt, false)}</td>
                <td><Badge variant={m.isActive ? "success" : "outline"}>{m.isActive ? "Activa" : "Inactiva"}</Badge></td>
                <td className="text-right">
                  {m.roleKeys.includes("OWNER") ? (
                    <span className="text-xs text-muted-foreground">Propietario</span>
                  ) : (
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => { setEditMember(m); setEditRoles(m.roleKeys); }}>Roles</Button>
                      <Button variant="ghost" size="sm" onClick={() => toggleActive(m)}>{m.isActive ? "Desactivar" : "Activar"}</Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </TBody>
        </Table>
      </Card>

      <Card className="p-0">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Roles y permisos del negocio</h2>
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          {(data?.roles ?? []).map((r) => (
            <div key={r.key} className="rounded-md border p-3">
              <p className="text-sm font-medium">{r.name} <span className="text-xs text-muted-foreground">({r.key})</span></p>
              <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                {r.permissions.map((p) => <li key={p}>· {p}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </Card>

      <Dialog open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invitar al negocio" size="md">
        <div className="space-y-4">
          <div className="flex gap-2">
            <Input className="flex-1" type="email" placeholder="correo@ejemplo.com" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} />
            <Button onClick={invite} disabled={busy || !inviteForm.email}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Invitar</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {["ADMIN", "SELLER", "INVENTORY_MANAGER", "ACCOUNTANT"].map((r) => (
              <label key={r} className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm ${inviteForm.roleKeys.includes(r) ? "border-primary bg-accent" : ""}`}>
                <input
                  type="checkbox"
                  checked={inviteForm.roleKeys.includes(r)}
                  onChange={(e) => setInviteForm((f) => ({ ...f, roleKeys: e.target.checked ? [...f.roleKeys, r] : f.roleKeys.filter((k) => k !== r) }))}
                />
                {ROLE_LABELS[r]}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">El envío por email es una integración externa: comparte el enlace de invitación directamente.</p>
          <div className="border-t pt-3">
            <h3 className="mb-2 text-sm font-semibold">Invitaciones</h3>
            <ul className="space-y-2 text-sm">
              {invitations.length === 0 ? <li className="text-muted-foreground">Sin invitaciones</li> : invitations.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between rounded border p-2">
                  <div>
                    <p className="font-medium">{inv.email}</p>
                    <p className="text-xs text-muted-foreground">{inv.roleKeys.map((r) => ROLE_LABELS[r] ?? r).join(", ")} · vence {formatDate(inv.expiresAt, false)}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    {inv.status === "PENDING" ? (
                      <>
                        <Button variant="ghost" size="icon" onClick={() => copyLink(inv.token)} aria-label="Copiar enlace">
                          {copied === inv.token ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => revoke(inv.id)}>Revocar</Button>
                      </>
                    ) : (
                      <Badge variant={inv.status === "ACCEPTED" ? "success" : "outline"}>{inv.status}</Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Dialog>

      <Dialog open={!!editMember} onClose={() => setEditMember(null)} title={`Roles de ${editMember?.name}`} size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Roles</Label>
            <Select
              multiple
              className="h-32"
              value={editRoles}
              onChange={(e) => {
                const options = Array.from((e.target as HTMLSelectElement).selectedOptions).map((o) => o.value);
                setEditRoles(options);
              }}
            >
              {["ADMIN", "SELLER", "INVENTORY_MANAGER", "ACCOUNTANT"].map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </Select>
          </div>
          <Button className="w-full" onClick={saveMember} disabled={busy}>Guardar</Button>
        </div>
      </Dialog>
    </div>
  );
}
