# Plan de implementación (por fases)

Cada fase incluye implementación real, pruebas y documentación, con commit y push al terminar. Estado actualizado en vivo.

| # | Fase | Alcance | Estado |
|---|------|---------|--------|
| 1 | **Arquitectura, configuración y base de datos** | Documentación (arquitectura, ERD, contratos, plan), scaffold Next.js + TS estricto + Tailwind, esquema Prisma completo (40 modelos), migraciones/seed, docker-compose de PostgreSQL | ✅ |
| 2 | **Autenticación y usuarios** | Auth.js (credenciales + JWT), middleware, registro/login, contexto de usuario | ✅ |
| 3 | **Gestión multiempresa y permisos** | Membresías, roles del sistema + matriz de permisos, contexto de negocio activo (cookie validada en servidor), aislamiento de datos, onboarding/creación de negocio, selector de negocio, equipo e invitaciones, auditoría | ✅ |
| 4 | **Monedas y tipos de cambio** | Catálogo con precisión por moneda, monedas por negocio, tasas con vigencia (manual/provider), conversión cruzada, log de conversiones | ✅ |
| 5 | **Productos e inventario** | Catálogo por negocio, categorías, unidades, variantes, precios por moneda, stock con bloqueos, movimientos, ajustes, alertas de stock bajo, venta sin control de existencias | ✅ |
| 6 | **Clientes** | CRUD por negocio, historial por cliente | ✅ |
| 7 | **Punto de venta** | POS (búsqueda/SKU/barras, carrito, descuentos, impuestos, cliente, moneda, productos personalizados), venta transaccional idempotente, cálculo en servidor | ✅ |
| 8 | **Pagos y conversiones** | Pagos multidivisa, asignaciones, parciales, saldos, devoluciones/anulaciones con reversa de inventario, caja | ✅ |
| 9 | **Facturación comercial** | Numeración configurable por serie, PDF A4 + ticket 80 mm (@react-pdf/renderer), QR, historial e inmutabilidad | ✅ |
| 10 | **Integración fiscal** | Contrato FiscalProvider, registro por jurisdicción, cola FiscalSubmission con reintentos/backoff, estados DRAFT→AUTHORIZED/REJECTED/CANCELLED, notas de crédito, sin simulación de autorizaciones (proveedor `manual` honesto) | ✅ |
| 11 | **Historial, devoluciones y anulaciones** | Historial de ventas con filtros, detalle completo, descargas | ✅ |
| 12 | **Dashboard e informes** | KPIs, Recharts, moneda de visualización, exportación Excel, conversiones identificadas | ✅ |
| 13 | **Pruebas y despliegue** | Vitest (dinero, ventas, pagos, secuencias, permisos), smoke E2E con Playwright (config), OpenAPI/Swagger, docs de despliegue | ✅ (Playwright E2E estructurado; suite completa recomendada con BD dedicada) |

## Notas de alcance

- **Fiscal por jurisdicción**: la plataforma entrega la arquitectura + proveedor `manual` (no emite, no simula). Implementar `afip-ar`, `sunat-pe`, `sat-mx`, etc. solo requiere un nuevo archivo proveedor + configuración por negocio — no toca el resto del sistema, cumpliendo el requisito de no bloquear el resto de módulos.
- **Envío de correos** de invitación: interfaz lista, envío real queda como integración (SMTP) — la UI entrega el enlace de invitación.
- **E2E Playwright**: config y specs base incluidos; la suite completa se ejecuta mejor en CI con PostgreSQL dedicado.

## Comandos

```bash
npm run dev        # desarrollo (puerto 3000)
npm run build      # build producción
npm test           # Vitest unit
npm run db:push    # sincroniza esquema con PostgreSQL
npm run db:seed    # datos demo
```
