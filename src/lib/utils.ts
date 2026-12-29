import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function formatCurrency(amount: string | number, currency: { symbol?: string | null; code?: string; decimals?: number }): string {
  const decimals = currency.decimals ?? 2;
  const n = typeof amount === "number" ? amount : parseFloat(amount);
  const safe = Number.isFinite(n) ? n : 0;
  const formatted = safe.toLocaleString("es-HN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return currency.symbol ? `${currency.symbol}${formatted}` : `${formatted} ${currency.code ?? ""}`.trim();
}

export function formatNumber(amount: string | number, decimals = 2): string {
  const n = typeof amount === "number" ? amount : parseFloat(amount);
  const safe = Number.isFinite(n) ? n : 0;
  return safe.toLocaleString("es-HN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function formatDate(value: string | Date | null | undefined, withTime = true): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  const date = d.toLocaleDateString("es-HN", { year: "numeric", month: "short", day: "2-digit" });
  return withTime ? `${date} ${d.toLocaleTimeString("es-HN", { hour: "2-digit", minute: "2-digit" })}` : date;
}

export function safeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
}

export function isEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
