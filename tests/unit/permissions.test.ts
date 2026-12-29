import { describe, it, expect } from "vitest";
import { SYSTEM_ROLES, ALL_PERMISSIONS, ROLE_PERMISSION_MATRIX } from "@/lib/permissions";

describe("permisos", () => {
  it("OWNER y ADMIN tienen todos los permisos", () => {
    expect(new Set(ROLE_PERMISSION_MATRIX.OWNER)).toEqual(new Set(ALL_PERMISSIONS));
    expect(new Set(ROLE_PERMISSION_MATRIX.ADMIN)).toEqual(new Set(ALL_PERMISSIONS));
  });

  it("SELLER puede vender y cobrar, pero no administrar", () => {
    const seller = new Set(ROLE_PERMISSION_MATRIX.SELLER);
    expect(seller.has("sales:create")).toBe(true);
    expect(seller.has("pos:use")).toBe(true);
    expect(seller.has("payments:create")).toBe(true);
    expect(seller.has("team:manage")).toBe(false);
    expect(seller.has("settings:write")).toBe(false);
    expect(seller.has("inventory:adjust")).toBe(false);
    expect(seller.has("sales:void")).toBe(false);
  });

  it("INVENTORY_MANAGER gestiona catálogo e inventario, no ventas", () => {
    const inv = new Set(ROLE_PERMISSION_MATRIX.INVENTORY_MANAGER);
    expect(inv.has("products:write")).toBe(true);
    expect(inv.has("inventory:adjust")).toBe(true);
    expect(inv.has("sales:create")).toBe(false);
    expect(inv.has("invoices:create")).toBe(false);
  });

  it("ACCOUNTANT administra facturación fiscal e informes, no POS", () => {
    const acc = new Set(ROLE_PERMISSION_MATRIX.ACCOUNTANT);
    expect(acc.has("fiscal:submit")).toBe(true);
    expect(acc.has("reports:read")).toBe(true);
    expect(acc.has("sales:refund")).toBe(true);
    expect(acc.has("pos:use")).toBe(false);
    expect(acc.has("currencies:manage")).toBe(false);
  });

  it("todos los roles del sistema tienen nombre y permisos válidos", () => {
    const validKeys = new Set(ALL_PERMISSIONS);
    for (const role of SYSTEM_ROLES) {
      expect(role.name.length).toBeGreaterThan(0);
      for (const p of role.permissions) {
        expect(validKeys.has(p), `${role.key} tiene permiso inválido ${p}`).toBe(true);
      }
    }
  });
});
