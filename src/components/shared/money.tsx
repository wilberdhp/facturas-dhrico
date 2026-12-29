"use client";

export function Money({ amount, symbol, decimals = 2, className }: { amount: string | number; symbol?: string; decimals?: number; className?: string }) {
  const n = typeof amount === "number" ? amount : parseFloat(amount);
  const safe = Number.isFinite(n) ? n : 0;
  const formatted = safe.toLocaleString("es-HN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (
    <span className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {symbol ? `${symbol}${formatted}` : formatted}
    </span>
  );
}
