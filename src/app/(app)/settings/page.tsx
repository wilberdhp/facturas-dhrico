"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPatch, apiPut, apiPost, ApiClientError } from "@/lib/client/api-client";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/card";
import { Table, THead, TBody } from "@/components/ui/table";
import { Loader2, Save } from "lucide-react";

interface SettingsData {
  business: { name: string; slug: string; legalName: string | null; taxId: string | null; email: string | null; phone: string | null; address: string | null; country: string | null };
  settings: { timezone: string; locale: string; invoiceFooter: string | null; receiptFooter: string | null; allowNegativeStock: boolean; allowOverPayment: boolean; maxDiscountPercent: string; defaultTaxRate: string } | null;
  sequences: Array<{ type: string; series: string; prefix: string; nextNumber: number; padding: number; includeYear: boolean }>;
  taxes: Array<{ id: string; name: string; rate: string }>;
  currencies: Array<{ code: string; name: string; symbol: string; decimals: number; isPrimary: boolean; isActive: boolean }>;
}

interface FiscalConfig { providerKey: string | null; jurisdiction: string | null; isActive: boolean; hasCredentials: boolean; providers: Array<{ key: string; jurisdiction: string; name: string; canEmit: boolean }> }
interface RatesData { enabled: Array<{ code: string; isPrimary: boolean }>; rates: Array<{ baseCurrencyId: string; quoteCurrencyId: string; rate: string; source: string; validFrom: string }> }

