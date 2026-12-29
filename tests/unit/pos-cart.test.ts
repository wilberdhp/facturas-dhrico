import { describe, it, expect, beforeEach } from "vitest";
import { usePosCart, computeCartTotals } from "@/store/pos-cart";

const reset = () => {
  usePosCart.setState({ lines: [], customerId: null, currencyId: "USD", notes: "" });
};

describe("pos-cart store", () => {
  beforeEach(reset);

  it("agrega productos y acumula cantidades de la misma línea", () => {
    const s = usePosCart.getState();
    s.addProduct({ id: "p1", name: "Producto 1", salePrice: "10" });
    s.addProduct({ id: "p1", name: "Producto 1", salePrice: "10" });
    s.addProduct({ id: "p2", name: "Producto 2", salePrice: "5" });
    const lines = usePosCart.getState().lines;
    expect(lines).toHaveLength(2);
    expect(lines.find((l) => l.productId === "p1")!.quantity).toBe(2);
  });

  it("agrega productos personalizados con precio editable", () => {
    const s = usePosCart.getState();
    s.addCustom("Servicio especial", 25.5);
    const line = usePosCart.getState().lines[0]!;
    expect(line.custom).toBe(true);
    expect(line.unitPrice).toBe(25.5);
    s.setUnitPrice(line.key, 30);
    expect(usePosCart.getState().lines[0]!.unitPrice).toBe(30);
  });

  it("elimina la línea al poner cantidad 0", () => {
    const s = usePosCart.getState();
    s.addProduct({ id: "p1", name: "P", salePrice: "1" });
    const key = usePosCart.getState().lines[0]!.key;
    s.setQuantity(key, 0);
    expect(usePosCart.getState().lines).toHaveLength(0);
  });

  it("clear() vacía el carrito y conserva la moneda elegida", () => {
    const s = usePosCart.getState();
    s.addProduct({ id: "p1", name: "P", salePrice: "1" });
    s.setCurrencyId("HNL");
    s.setNotes("nota");
    s.clear();
    const state = usePosCart.getState();
    expect(state.lines).toHaveLength(0);
    expect(state.currencyId).toBe("HNL");
    expect(state.notes).toBe("");
  });
});

describe("computeCartTotals (espejo del servidor)", () => {
  it("calcula subtotal, descuentos, impuestos y total", () => {
    const totals = computeCartTotals(
      [
        { key: "a", productId: null, name: "A", quantity: 2, unitPrice: 10, discountRate: 10, taxRate: 15, custom: false, trackInventory: false },
        { key: "b", productId: null, name: "B", quantity: 1, unitPrice: 5, discountRate: 0, taxRate: 0, custom: true, trackInventory: false },
      ],
      2
    );
    // A: 20 → desc 2 → base 18 → imp 2.70 → 20.70; B: 5
    expect(totals.subtotal).toBe(25);
    expect(totals.discountTotal).toBe(2);
    expect(totals.taxTotal).toBe(2.7);
    expect(totals.total).toBe(25.7);
  });

  it("carrito vacío = 0", () => {
    expect(computeCartTotals([], 2).total).toBe(0);
  });
});
