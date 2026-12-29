"use client";

import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPost, ApiClientError } from "@/lib/client/api-client";
import { usePosCart, computeCartTotals, type CartLine } from "@/store/pos-cart";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Money } from "@/components/shared/money";
import { Plus, Search, ScanBarcode, Minus, Trash2, Loader2, CheckCircle2, FileDown, Printer, ShoppingBag } from "lucide-react";

interface ProductRow {
  id: string; name: string; sku: string | null; barcode: string | null; salePrice: string; saleCurrencyId: string;
  taxRate: string; trackInventory: boolean; stock: string | null; status: string; category?: { name?: string } | null;
}
interface CurrencyRow { code: string; name: string; symbol: string; decimals: number; isPrimary: boolean }
interface CustomerRow { id: string; name: string }

const METHODS = [
  { value: "CASH", label: "Efectivo" },
  { value: "CARD", label: "Tarjeta" },
  { value: "BANK_TRANSFER", label: "Transferencia" },
  { value: "MOBILE", label: "Móvil" },
  { value: "OTHER", label: "Otro" },
];

export default function PosPage() {
  const cart = usePosCart();
  const qc = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);

  const [q, setQ] = useState("");
  const [payOpen, setPayOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customForm, setCustomForm] = useState({ name: "", price: "" });
  const [payments, setPayments] = useState([{ method: "CASH", amount: "", currencyId: "USD" }]);
  const [issueInvoice, setIssueInvoice] = useState(true);
  const [invoiceType, setInvoiceType] = useState<"COMMERCIAL" | "FISCAL">("COMMERCIAL");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{ saleId: string; number: string; invoiceId?: string } | null>(null);

  const products = useQuery({
    queryKey: ["pos-products", q],
    queryFn: () => apiGet<{ data: ProductRow[] }>(`/api/products?pageSize=60${q ? `&q=${encodeURIComponent(q)}` : ""}`),
    placeholderData: (prev) => prev,
  });
  const currencies = useQuery({ queryKey: ["currencies"], queryFn: () => apiGet<{ enabled: CurrencyRow[] }>("/api/currencies") });
  const customers = useQuery({ queryKey: ["pos-customers"], queryFn: () => apiGet<{ data: CustomerRow[] }>("/api/customers?pageSize=100"), staleTime: 60_000 });

  const enabledCurrencies = currencies.data?.enabled ?? [];
  const activeCurrency = enabledCurrencies.find((c) => c.code === cart.currencyId) ?? enabledCurrencies.find((c) => c.isPrimary) ?? { code: "USD", symbol: "$", decimals: 2 };
  const totals = computeCartTotals(cart.lines, activeCurrency.decimals ?? 2);

  const paidSum = useMemo(
    () => payments.reduce((acc, p) => acc + (parseFloat(p.amount) || 0), 0),
    [payments]
  );

  const handleSearchEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    const term = q.trim();
    if (!term) return;
    const list = products.data?.data ?? [];
    const exact = list.find((p) => p.barcode === term || p.sku?.toLowerCase() === term.toLowerCase()) ?? list[0];
    if (exact) {
      cart.addProduct(exact);
      setQ("");
      searchRef.current?.focus();
    } else {
      toast.info("Sin resultados para " + term);
    }
  };

  const setLine = (key: string, patch: Partial<CartLine>) => {
    const line = cart.lines.find((l) => l.key === key);
    if (!line) return;
    if (patch.quantity !== undefined) cart.setQuantity(key, patch.quantity);
    if (patch.discountRate !== undefined) cart.setDiscountRate(key, patch.discountRate);
  };

  const submitSale = async () => {
    if (cart.lines.length === 0) return;
    if (paidSum <= 0) {
      toast.error("Registra al menos un pago");
      return;
    }
    if (paidSum > totals.total + 1e-9) {
      toast.error("El total de pagos excede el importe a cobrar");
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiPost<{ id: string; number: string; invoices: Array<{ id: string; status: string }> }>("/api/sales", {
        items: cart.lines.map((l) => ({
          productId: l.productId ?? undefined,
          name: l.custom ? l.name : undefined,
          quantity: l.quantity,
          unitPrice: l.custom ? l.unitPrice : undefined,
          discountRate: l.discountRate,
        })),
        customerId: cart.customerId || undefined,
        currencyId: cart.currencyId,
        payments: payments
          .filter((p) => parseFloat(p.amount) > 0)
          .map((p) => ({ method: p.method, amount: parseFloat(p.amount), currencyId: p.currencyId })),
        notes: cart.notes || undefined,
        issueInvoice,
        invoiceType,
        idempotencyKey: `pos-${crypto.randomUUID()}`,
      });
      const invoice = result.invoices?.[0];
      setSuccess({ saleId: result.id, number: result.number, invoiceId: invoice?.id });
      cart.clear();
      setPayments([{ method: "CASH", amount: "", currencyId: cart.currencyId }]);
      setPayOpen(false);
      qc.invalidateQueries({ queryKey: ["sales"] });
      qc.invalidateQueries({ queryKey: ["reports"] });
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Error al crear la venta");
    } finally {
      setSubmitting(false);
    }
  };

  const addPaymentRow = () => {
    const remaining = Math.max(0, totals.total - paidSum);
    setPayments([...payments, { method: "CASH", amount: remaining.toFixed(2), currencyId: cart.currencyId }]);
  };

  return (
    <div className="grid min-h-[calc(100vh-6rem)] grid-cols-1 gap-4 lg:grid-cols-[1fr_380px]">
      {/* Catálogo */}
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            className="h-11 pl-9 text-base"
            placeholder="Buscar por nombre, SKU o escanea código de barras (Enter)…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={handleSearchEnter}
            autoFocus
          />
        </div>

        <div className="grid flex-1 grid-cols-2 content-start gap-2 overflow-y-auto thin-scroll sm:grid-cols-3 xl:grid-cols-4">
          {products.isLoading ? (
            <div className="col-span-full flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : (products.data?.data ?? []).length === 0 ? (
            <p className="col-span-full py-10 text-center text-sm text-muted-foreground">Sin productos. Agrega productos en el catálogo.</p>
          ) : (
            (products.data?.data ?? []).map((p) => (
              <button
                key={p.id}
                onClick={() => cart.addProduct(p)}
                className="flex flex-col items-start gap-1 rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary hover:bg-accent/50"
              >
                <span className="line-clamp-2 text-sm font-medium leading-tight">{p.name}</span>
                <span className="text-xs text-muted-foreground">{p.sku ?? p.barcode ?? "—"}</span>
                <span className="mt-auto flex w-full items-center justify-between pt-1">
                  <Money amount={p.salePrice} decimals={2} className="text-sm font-semibold text-primary" />
                  {p.trackInventory && p.stock !== null ? (
                    <span className={`text-xs ${Number(p.stock) <= 0 ? "text-destructive" : "text-muted-foreground"}`}>
                      stock: {p.stock}
                    </span>
                  ) : null}
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Carrito */}
      <div className="flex flex-col rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><ShoppingBag className="h-4 w-4" /> Venta actual</h2>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => setCustomOpen(true)}><Plus className="h-3.5 w-3.5" /> Personalizado</Button>
            <Button variant="ghost" size="sm" onClick={() => cart.clear()} disabled={cart.lines.length === 0}>Vaciar</Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-b p-3">
          <div className="space-y-1">
            <Label className="text-xs">Cliente</Label>
            <Select value={cart.customerId ?? ""} onChange={(e) => cart.setCustomerId(e.target.value || null)}>
              <option value="">Cliente general</option>
              {(customers.data?.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Moneda</Label>
            <Select value={cart.currencyId} onChange={(e) => { cart.setCurrencyId(e.target.value); setPayments((ps) => ps.map((p) => ({ ...p, currencyId: e.target.value }))); }}>
              {enabledCurrencies.map((c) => <option key={c.code} value={c.code}>{c.code} {c.symbol}</option>)}
            </Select>
          </div>
        </div>

        <div className="max-h-[38vh] flex-1 overflow-y-auto thin-scroll">
          {cart.lines.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">El carrito está vacío</p>
          ) : (
            <ul className="divide-y">
              {cart.lines.map((l) => {
                const gross = l.quantity * l.unitPrice;
                const discount = (gross * l.discountRate) / 100;
                const base = gross - discount;
                const tax = (base * l.taxRate) / 100;
                return (
                  <li key={l.key} className="px-3 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{l.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {l.sku ? `${l.sku} · ` : ""}{l.taxRate > 0 ? `imp ${l.taxRate}%` : "sin impuesto"}
                          {l.custom ? " · personalizado" : ""}
                        </p>
                      </div>
                      <button onClick={() => cart.removeLine(l.key)} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive" aria-label="Quitar">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <Button variant="outline" size="icon" className="h-6 w-6" onClick={() => setLine(l.key, { quantity: l.quantity - 1 })}><Minus className="h-3 w-3" /></Button>
                      <Input className="h-6 w-12 px-1 text-center" type="number" min={1} value={l.quantity} onChange={(e) => setLine(l.key, { quantity: Math.max(0, parseInt(e.target.value || "0", 10) || 0) })} />
                      <Button variant="outline" size="icon" className="h-6 w-6" onClick={() => setLine(l.key, { quantity: l.quantity + 1 })}><Plus className="h-3 w-3" /></Button>
                      {l.custom ? (
                        <Input className="h-6 w-20 px-1 text-right" type="number" step="0.01" min={0} value={l.unitPrice} onChange={(e) => cart.setUnitPrice(l.key, parseFloat(e.target.value || "0"))} />
                      ) : (
                        <span className="text-xs text-muted-foreground">@ <Money amount={l.unitPrice} /></span>
                      )}
                      <Input
                        className="h-6 w-14 px-1 text-right"
                        type="number" min={0} max={100} step="1"
                        value={l.discountRate}
                        title="Descuento %"
                        onChange={(e) => setLine(l.key, { discountRate: Math.min(100, Math.max(0, parseFloat(e.target.value || "0"))) })}
                      />
                      <span className="text-xs text-muted-foreground">%</span>
                      <span className="ml-auto text-sm font-semibold tabular-nums"><Money amount={base + tax} /></span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-1 border-t px-3 py-3 text-sm">
          <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><Money amount={totals.subtotal} /></div>
          {totals.discountTotal > 0 ? <div className="flex justify-between text-warning"><span>Descuentos</span><Money amount={-totals.discountTotal} /></div> : null}
          {totals.taxTotal > 0 ? <div className="flex justify-between text-muted-foreground"><span>Impuestos</span><Money amount={totals.taxTotal} /></div> : null}
          <div className="flex justify-between pt-1 text-lg font-bold"><span>Total</span><Money amount={totals.total} symbol={activeCurrency.symbol} /></div>
          <Textarea className="mt-2" rows={1} placeholder="Notas (opcional)" value={cart.notes} onChange={(e) => cart.setNotes(e.target.value)} />
          <Button className="mt-2 h-11 w-full text-base" disabled={cart.lines.length === 0} onClick={() => { setPayments([{ method: "CASH", amount: totals.total.toFixed(2), currencyId: cart.currencyId }]); setPayOpen(true); }}>
            Cobrar
          </Button>
        </div>
      </div>

      {/* Diálogo de cobro */}
      <Dialog open={payOpen} onClose={() => setPayOpen(false)} title="Cobrar venta" description={`Total: ${activeCurrency.symbol}${totals.total.toFixed(2)} ${cart.currencyId}`} size="lg">
        <div className="space-y-3">
          {payments.map((p, i) => {
            const payCur = enabledCurrencies.find((c) => c.code === p.currencyId);
            return (
              <div key={i} className="grid grid-cols-[1fr_110px_110px_auto] items-end gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Método</Label>
                  <Select value={p.method} onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === i ? { ...x, method: e.target.value } : x)))}>
                    {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Moneda</Label>
                  <Select value={p.currencyId} onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === i ? { ...x, currencyId: e.target.value } : x)))}>
                    {enabledCurrencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Importe {payCur?.symbol}</Label>
                  <Input type="number" step="0.01" min={0} value={p.amount} onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                </div>
                {payments.length > 1 ? (
                  <Button variant="ghost" size="icon" onClick={() => setPayments((ps) => ps.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                ) : <span className="w-9" />}
              </div>
            );
          })}
          <div className="flex items-center justify-between text-sm">
            <Button variant="outline" size="sm" onClick={addPaymentRow}><Plus className="h-3.5 w-3.5" /> Pago adicional (otra moneda)</Button>
            <div className={paidSum < totals.total - 1e-9 ? "text-warning" : paidSum > totals.total + 1e-9 ? "text-destructive" : "text-success"}>
              Pagado: <Money amount={paidSum} symbol={activeCurrency.symbol} /> / {activeCurrency.symbol}{totals.total.toFixed(2)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-md border p-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={issueInvoice} onChange={(e) => setIssueInvoice(e.target.checked)} />
              Generar factura
            </label>
            {issueInvoice ? (
              <Select className="w-44" value={invoiceType} onChange={(e) => setInvoiceType(e.target.value as "COMMERCIAL" | "FISCAL")}>
                <option value="COMMERCIAL">Comercial (PDF)</option>
                <option value="FISCAL">Fiscal electrónica</option>
              </Select>
            ) : null}
          </div>

          <Button className="h-11 w-full text-base" onClick={submitSale} disabled={submitting || paidSum <= 0}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
            Confirmar venta
          </Button>
        </div>
      </Dialog>

      {/* Producto personalizado */}
      <Dialog open={customOpen} onClose={() => setCustomOpen(false)} title="Producto personalizado" description="Se agregará solo a esta venta" size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nombre *</Label>
            <Input value={customForm.name} onChange={(e) => setCustomForm({ ...customForm, name: e.target.value })} placeholder="Servicio especial" />
          </div>
          <div className="space-y-1.5">
            <Label>Precio unitario *</Label>
            <Input type="number" step="0.01" min={0} value={customForm.price} onChange={(e) => setCustomForm({ ...customForm, price: e.target.value })} />
          </div>
          <Button
            className="w-full"
            disabled={!customForm.name || !(parseFloat(customForm.price) > 0)}
            onClick={() => {
              cart.addCustom(customForm.name, parseFloat(customForm.price));
              setCustomForm({ name: "", price: "" });
              setCustomOpen(false);
            }}
          >
            Agregar a la venta
          </Button>
        </div>
      </Dialog>

      {/* Éxito */}
      <Dialog open={!!success} onClose={() => setSuccess(null)} title="Venta registrada" size="sm">
        {success ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
            <p className="text-lg font-bold">{success.number}</p>
            <div className="flex justify-center gap-2">
              {success.invoiceId ? (
                <>
                  <a href={`/api/invoices/${success.invoiceId}/pdf`} target="_blank">
                    <Button variant="outline" size="sm"><FileDown className="h-4 w-4" /> Factura A4</Button>
                  </a>
                  <a href={`/api/invoices/${success.invoiceId}/ticket`} target="_blank">
                    <Button variant="outline" size="sm"><Printer className="h-4 w-4" /> Ticket</Button>
                  </a>
                </>
              ) : null}
            </div>
            <Button className="w-full" onClick={() => setSuccess(null)}>Nueva venta</Button>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
