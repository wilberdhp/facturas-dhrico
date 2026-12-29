# Autenticación y permisos

## 1. Autenticación

- **Auth.js (NextAuth v5)** con proveedor **Credentials** (email + contraseña, hash `bcryptjs`).
- Estrategia de sesión **JWT** en cookie httpOnly (`AUTH_SECRET` desde variables de entorno; `trustHost` en entornos gestionados).
- El token JWT guarda `sub` (userId), name/email; **no** guarda negocio ni permisos (eso se resuelve por petición para permitir cambios sin re-login).
- Middleware (edge) protege páginas: sin sesión → `/login`; con sesión en `/login` → `/dashboard`. Las rutas `/api/**` se autorizan **dentro** de cada handler (el middleware no usa Prisma).

## 2. Contexto de negocio activo

- Cookie httpOnly `activeBusinessId` fijada mediante Server Action desde el **selector de negocios**.
- `getBusinessContext()` (servidor, por petición):
  1. `auth()` → usuario de sesión;
  2. cookie → `businessId` candidato;
  3. valida **membresía activa** en BD; si no existe o está inactiva → 403 (o fallback a la primera membresía en páginas);
  4. carga roles de la membresía + permisos agregados → `ctx = { user, business, membership, permissions }`.
- **El frontend nunca decide permisos ni negocio**: un `businessId` del payload se ignora; el servidor usa siempre el contexto validado.

## 3. Roles del sistema

Se crean (copiados) por negocio al crearlo, con su matriz de permisos sembrada. Los roles viven **en la membresía**, no en el usuario global: la misma persona puede ser `SELLER` en un negocio y `ACCOUNTANT` en otro.

| Rol | Alcance |
|---|---|
| `OWNER` | Propietario global de sus negocios: todos los permisos |
| `ADMIN` | Administración completa de un negocio asignado: todos los permisos del negocio |
| `SELLER` | POS, ventas, clientes, pagos, facturas comerciales, caja |
| `INVENTORY_MANAGER` | Catálogo, categorías, inventario y ajustes |
| `ACCOUNTANT` | Facturas, fiscal, pagos, devoluciones, informes |

## 4. Permisos (claves)

```
dashboard:view · pos:use
products:read · products:write
inventory:read · inventory:adjust
customers:read · customers:write
sales:read · sales:create · sales:void · sales:refund
payments:read · payments:create
invoices:read · invoices:create · invoices:void
fiscal:submit · fiscal:configure
currencies:manage · reports:read
cash:manage · team:manage · settings:write
```

## 5. Matriz rol → permisos

| Permiso | OWNER | ADMIN | SELLER | INVENTORY | ACCOUNTANT |
|---|:-:|:-:|:-:|:-:|:-:|
| dashboard:view | ✅ | ✅ | ✅ | ✅ | ✅ |
| pos:use | ✅ | ✅ | ✅ | — | — |
| products:read | ✅ | ✅ | ✅ | ✅ | ✅ |
| products:write | ✅ | ✅ | — | ✅ | — |
| inventory:read | ✅ | ✅ | ✅ | ✅ | — |
| inventory:adjust | ✅ | ✅ | — | ✅ | — |
| customers:read | ✅ | ✅ | ✅ | — | ✅ |
| customers:write | ✅ | ✅ | ✅ | — | — |
| sales:read | ✅ | ✅ | ✅ | ✅ | ✅ |
| sales:create | ✅ | ✅ | ✅ | — | — |
| sales:void | ✅ | ✅ | — | — | ✅ |
| sales:refund | ✅ | ✅ | — | — | ✅ |
| payments:read | ✅ | ✅ | ✅ | — | ✅ |
| payments:create | ✅ | ✅ | ✅ | — | ✅ |
| invoices:read | ✅ | ✅ | ✅ | — | ✅ |
| invoices:create | ✅ | ✅ | ✅ | — | ✅ |
| invoices:void | ✅ | ✅ | — | — | ✅ |
| fiscal:submit | ✅ | ✅ | — | — | ✅ |
| fiscal:configure | ✅ | ✅ | — | — | — |
| currencies:manage | ✅ | ✅ | — | — | — |
| reports:read | ✅ | ✅ | — | — | ✅ |
| cash:manage | ✅ | ✅ | ✅ | — | — |
| team:manage | ✅ | ✅ | — | — | — |
| settings:write | ✅ | ✅ | — | — | — |

La matriz vive en `src/lib/permissions.ts` (fuente única) y se siembra en BD (`Role`/`RolePermission`) al crear el negocio. `assertPermission(ctx, key)` la verifica en el servidor para cada operación; la UI la consulta para mostrar/ocultar acciones (la ocultación es cosmética; la seguridad está en el servidor).

## 6. Empleados e invitaciones

- `POST /api/team/invitations` crea `Invitation` (email, roles, token con expiración, estado `PENDING`). El envío de email queda como integración externa; la UI entrega el **enlace de invitación** para copiar/compartir.
- Aceptar invitación: usuario existente o registro nuevo consume el token → crea `BusinessMembership` + `MembershipRole`.
- Activar/desactivar membresía y cambiar roles: `PATCH /api/team/members/[membershipId]` (permiso `team:manage`). El OWNER de un negocio no puede ser degradado ni desactivado desde otro miembro.
- Actividad de empleados: `AuditLog` consulta por usuario/acción/fecha (UI en `Team` → historial).

## 7. Auditoría

Operaciones sensibles (venta, anulación, devolución, factura, envío fiscal, ajustes de stock, cambios de roles/configuración) escriben `AuditLog`: `userId`, acción, entidad, `entityId`, metadata JSON, IP/User-Agent cuando disponible.