export default function SettingsPage() {
  const qc = useQueryClient();
  const [business, setBusiness] = useState<SettingsData["business"] | null>(null);
  const [settingsForm, setSettingsForm] = useState<Record<string, string | boolean>>({});
  const [rateForm, setRateForm] = useState({ base: "", quote: "", rate: "" });
  const [fiscalForm, setFiscalForm] = useState<{ providerKey: string; jurisdiction: string; isActive: boolean; credentialsJson: string }>({ providerKey: "", jurisdiction: "", isActive: false, credentialsJson: "" });
  const [busy, setBusy] = useState(false);

  const { data } = useQuery({ queryKey: ["settings"], queryFn: () => apiGet<SettingsData>("/api/settings") });
  const fiscal = useQuery({ queryKey: ["fiscal-config"], queryFn: () => apiGet<FiscalConfig>("/api/fiscal/config") });
  const rates = useQuery({ queryKey: ["currencies"], queryFn: () => apiGet<RatesData>("/api/currencies") });

  useEffect(() => {
    if (data) {
      setBusiness(data.business);
      setSettingsForm({
        timezone: data.settings?.timezone ?? "UTC",
        maxDiscountPercent: data.settings?.maxDiscountPercent ?? "50",
        defaultTaxRate: data.settings?.defaultTaxRate ?? "0",
        allowNegativeStock: data.settings?.allowNegativeStock ?? false,
        allowOverPayment: data.settings?.allowOverPayment ?? false,
        invoiceFooter: data.settings?.invoiceFooter ?? "",
        receiptFooter: data.settings?.receiptFooter ?? "",
      });
    }
  }, [data]);

  useEffect(() => {
    if (fiscal.data) {
      setFiscalForm({
        providerKey: fiscal.data.providerKey ?? "manual",
        jurisdiction: fiscal.data.jurisdiction ?? "",
        isActive: fiscal.data.isActive,
        credentialsJson: "",
      });
    }
  }, [fiscal.data]);

  const saveBusiness = async () => {
    if (!business) return;
    setBusy(true);
    try {
      await apiPatch("/api/businesses", business);
      toast.success("Datos del negocio actualizados");
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch (e) { toast.error(e instanceof ApiClientError ? e.message : "Error"); } finally { setBusy(false); }
  };

  const saveSettings = async () => {
    setBusy(true);
    try {
      await apiPatch("/api/settings", {
        timezone: settingsForm.timezone,
        maxDiscountPercent: settingsForm.maxDiscountPercent,
        defaultTaxRate: settingsForm.defaultTaxRate,
        allowNegativeStock: settingsForm.allowNegativeStock,
        allowOverPayment: settingsForm.allowOverPayment,
        invoiceFooter: settingsForm.invoiceFooter || null,
        receiptFooter: settingsForm.receiptFooter || null,
      });
      toast.success("Ajustes guardados");
    } catch (e) { toast.error(e instanceof ApiClientError ? e.message : "Error"); } finally { setBusy(false); }
  };

  const saveRate = async () => {
    setBusy(true);
    try {
      await apiPost("/api/exchange-rates", { baseCurrencyId: rateForm.base, quoteCurrencyId: rateForm.quote, rate: rateForm.rate });
      toast.success(`Tasa ${rateForm.base}→${rateForm.quote} registrada`);
      setRateForm({ base: "", quote: "", rate: "" });
      qc.invalidateQueries({ queryKey: ["currencies"] });
    } catch (e) { toast.error(e instanceof ApiClientError ? e.message : "Error"); } finally { setBusy(false); }
  };

  const saveFiscal = async () => {
    setBusy(true);
    try {
      let credentials: Record<string, string> | null = null;
      if (fiscalForm.credentialsJson.trim()) {
        credentials = JSON.parse(fiscalForm.credentialsJson);
      }
      await apiPut("/api/fiscal/config", {
        providerKey: fiscalForm.providerKey || null,
        jurisdiction: fiscalForm.jurisdiction || null,
        isActive: fiscalForm.isActive,
        ...(credentials ? { credentials } : {}),
        settings: null,
      });
      toast.success("Configuración fiscal guardada");
      qc.invalidateQueries({ queryKey: ["fiscal-config"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally { setBusy(false); }
  };

  if (!data) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Ajustes</h1>

      <Card className="p-4">
        <h2 className="mb-3 font-semibold">Información del negocio</h2>
        {business ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Nombre comercial</Label><Input value={business.name} onChange={(e) => setBusiness({ ...business, name: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Razón social</Label><Input value={business.legalName ?? ""} onChange={(e) => setBusiness({ ...business, legalName: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>RNC/NIT</Label><Input value={business.taxId ?? ""} onChange={(e) => setBusiness({ ...business, taxId: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>País</Label><Input value={business.country ?? ""} onChange={(e) => setBusiness({ ...business, country: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Email</Label><Input value={business.email ?? ""} onChange={(e) => setBusiness({ ...business, email: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Teléfono</Label><Input value={business.phone ?? ""} onChange={(e) => setBusiness({ ...business, phone: e.target.value })} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Dirección</Label><Input value={business.address ?? ""} onChange={(e) => setBusiness({ ...business, address: e.target.value })} /></div>
            </div>
            <div className="mt-3 flex justify-end">
              <Button onClick={saveBusiness} disabled={busy}><Save className="h-4 w-4" /> Guardar</Button>
            </div>
          </>
        ) : null}
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 font-semibold">Operación</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Zona horaria</Label><Input value={String(settingsForm.timezone ?? "")} onChange={(e) => setSettingsForm({ ...settingsForm, timezone: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Descuento máximo (%)</Label><Input type="number" min={0} max={100} value={String(settingsForm.maxDiscountPercent ?? "")} onChange={(e) => setSettingsForm({ ...settingsForm, maxDiscountPercent: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Impuesto por defecto (%)</Label><Input type="number" min={0} max={100} value={String(settingsForm.defaultTaxRate ?? "")} onChange={(e) => setSettingsForm({ ...settingsForm, defaultTaxRate: e.target.value })} /></div>
          <div className="flex items-end gap-6 pb-2">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!settingsForm.allowNegativeStock} onChange={(e) => setSettingsForm({ ...settingsForm, allowNegativeStock: e.target.checked })} /> Permitir stock negativo</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!settingsForm.allowOverPayment} onChange={(e) => setSettingsForm({ ...settingsForm, allowOverPayment: e.target.checked })} /> Permitir sobrepago</label>
          </div>
          <div className="space-y-1.5"><Label>Pie de factura (A4)</Label><Textarea rows={2} value={String(settingsForm.invoiceFooter ?? "")} onChange={(e) => setSettingsForm({ ...settingsForm, invoiceFooter: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Pie de ticket</Label><Textarea rows={2} value={String(settingsForm.receiptFooter ?? "")} onChange={(e) => setSettingsForm({ ...settingsForm, receiptFooter: e.target.value })} /></div>
        </div>
        <div className="mt-3 flex justify-end"><Button onClick={saveSettings} disabled={busy}><Save className="h-4 w-4" /> Guardar</Button></div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-0">
          <h2 className="border-b px-4 py-3 font-semibold">Monedas y tipos de cambio</h2>
          <div className="p-4">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(data.currencies ?? []).map((c) => (
                <Badge key={c.code} variant={c.isPrimary ? "default" : "secondary"}>
                  {c.code} {c.symbol} · {c.decimals} dec.{c.isPrimary ? " · principal" : ""}{!c.isActive ? " · inactiva" : ""}
                </Badge>
              ))}
            </div>
            <Table>
              <THead><tr><th>Par</th><th>Tasa</th><th>Origen</th><th>Vigencia</th></tr></THead>
              <TBody>
                {(rates.data?.rates ?? []).length === 0 ? (
                  <tr><td colSpan={4} className="py-6 text-center text-sm text-muted-foreground">Sin tasas registradas</td></tr>
                ) : (rates.data?.rates ?? []).map((r, i) => (
                  <tr key={i}>
                    <td className="font-medium">{r.baseCurrencyId} → {r.quoteCurrencyId}</td>
                    <td className="tabular-nums">{Number(r.rate)}</td>
                    <td><Badge variant="outline">{r.source === "MANUAL" ? "Manual" : "Proveedor"}</Badge></td>
                    <td className="text-muted-foreground">{new Date(r.validFrom).toLocaleString("es-HN")}</td>
                  </tr>
                ))}
              </TBody>
            </Table>
            <div className="mt-3 grid grid-cols-[1fr_1fr_100px_auto] items-end gap-2">
              <div className="space-y-1"><Label className="text-xs">Base</Label>
                <Select value={rateForm.base} onChange={(e) => setRateForm({ ...rateForm, base: e.target.value })}>
                  <option value="">—</option>
                  {(rates.data?.enabled ?? []).map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </Select>
              </div>
              <div className="space-y-1"><Label className="text-xs">Cotización</Label>
                <Select value={rateForm.quote} onChange={(e) => setRateForm({ ...rateForm, quote: e.target.value })}>
                  <option value="">—</option>
                  {(rates.data?.enabled ?? []).map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </Select>
              </div>
              <div className="space-y-1"><Label className="text-xs">Tasa</Label><Input type="number" step="0.0001" min={0} value={rateForm.rate} onChange={(e) => setRateForm({ ...rateForm, rate: e.target.value })} /></div>
              <Button onClick={saveRate} disabled={busy || !rateForm.base || !rateForm.quote || !rateForm.rate}>Registrar</Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Semántica: 1 base = tasa × cotización. Las ventas históricas conservan la tasa aplicada en su momento.</p>
          </div>
        </Card>

        <Card className="p-0">
          <h2 className="border-b px-4 py-3 font-semibold">Numeración de documentos</h2>
          <Table>
            <THead><tr><th>Documento</th><th>Serie</th><th>Prefijo</th><th className="text-right">Siguiente</th></tr></THead>
            <TBody>
              {(data.sequences ?? []).map((s) => (
                <tr key={s.type}>
                  <td>{s.type === "SALE" ? "Ventas" : s.type === "COMMERCIAL_INVOICE" ? "Facturas comerciales" : "Facturas fiscales"}</td>
                  <td>{s.series}</td>
                  <td>{s.prefix}</td>
                  <td className="text-right tabular-nums">{s.nextNumber}</td>
                </tr>
              ))}
            </TBody>
          </Table>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-3 font-semibold">Facturación fiscal electrónica</h2>
        <p className="mb-3 rounded-md bg-muted p-3 text-xs text-muted-foreground">
          La emisión fiscal es por jurisdicción y proveedor. Mientras no haya un proveedor real configurado,
          las facturas fiscales permanecen <strong>PENDIENTES</strong>: la plataforma <strong>nunca simula autorizaciones</strong>.
          Agregar una integración (AFIP-AR, SUNAT-PE, …) = implementar `FiscalProvider` en `src/integrations/fiscal/providers/`.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Proveedor</Label>
            <Select value={fiscalForm.providerKey} onChange={(e) => setFiscalForm({ ...fiscalForm, providerKey: e.target.value })}>
              <option value="">Ninguno</option>
              {(fiscal.data?.providers ?? []).map((p) => (
                <option key={p.key} value={p.key}>{p.name}{p.canEmit ? "" : " (no emite)"}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5"><Label>Jurisdicción</Label><Input value={fiscalForm.jurisdiction} onChange={(e) => setFiscalForm({ ...fiscalForm, jurisdiction: e.target.value })} placeholder="HN, AR, PE…" /></div>
          <div className="space-y-1.5">
            <Label>Estado</Label>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input type="checkbox" checked={fiscalForm.isActive} onChange={(e) => setFiscalForm({ ...fiscalForm, isActive: e.target.checked })} />
              Facturación fiscal activa
            </label>
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label>Credenciales (JSON) — {fiscal.data?.hasCredentials ? "ya configuradas" : "sin configurar"}</Label>
            <Textarea rows={2} placeholder='{"certificado": "...", "cuit": "..."}' value={fiscalForm.credentialsJson} onChange={(e) => setFiscalForm({ ...fiscalForm, credentialsJson: e.target.value })} />
          </div>
        </div>
        <div className="mt-3 flex justify-end"><Button onClick={saveFiscal} disabled={busy}><Save className="h-4 w-4" /> Guardar</Button></div>
      </Card>
    </div>
  );
}
