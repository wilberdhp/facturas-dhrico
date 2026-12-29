import { Badge } from "@/components/ui/card";

const SALE_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "success" | "warning" | "destructive" | "outline" }> = {
  COMPLETED: { label: "Completada", variant: "success" },
  VOIDED: { label: "Anulada", variant: "destructive" },
};

const PAYMENT_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "success" | "warning" | "destructive" | "outline" }> = {
  PAID: { label: "Pagada", variant: "success" },
  PARTIAL: { label: "Parcial", variant: "warning" },
  UNPAID: { label: "Sin pagar", variant: "outline" },
};

const INVOICE_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "success" | "warning" | "destructive" | "outline" }> = {
  DRAFT: { label: "Borrador", variant: "secondary" },
  ISSUED: { label: "Emitida", variant: "success" },
  PENDING: { label: "Pendiente fiscal", variant: "warning" },
  SUBMITTED: { label: "Enviada", variant: "default" },
  AUTHORIZED: { label: "Autorizada", variant: "success" },
  REJECTED: { label: "Rechazada", variant: "destructive" },
  CANCELLED: { label: "Cancelada", variant: "destructive" },
  VOIDED: { label: "Anulada", variant: "destructive" },
};

const PAYMENT_METHOD: Record<string, string> = {
  CASH: "Efectivo",
  CARD: "Tarjeta",
  BANK_TRANSFER: "Transferencia",
  MOBILE: "Móvil",
  OTHER: "Otro",
};

export function SaleStatusBadge({ status }: { status: string }) {
  const s = SALE_STATUS[status] ?? { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: string }) {
  const s = PAYMENT_STATUS[status] ?? { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export function InvoiceStatusBadge({ status }: { status: string }) {
  const s = INVOICE_STATUS[status] ?? { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export function MethodLabel({ method }: { method: string }) {
  return <>{PAYMENT_METHOD[method] ?? method}</>;
}
