"use client";

import { create } from "zustand";
import { round } from "@/lib/money";

export interface CartLine {
  key: string;
  productId?: string | null;
  name: string;
  sku?: string | null;
  quantity: number;
  unitPrice: number;
  discountRate: number;
  taxRate: number;
  custom: boolean;
  trackInventory: boolean;
}

interface PosCartState {
  lines: CartLine[];
  customerId: string | null;
  currencyId: string;
  notes: string;
  addProduct: (p: { id: string; name: string; sku?: string | null; salePrice: string | number; taxRate?: string; trackInventory?: boolean }) => void;
  addCustom: (name: string, unitPrice: number) => void;
  setQuantity: (key: string, quantity: number) => void;
  setUnitPrice: (key: string, price: number) => void;
  setDiscountRate: (key: string, rate: number) => void;
  removeLine: (key: string) => void;
  setCustomerId: (id: string | null) => void;
  setCurrencyId: (code: string) => void;
  setNotes: (notes: string) => void;
  clear: () => void;
}

let counter = 0;
const nextKey = () => `l${++counter}-${Date.now().toString(36)}`;

export const usePosCart = create<PosCartState>((set) => ({
  lines: [],
  customerId: null,
  currencyId: "USD",
  notes: "",
  addProduct: (p) =>
    set((state) => {
      const existing = state.lines.find((l) => l.productId === p.id);
      if (existing) {
        return {
          lines: state.lines.map((l) => (l.productId === p.id ? { ...l, quantity: l.quantity + 1 } : l)),
        };
      }
      return {
        lines: [
          ...state.lines,
          {
            key: nextKey(),
            productId: p.id,
            name: p.name,
            sku: p.sku ?? null,
            quantity: 1,
            unitPrice: Number(p.salePrice),
            discountRate: 0,
            taxRate: Number(p.taxRate ?? 0),
            custom: false,
            trackInventory: p.trackInventory ?? true,
          },
        ],
      };
    }),
  addCustom: (name, unitPrice) =>
    set((state) => ({
      lines: [
        ...state.lines,
        { key: nextKey(), productId: null, name, sku: null, quantity: 1, unitPrice, discountRate: 0, taxRate: 0, custom: true, trackInventory: false },
      ],
    })),
  setQuantity: (key, quantity) =>
    set((state) => ({
      lines: quantity <= 0 ? state.lines.filter((l) => l.key !== key) : state.lines.map((l) => (l.key === key ? { ...l, quantity } : l)),
    })),
  setUnitPrice: (key, unitPrice) => set((state) => ({ lines: state.lines.map((l) => (l.key === key ? { ...l, unitPrice } : l)) })),
  setDiscountRate: (key, discountRate) => set((state) => ({ lines: state.lines.map((l) => (l.key === key ? { ...l, discountRate } : l)) })),
  removeLine: (key) => set((state) => ({ lines: state.lines.filter((l) => l.key !== key) })),
  setCustomerId: (customerId) => set({ customerId }),
  setCurrencyId: (currencyId) => set({ currencyId }),
  setNotes: (notes) => set({ notes }),
  clear: () => set({ lines: [], customerId: null, notes: "" }),
}));

/** Totales espejo del cálculo del servidor (redondeo HALF_UP por línea). */
export function computeCartTotals(lines: CartLine[], decimals = 2) {
  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  for (const l of lines) {
    const gross = round(l.quantity * l.unitPrice, decimals).toNumber();
    const discount = round((gross * l.discountRate) / 100, decimals).toNumber();
    const base = gross - discount;
    const tax = round((base * l.taxRate) / 100, decimals).toNumber();
    subtotal += gross;
    discountTotal += discount;
    taxTotal += tax;
  }
  return { subtotal, discountTotal, taxTotal, total: subtotal - discountTotal + taxTotal };
}
