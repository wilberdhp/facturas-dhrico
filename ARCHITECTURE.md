# Arquitectura general — Facturas Dhrico

Aplicación **full-stack Next.js** (App Router) con PostgreSQL y Prisma, organizada por **dominios funcionales**. El objetivo central del producto es **vender y facturar**; todos los demás módulos apoyan ese flujo.

## 1. Capas

```
┌────────────────────────────────────────────────────────────────────┐
│  UI (React client components)                                      │
│  Páginas App Router · TanStack Query · Zustand (carrito POS)       │
│  RHF + Zod en formularios · Recharts en informes                   │
└──────────────┬─────────────────────────────────────────────────────┘
               │ fetch relativo (/api/...) — nunca otra origen/puerto
┌──────────────▼─────────────────────────────────────────────────────┐
│  Transporte (Next.js)                                              │
│  Route Handlers /api/** · Server Actions (mutaciones de contexto)  │
│  Middleware (protección de sesión)                                 │
└──────────────┬─────────────────────────────────────────────────────┘
               │ ctx = { usuario, negocio activo, membresía, permisos }
┌──────────────▼─────────────────────────────────────────────────────┐
│  Servicios (lógica de negocio, src/modules/*/service.ts)           │
│  Zod valida entradas · permisos verificados · sin HTTP             │
│  Compartidos por Route Handlers Y Server Actions (sin duplicar)    │
└──────────────┬─────────────────────────────────────────────────────┘
               │
┌──────────────▼─────────────────────────────────────────────────────┐
│  Repositorios (src/modules/*/repository.ts) — acceso a datos       │
│  Consultas filtradas por businessId · agregaciones · paginación    │
└──────────────┬─────────────────────────────────────────────────────┘
               │
┌──────────────▼─────────────────────────────────────────────────────┐
│  Persistencia: Prisma ORM → PostgreSQL                             │
│  Transacciones ($transaction) · bloqueos FOR UPDATE · constraints  │
└────────────────────────────────────────────────────────────────────┘
```

Reglas de la arquitectura:

- **Nada de lógica comercial en componentes de UI.** La UI solo orquesta llamadas.
- **Reglas de negocio en un solo lugar** (servicios), consumidas por Route Handlers y Server Actions por igual.
- Las integraciones externas (fiscal, proveedores de tipo de cambio, correo) viven en `src/integrations/` detrás de **interfaces**.
- `src/lib/` contiene primitivas transversales: cliente Prisma, auth, dinero (`money.ts`), contexto de negocio, errores de API, helper de Route Handlers.

## 2. Multiempresa (multi-tenancy)

- Un `User` global (Auth.js, sesión JWT) puede tener muchas `BusinessMembership`, cada una con sus propios roles (`MembershipRole`) y permisos derivados.
- **Contexto de negocio activo**: cookie httpOnly `activeBusinessId`, fijada con una Server Action desde el selector de negocios.
- `getBusinessContext()` (servidor) resuelve en cada petición: usuario de sesión → cookie → **verifica que exista membresía activa** → carga roles/permisos. Si no, 403.
- **Nunca se confía en un `businessId` enviado por el frontend**: los servicios reciben el contexto ya validado y todos los repositorios filtran por `businessId` en cada consulta y escritura.
- Las tablas comerciales llevan `businessId` + índices e (donde aplica) unicidades compuestas `[businessId, sku]`, `[businessId, número de factura]`, etc.
- Cada negocio tiene su propia configuración: monedas, numeración, impuestos, configuración fiscal, usuarios.

## 3. Flujo de venta (operación crítica)

