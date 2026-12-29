# Estructura de directorios

Arquitectura modular por dominios. La lógica comercial vive en `src/modules/<dominio>`; la UI nunca contiene reglas de negocio.

```
facturas-dhrico/
├── ARCHITECTURE.md                  # arquitectura general
├── docs/                            # documentación (ERD, permisos, monedas, fiscal, API, plan, despliegue)
├── prisma/
│   ├── schema.prisma                # modelo completo (PostgreSQL)
│   └── seed.ts                      # datos de demostración
├── public/
├── scripts/
│   └── dev-db.sh                    # utilidades de BD local (sandbox)
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   └── login/page.tsx
│   │   ├── (app)/                   # shell autenticado (sidebar + selector de negocio)
│   │   │   ├── layout.tsx
│   │   │   ├── actions.ts           # Server Actions de contexto (cambiar negocio, tema)
│   │   │   ├── onboarding/page.tsx
│   │   │   ├── dashboard/page.tsx
│   │   │   ├── pos/page.tsx
│   │   │   ├── sales/page.tsx  · sales/[saleId]/page.tsx
│   │   │   ├── products/page.tsx
│   │   │   ├── inventory/page.tsx
│   │   │   ├── customers/page.tsx  · customers/[customerId]/page.tsx
│   │   │   ├── invoices/page.tsx  · invoices/[invoiceId]/page.tsx
│   │   │   ├── payments/page.tsx
│   │   │   ├── cash/page.tsx
│   │   │   ├── reports/page.tsx
│   │   │   ├── team/page.tsx
│   │   │   └── settings/page.tsx
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/route.ts
│   │   │   ├── openapi.json/route.ts
│   │   │   ├── docs/page.tsx        # interfaz de la documentación (Scalar)
│   │   │   ├── me/route.ts
│   │   │   ├── businesses/route.ts · businesses/[businessId]/route.ts
│   │   │   ├── products/route.ts · products/[productId]/route.ts
│   │   │   ├── categories/route.ts · categories/[categoryId]/route.ts
│   │   │   ├── units/route.ts
│   │   │   ├── inventory/route.ts · inventory/adjustments/route.ts · inventory/movements/route.ts
│   │   │   ├── customers/route.ts · customers/[customerId]/route.ts
│   │   │   ├── sales/route.ts · sales/[saleId]/route.ts
│   │   │   │   ├── void/route.ts · refunds/route.ts · invoices/route.ts
│   │   │   ├── payments/route.ts
│   │   │   ├── invoices/route.ts · invoices/[invoiceId]/route.ts
│   │   │   │   ├── pdf/route.ts · ticket/route.ts · void/route.ts
│   │   │   │   ├── fiscal/submit/route.ts · fiscal/status/route.ts
│   │   │   │   └── credit-notes/route.ts
│   │   │   ├── currencies/route.ts · exchange-rates/route.ts
│   │   │   ├── reports/summary/route.ts · reports/export/route.ts
│   │   │   ├── cash/route.ts · cash/open/route.ts · cash/close/route.ts · cash/movements/route.ts
│   │   │   ├── team/members/route.ts · team/members/[membershipId]/route.ts
│   │   │   │   └── team/invitations/route.ts · team/invitations/[invitationId]/revoke/route.ts
│   │   │   ├── settings/route.ts
│   │   │   └── fiscal/config/route.ts · fiscal/submissions/route.ts · fiscal/process/route.ts
│   │   ├── layout.tsx · globals.css · page.tsx (redirect)
│   ├── components/
│   │   ├── ui/                      # primitivas estilo shadcn/ui (button, card, dialog, table…)
│   │   ├── layout/                  # sidebar, topbar, business-switcher, theme-toggle
│   │   └── shared/                  # DataTable, formularios, badges de estado, money display
│   ├── integrations/
│   │   └── fiscal/                  # proveedores fiscales por jurisdicción
│   │       ├── types.ts             # contrato FiscalProvider
│   │       ├── registry.ts
│   │       └── providers/manual.ts  # placeholder honesto (no simula autorizaciones)
│   ├── lib/
│   │   ├── prisma.ts · auth.ts · auth.config.ts
│   │   ├── business-context.ts      # ctx validado por petición (membresía + permisos)
│   │   ├── api.ts                   # ApiError + handler uniforme de Route Handlers
│   │   ├── money.ts · money-format.ts
│   │   ├── permissions.ts           # claves de permisos + matriz de roles del sistema
│   │   ├── sequences.ts             # numeración de ventas/facturas (UPDATE…RETURNING)
│   │   └── utils.ts                 # cn(), fechas, helpers
│   ├── modules/
│   │   ├── businesses/  currencies/  catalog/  inventory/  customers/
│   │   ├── sales/  payments/  invoicing/  fiscal/  reports/  team/  settings/
│   │   │   └── (cada uno) schemas.ts · service.ts · repository.ts · types.ts
│   ├── store/
│   │   └── pos-cart.ts              # Zustand: carrito del POS
│   ├── hooks/
│   │   └── (api-client.ts · useSession.ts · hooks de TanStack Query por módulo)
│   ├── types/
│   └── middleware.ts
├── tests/
│   ├── unit/                        # Vitest: money, sales calc, allocation, sequences, permisos
│   └── e2e/                         # Playwright
├── docker-compose.yml               # PostgreSQL local (desarrollo/producción)
├── .env.example
├── package.json · tsconfig.json · tailwind.config.ts · postcss.config.mjs
└── vitest.config.ts · playwright.config.ts
```

Convenciones:

- `modules/*/schemas.ts` = validaciones Zod compartidas; `service.ts` = lógica; `repository.ts` = acceso a datos (siempre con `businessId`).
- Los Route Handlers son **delgados**: autentican/autorizan vía `lib/api.ts`, validan con Zod y delegan al servicio.
- Server Actions solo para contexto de sesión (negocio activo) y preferencias; las operaciones comerciales van por API REST para poder documentarse en OpenAPI.
