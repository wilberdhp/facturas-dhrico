"use client";

import { use, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { apiGet, apiPost, ApiClientError } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ReceiptText, Loader2, CheckCircle2 } from "lucide-react";

interface InvitationInfo {
  email: string; businessName: string; roleKeys: string[]; status: string; expiresAt: string;
}

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Propietario", ADMIN: "Administrador", SELLER: "Vendedor",
  INVENTORY_MANAGER: "Inventario", ACCOUNTANT: "Contador",
};

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [form, setForm] = useState({ name: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const { data: info, isLoading, error } = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => apiGet<InvitationInfo>(`/api/invitations/${token}`),
    retry: false,
  });

  const accept = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/invitations/${token}`, { name: form.name || undefined, password: form.password || undefined });
      setDone(true);
    } catch (e) {
      if (e instanceof ApiClientError && e.code === "EXISTING_ACCOUNT") {
        toast.info("Inicia sesión con tu cuenta y abre este enlace de nuevo");
        await signIn("credentials", { callbackUrl: `/invite/${token}` });
      } else {
        toast.error(e instanceof ApiClientError ? e.message : "Error al aceptar la invitación");
      }
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (error || !info) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <Card className="max-w-sm p-6 text-center"><p className="font-medium">Invitación no encontrada</p><p className="mt-1 text-sm text-muted-foreground">Verifica el enlace.</p></Card>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm p-6">
        <div className="mb-4 text-center">
          <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground"><ReceiptText className="h-5 w-5" /></div>
          <h1 className="text-lg font-bold">{info.businessName}</h1>
          <p className="text-sm text-muted-foreground">Invitación para <strong>{info.email}</strong></p>
          <p className="mt-1 text-xs text-muted-foreground">Roles: {info.roleKeys.map((r) => ROLE_LABELS[r] ?? r).join(", ")}</p>
        </div>

        {info.status !== "PENDING" ? (
          <p className="rounded-md bg-warning/10 p-3 text-center text-sm text-warning">Esta invitación está {info.status.toLowerCase()}</p>
        ) : done ? (
          <div className="text-center">
            <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-success" />
            <p className="mb-3 text-sm">¡Ya eres miembro del negocio!</p>
            <a href="/dashboard"><Button className="w-full">Ir al dashboard</Button></a>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">¿Ya tienes cuenta? Inicia sesión desde el botón; si no, crea tu contraseña.</p>
            <div className="space-y-1.5"><Label>Nombre (solo cuentas nuevas)</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Contraseña (solo cuentas nuevas)</Label><Input type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
            <Button className="w-full" onClick={accept} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Aceptar invitación</Button>
          </div>
        )}
      </Card>
    </main>
  );
}
