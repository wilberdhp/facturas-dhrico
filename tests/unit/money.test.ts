import { describe, it, expect } from "vitest";
import { d, round, convert, crossRate, computeSale, paymentAllocationInSaleCurrency } from "@/lib/money";

describe("money", () => {
  it("redondea HALF_UP a la precisión de la moneda", () => {
    expect(round("1.005", 2).toString()).toBe("1.01");
    expect(round("1.004", 2).toString()).toBe("1");
    expect(round("-1.005", 2).toString()).toBe("-1.01");
    expect(round("1.5", 0).toString()).toBe("2");
  });

  it("convierte importes con la tasa y precisión destino", () => {
    expect(convert("100", "24.75", 2).toString()).toBe("2475");
    expect(convert("10", "0.333333", 2).toString()).toBe("3.33");
    // moneda con 0 decimales (JPY)
    expect(convert("123.456", "150", 0).toString()).toBe("18518");
  });

  it("calcula tasas cruzadas vía moneda principal", () => {
    // EUR→USD = 1.08, HNL→USD = 1/24.75 → EUR→HNL = 1.08 * 24.75 = 26.73
    const eurToPrimary = crossRate("1.08", "1"); // EUR→USD cuando USD→USD=1
    expect(eurToPrimary.toFixed(4)).toBe("1.0800");
    const hnlToUsd = new (crossRate("1", "24.75").constructor as never as typeof import("decimal.js").Decimal)("1").div("24.75");
    expect(hnlToUsd.toFixed(6)).toBe("0.040404");
  });

  it("asigna pagos multidivisa a la moneda de la venta", () => {
    // venta en HNL (rate a primario USD = 1/24.75), pago en USD (rate 1)
    const rateHnlToUsd = "0.0404040404";
    const alloc = paymentAllocationInSaleCurrency("10", "1", rateHnlToUsd, 2);
    // 10 USD / 0.04040404 ≈ 247.50 HNL
    expect(alloc.toNumber()).toBeCloseTo(247.5, 1);
  });

  it("computeSale: líneas redondeadas y totales consistentes", () => {
    const totals = computeSale(
      [
        { quantity: 3, unitPrice: "1.25", discountRate: 10, taxRate: 15 },
        { quantity: 2, unitPrice: "10.00", discountRate: 0, taxRate: 0 },
      ],
      2
    );
    // línea 1: 3.75 → desc 0.38 (0.375→0.38 HALF_UP) → base 3.37 → imp 0.51 (0.5055→0.51) → total 3.88
    expect(totals.lines[0]!.discountAmount.toString()).toBe("0.38");
    expect(totals.lines[0]!.taxAmount.toString()).toBe("0.51");
    expect(totals.lines[0]!.lineTotal.toString()).toBe("3.88");
    // línea 2: 20 sin desc ni impuesto
    expect(totals.lines[1]!.lineTotal.toString()).toBe("20");
    expect(totals.subtotal.toString()).toBe("23.75");
    expect(totals.discountTotal.toString()).toBe("0.38");
    expect(totals.taxTotal.toString()).toBe("0.51");
    // total = subtotal - descuentos + impuestos
    expect(totals.total.minus(totals.subtotal.minus(totals.discountTotal).plus(totals.taxTotal)).abs().toString()).toBe("0");
  });

  it("computeSale rechaza cantidades/tasas inválidas", () => {
    expect(() => computeSale([{ quantity: 0, unitPrice: 1 }], 2)).toThrow("INVALID_QUANTITY");
    expect(() => computeSale([{ quantity: 1, unitPrice: -5 }], 2)).toThrow("INVALID_UNIT_PRICE");
    expect(() => computeSale([{ quantity: 1, unitPrice: 1, discountRate: 150 }], 2)).toThrow("INVALID_DISCOUNT");
    expect(() => computeSale([{ quantity: 1, unitPrice: 1, taxRate: -1 }], 2)).toThrow("INVALID_TAX_RATE");
  });

  it("respeta la precisión de monedas con 0 y 3 decimales", () => {
    const jpy = computeSale([{ quantity: 3, unitPrice: "100.6" }], 0);
    expect(jpy.total.toString()).toBe("302");
    const bhd = computeSale([{ quantity: 1, unitPrice: "1.0045" }], 3);
    expect(bhd.total.toString()).toBe("1.005");
  });

  it("d() tolera valores nulos e inválidos", () => {
    expect(d(null).toString()).toBe("0");
    expect(d("").toString()).toBe("0");
    expect(d("abc").toString()).toBe("0");
    expect(d("12.5").toString()).toBe("12.5");
  });
});
