import { defineConfig } from "@playwright/test";

/**
 * E2E: requiere app corriendo en BASE_URL (default http://localhost:3000)
 * y una base PostgreSQL con seed. Ejecutar: npx playwright test tests/e2e
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45_000,
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000" },
  webServer: process.env.CI
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000/api/health",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
