import Decimal from "decimal.js";

// Configuración global de precisión: HALF_UP como regla comercial.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP, toExpNeg: -20, toExpPos: 40 });

export { Decimal };
export type Numeric = string | number | Decimal | null | undefined;

/** Convierte cualquier valor (string/number/Decimal/null) a Decimal; inválidos → 0. */
export function d(v: Numeric): Decimal {
  if (v === null || v === undefined || v === "") return new Decimal(0);
  try {
    return new Decimal(v instanceof Decimal ? v.toString() : String(v));
  } catch {
    return new Decimal(0);
  }
}

/** Redondea a la precisión de la moneda (0–8 decimales) con HALF_UP. */
export function round(v: Numeric, decimals: number): Decimal {
  const clamped = Math.max(0, Math.min(8, Math.trunc(decimals)));
  return d(v).toDecimalPlaces(clamped, Decimal.ROUND_HALF_UP);
}

export interface CurrencyLike {
  code: string;
  decimals: number;
  symbol?: string | null;
}

/** Convierte un importe usando una tasa: convertido = round(monto × tasa, decimalsDestino). */
export function convert(amount: Numeric, rate: Numeric, targetDecimals: number): Decimal {
  return round(d(amount).mul(d(rate)), targetDecimals);
}

/**
 * Tasa cruzada vía moneda principal.
 * Las tasas están expresadas como: 1 unidad de la moneda X = rateX unidades de la moneda principal.
 * rate(A→B) = rate(A→P) / rate(B→P)
 */
export function crossRate(rateAToPrimary: Numeric, rateBToPrimary: Numeric): Decimal {
  const b = d(rateBToPrimary);
  if (b.isZero()) throw new Error("INVALID_RATE");
  return d(rateAToPrimary).div(b);
}

export interface SaleLineInput {
  quantity: Numeric;
  unitPrice: Numeric;
  discountRate?: Numeric | null; // %
  taxRate?: Numeric | null; // %
  unitCost?: Numeric | null;
}

export interface SaleLineComputed {
  quantity: Decimal;
  unitPrice: Decimal;
  discountRate: Decimal;
  discountAmount: Decimal;
  taxableBase: Decimal;
  taxRate: Decimal;
  taxAmount: Decimal;
  lineTotal: Decimal;
  unitCost: Decimal | null;
}

export interface SaleTotals {
  lines: SaleLineComputed[];
  subtotal: Decimal;
  discountTotal: Decimal;
  taxTotal: Decimal;
  total: Decimal;
}

/**
 * Cálculo de venta (fuente única para POS/API/PDF/tests).
 * Redondeo por línea a la precisión de la moneda; los totales son la suma de líneas
 * redondeadas (evita diferencias de centavos entre líneas y totales).
 */
export function computeSale(lines: SaleLineInput[], decimals: number): SaleTotals {
  const dec = Math.max(0, Math.min(8, Math.trunc(decimals)));
  let subtotal = new Decimal(0);
  let discountTotal = new Decimal(0);
  let taxTotal = new Decimal(0);
  let total = new Decimal(0);

  const computed: SaleLineComputed[] = lines.map((line) => {
    const quantity = d(line.quantity);
    if (quantity.lte(0)) throw new Error("INVALID_QUANTITY");
    const unitPrice = d(line.unitPrice);
    if (unitPrice.lt(0)) throw new Error("INVALID_UNIT_PRICE");

    const gross = round(quantity.mul(unitPrice), dec);
    const discountRate = round(d(line.discountRate ?? 0), 2);
    if (discountRate.lt(0) || discountRate.gt(100)) throw new Error("INVALID_DISCOUNT");
    const discountAmount = round(gross.mul(discountRate).div(100), dec);
    const taxableBase = gross.minus(discountAmount);

    const taxRate = round(d(line.taxRate ?? 0), 2);
    if (taxRate.lt(0) || taxRate.gt(100)) throw new Error("INVALID_TAX_RATE");
    const taxAmount = round(taxableBase.mul(taxRate).div(100), dec);
    const lineTotal = taxableBase.plus(taxAmount);

    subtotal = subtotal.plus(gross);
    discountTotal = discountTotal.plus(discountAmount);
    taxTotal = taxTotal.plus(taxAmount);
    total = total.plus(lineTotal);

    return {
      quantity,
      unitPrice,
      discountRate,
      discountAmount,
      taxableBase,
      taxRate,
      taxAmount,
      lineTotal,
      unitCost: line.unitCost == null ? null : d(line.unitCost),
    };
  });

  return { lines: computed, subtotal, discountTotal, taxTotal, total };
}

/**
 * Asignación de un pago (en su propia moneda) a la moneda de la venta.
 * paymentRateToPrimary y saleRateToPrimary: unidades de moneda principal por 1 unidad de cada moneda.
 */
export function paymentAllocationInSaleCurrency(
  paymentAmount: Numeric,
  paymentRateToPrimary: Numeric,
  saleRateToPrimary: Numeric,
  saleDecimals: number
): Decimal {
  const rate = crossRate(paymentRateToPrimary, saleRateToPrimary);
  return convert(paymentAmount, rate, saleDecimals);
}