1. `POST /api/sales` con `Idempotency-Key` (único por negocio).
2. Servicio `createSale` dentro de **una transacción**:
   - resuelve moneda de venta + tipo de cambio efectivo hacia la moneda principal,
   - **bloquea** filas de inventario (`SELECT … FOR UPDATE`) de productos con control de stock y valida existencias (respetando `allowNegativeStock`),
   - recalcula **en el servidor** líneas, descuentos, impuestos y totales con `Decimal` y la precisión de cada moneda (el precio del frontend es una propuesta, la fuente de verdad son los precios del producto/por moneda),
   - crea `Sale` + `SaleItem` (con snapshot de nombre/SKU/costo/tasa) + `Payment` + `PaymentAllocation` + `CurrencyConversion`,
   - aplica movimientos de inventario,
   - numera la venta con `DocumentSequence` (UPDATE … RETURNING, sin colisiones),
   - si corresponde, agenda la factura (comercial emitida o fiscal en cola),
   - registra `AuditLog`.
3. Idempotencia: si la clave ya existe se devuelve la venta original (200), jamás se duplica.
4. Anulaciones/devoluciones: solo reversas (movimientos inversos, notas), **nunca** borrados ni reescrituras de registros financieros.

## 4. Facturación

- **Comercial**: `Invoice` con numeración por serie (`DocumentSequence`), estados `DRAFT → ISSUED → VOIDED/CANCELLED`, PDF A4 y ticket 80 mm vía `@react-pdf/renderer` (server-side), QR de verificación. Emitida = inmutable; la anulación es un estado con motivo.
- **Fiscal electrónica**: arquitectura por proveedor (`FiscalProvider`) con cola asíncrona `FiscalSubmission` (reintentos con backoff, estados `QUEUED/PROCESSING/SUCCEEDED/FAILED`), ciclo de vida de la factura fiscal `DRAFT/PENDING/SUBMITTED/AUTHORIZED/REJECTED/CANCELLED`, conservación de `externalId`, respuesta del proveedor (`FiscalDocument`) y fechas. **No se simulan autorizaciones**: sin proveedor configurado, el envío falla con un error explícito y la factura permanece en estado pendiente. Ver [docs/fiscal-architecture.md](./docs/fiscal-architecture.md).
- La emisión fiscal está **desacoplada de la venta**: una indisponibilidad del proveedor nunca provoca ventas duplicadas ni bloquea el POS.

## 5. Multimoneda

Moneda principal del negocio + monedas habilitadas, precios por moneda (`ProductPrice`), tipos de cambio con vigencia (`ExchangeRate`), conversión cruzada vía la moneda principal, y **registros históricos inmutables**: la venta conserva su moneda y tasa; cada pago conserva la suya; los informes convierten a la moneda principal usando las tasas registradas en cada operación. Precisión decimal por moneda (`Currency.decimals`), redondeo `HALF_UP`. Ver [docs/multi-currency.md](./docs/multi-currency.md).

## 6. Seguridad

- Auth.js (credenciales + bcrypt, JWT httpOnly, `AUTH_SECRET` en variables de entorno).
- Autorización **por membresía**: `assertPermission(ctx, "clave")` en cada endpoint; roles y permisos residen en BD por negocio.
- Validación de entradas con Zod en el servidor siempre.
- Transacciones + bloqueos de fila para dinero e inventario; unicidades compuestas anti-duplicación.
- `AuditLog` por operación sensible (quién, qué, cuándo, IP).
- Secretos solo por variables de entorno (`.env`, nunca en el código).
- Facturas emitidas y registros financieros: solo estados (void/cancel/credit note), jamás UPDATE de importes ni DELETE.

## 7. Documentos y exportación

- PDF: A4 y ticket térmico (80 mm) con `@react-pdf/renderer` en Route Handlers (`Content-Type: application/pdf`).
- QR de verificación en facturas (`qrcode`).
- Excel: `ExcelJS` en `/api/reports/export`.

## 8. Testing

- **Vitest** (unit): dinero/rounding, cálculo de ventas, asignación de pagos, numeración, matriz de permisos, conversión de monedas.
- **React Testing Library**: componentes críticos del POS.
- **Playwright** (E2E): flujo login → POS → venta → factura. (config incluida, suites marcadas como `@e2e`)

## 9. API

REST bajo `/api/**` con envelope uniforme `{ data }` / `{ error: { code, message, details? } }`, documentada en [docs/api-contracts.md](./docs/api-contracts.md) y OpenAPI servida en `/api/openapi.json` (interfaz en `/api/docs`).
