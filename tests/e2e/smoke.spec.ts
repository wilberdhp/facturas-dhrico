import { test, expect } from "@playwright/test";

/**
 * Smoke E2E: requiere la app corriendo (BASE_URL) con seed aplicado.
 * Ejecutar: npx playwright test tests/e2e/smoke.spec.ts
 */
test.describe("Flujo básico", () => {
  test("landing pública responde y enlaza al login", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Vende, factura");
    await expect(page.getByRole("link", { name: "Iniciar sesión" })).toBeVisible();
  });

  test("login con credenciales demo llega al dashboard", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Correo").fill("demo@dhrico.app");
    await page.getByLabel("Contraseña").fill("Demo1234!");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await page.waitForURL("**/dashboard", { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  });

  test("API protegida sin sesión devuelve 401", async ({ request }) => {
    const res = await request.get("/api/products");
    expect(res.status()).toBe(401);
  });
});
