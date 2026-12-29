# Facturas Dhrico

Plataforma web multiempresa de **ventas, facturación e inventario**: un solo lugar para administrar varios negocios, vender en un punto de venta (POS) rápido, emitir facturas comerciales y fiscales electrónicas, controlar inventario y consultar informes — con soporte multimoneda y permisos por negocio.

## Características principales

- **Multiempresa real**: negocios totalmente independientes, membrecías y roles por negocio, contexto de negocio activo, aislamiento de datos validado siempre en el servidor.
- **Punto de venta**: búsqueda por nombre/SKU/código de barras, carrito, descuentos, impuestos, productos personalizados, pagos parciales y en distintas monedas, confirmación transaccional con idempotencia.
- **Facturación**: facturas comerciales con numeración configurable (PDF A4 y ticket térmico 80 mm), y arquitectura fiscal electrónica extensible por jurisdicción con cola de envíos, reintentos y estados (sin simular autorizaciones).
- **Multimoneda**: moneda principal + monedas aceptadas, precios por moneda, tipos de cambio manuales/externos, pagos multidivisa, informes convertidos a la moneda principal con las conversiones identificadas.
- **Productos e inventario**: catálogo por negocio, variantes, unidades de medida, movimientos (entradas/salidas/ajustes), alertas de stock bajo, venta sin control de existencias y productos personalizados.
- **Seguridad**: Auth.js, permisos por membresía, validación Zod en servidor, transacciones y bloqueos para integridad financiera, auditoría, imposibilidad de modificar/eliminar facturas emitidas.

## Stack

Next.js 14 (App Router) · React 18 · TypeScript estricto · Tailwind CSS · componentes estilo shadcn/ui · TanStack Query · Zustand · React Hook Form + Zod · Recharts · Prisma ORM · PostgreSQL · Auth.js · @react-pdf/renderer · ExcelJS · Vitest.

## Arranque rápido (desarrollo)

```bash
cp .env.example .env          # configura DATABASE_URL y AUTH_SECRET
npm install
npm run db:push               # crea el esquema en PostgreSQL
npm run db:seed               # datos de demostración (opcional)
npm run dev                   # http://localhost:3000
```

Usuario demo (tras el seed): `demo@dhrico.app` / `Demo1234!`

## Documentación

- [Arquitectura general](./ARCHITECTURE.md)
- [Entidades y relaciones (ERD)](./docs/erd.md)
- [Autenticación y permisos](./docs/auth-permissions.md)
- [Sistema multimoneda](./docs/multi-currency.md)
- [Arquitectura fiscal](./docs/fiscal-architecture.md)
- [Contratos de API](./docs/api-contracts.md) (OpenAPI en `/api/openapi.json`)
- [Estructura de directorios](./docs/directory-structure.md)
- [Plan de implementación](./docs/implementation-plan.md)
- [Despliegue](./docs/deployment.md)

## Principios

1. **El objetivo principal es vender y facturar**; el resto complementa ese flujo.
2. La lógica de negocio vive en **servicios** (nunca en componentes de UI), se reutiliza entre Route Handlers y Server Actions y **siempre se valida en el servidor**.
3. **Integridad financiera primero**: `Decimal` para importes, transacciones y bloqueos para operaciones críticas, snapshots en registros históricos, nada de `Float` para dinero.
4. Los negocios **no comparten información comercial** automáticamente.
5. Las facturas emitidas y registros financieros históricos **no se modifican ni se eliminan físicamente**.
