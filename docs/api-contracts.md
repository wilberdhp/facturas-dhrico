# Contratos de API

REST bajo `/api/**`, JSON. OpenAPI 3.1 servida en **`GET /api/openapi.json`** e interfaz interactiva en **`/api/docs`** (Scalar). Este documento resume el contrato; el OpenAPI es la fuente máquina-verificable.

## Convenciones

- **Auth**: cookie de sesión JWT (Auth.js). Todas las rutas comerciales exigen sesión **y** contexto de negocio válido.
- **Contexto de negocio**: cookie `activeBusinessId` (fijada por el selector). Los handlers **ignoran** cualquier `businessId` del payload y usan el contexto validado en servidor.
- **Respuesta exitosa**: `{ "data": ... }` (listas: `{ "data": [...], "meta": { page, pageSize, total } }`).
- **Error**: `{ "error": { "code": string, "message": string, "details"?: any } }` con códigos estables:
  `UNAUTHENTICATED` 401 · `FORBIDDEN` 403 · `NOT_FOUND` 404 · `VALIDATION_ERROR` 422 · `BUSINESS_RULE` 409 · `IDEMPOTENT_REPLAY` 200 (con `data`) · `INTERNAL` 500.
- **Idempotencia**: `POST /api/sales` acepta `idempotencyKey` (único por negocio); repetición devuelve la venta original.
- **Paginación**: `?page=1&pageSize=20`; **búsqueda**: `?q=`; **orden**: `?sort=&order=`.

## Endpoints

### Sesión y contexto
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `*` | `/api/auth/[...nextauth]` | — | Auth.js (login/logout/sesión) |
| `GET` | `/api/me` | — | Usuario + membresías + contexto activo + permisos |

### Negocios
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/api/businesses` | — | Negocios del usuario (membresías) |
| `POST` | `/api/businesses` | — | Crear negocio (seed de roles/monedas/secuencias/ajustes) |
| `PATCH` | `/api/businesses/{businessId}` | `settings:write` | Datos comerciales/fiscales |

### Catálogo
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET`·`POST` | `/api/products` | `products:read`·`products:write` | Lista (filtros: q, categoría, estado) / crear (opcional stock inicial) |
| `GET`·`PATCH` | `/api/products/{productId}` | `products:read`·`products:write` | Detalle / actualizar |
| `GET`·`POST` | `/api/categories` | `products:read`·`products:write` | Categorías |
| `PATCH`·`DELETE` | `/api/categories/{categoryId}` | `products:write` | Editar / eliminar (si sin productos) |
| `GET` | `/api/units` | sesión | Unidades de medida |

### Inventario
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/api/inventory` | `inventory:read` | Stock (filtro `lowStock=true`) |
| `POST` | `/api/inventory/adjustments` | `inventory:adjust` | Ajuste (+/−) con motivo → movimiento |
| `GET` | `/api/inventory/movements` | `inventory:read` | Historial de movimientos |

### Clientes
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET`·`POST` | `/api/customers` | `customers:read`·`customers:write` | Lista (q) / crear |
| `GET`·`PATCH` | `/api/customers/{customerId}` | `customers:read`·`customers:write` | Detalle + resumen / actualizar |

### Ventas (POS)
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET`·`POST` | `/api/sales` | `sales:read`·`sales:create` | Lista con filtros / **crear venta** (transaccional, idempotente) |
| `GET` | `/api/sales/{saleId}` | `sales:read` | Detalle (líneas, pagos, devoluciones, factura) |
| `POST` | `/api/sales/{saleId}/void` | `sales:void` | Anular (solo si sin pagos vigentes) → revierte stock |
| `POST` | `/api/sales/{saleId}/refunds` | `sales:refund` | Devolución total/parcial (opcional reingreso a stock) |
| `POST` | `/api/sales/{saleId}/invoices` | `invoices:create` | Emitir factura (comercial `ISSUED` / fiscal en cola) |

### Pagos
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/api/payments` | `payments:read` | Pagos con filtros (venta, método, fechas) |

### Facturas
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/api/invoices` | `invoices:read` | Lista (tipo, estado, q) |
| `GET` | `/api/invoices/{invoiceId}` | `invoices:read` | Detalle + datos fiscales |
| `POST` | `/api/invoices/{invoiceId}/void` | `invoices:void` | Anular comercial (motivo) |
| `GET` | `/api/invoices/{invoiceId}/pdf` | `invoices:read` | PDF **A4** |
| `GET` | `/api/invoices/{invoiceId}/ticket` | `invoices:read` | PDF **ticket 80 mm** |
| `POST` | `/api/invoices/{invoiceId}/fiscal/submit` | `fiscal:submit` | Encolar/reintentar envío fiscal |
| `GET` | `/api/invoices/{invoiceId}/fiscal/status` | `invoices:read` | Estado + submissions + documento |
| `POST` | `/api/invoices/{invoiceId}/credit-notes` | `invoices:create` | Nota de crédito vinculada |

### Monedas y tipos de cambio
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/api/currencies` | sesión | Catálogo + habilitadas + principal + tasas vigentes |
| `POST` | `/api/exchange-rates` | `currencies:manage` | Registrar tasa (MANUAL) con vigencia |

### Informes
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/api/reports/summary` | `reports:read` | Ventas/ingresos/top productos/métodos/stock bajo/facturas pendientes/ganancia estimada — moneda de visualización + período |
| `GET` | `/api/reports/export` | `reports:read` | Excel (ExcelJS) del período |

### Caja
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/api/cash` | `cash:manage` | Sesión actual + movimientos |
| `POST` | `/api/cash/open` | `cash:manage` | Abrir caja (monto inicial) |
| `POST` | `/api/cash/close` | `cash:manage` | Cerrar caja (conteo) |
| `POST` | `/api/cash/movements` | `cash:manage` | Entrada/salida con motivo |

### Equipo
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/api/team/members` | `team:manage` | Membresías y roles |
| `PATCH` | `/api/team/members/{membershipId}` | `team:manage` | Roles/estado |
| `GET`·`POST` | `/api/team/invitations` | `team:manage` | Invitaciones |
| `POST` | `/api/team/invitations/{invitationId}/revoke` | `team:manage` | Revocar |

### Ajustes y fiscal
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| `GET`·`PATCH` | `/api/settings` | `settings:write` | Ajustes del negocio |
| `GET`·`PUT` | `/api/fiscal/config` | `fiscal:configure` | Configuración fiscal (proveedor/jurisdicción/credenciales) |
| `GET` | `/api/fiscal/submissions` | `invoices:read` | Cola/envíos (historial fiscal) |
| `POST` | `/api/fiscal/process` | `CRON_SECRET` (header) | Procesar cola (job/cron externo) |

### Documentación
| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/openapi.json` | Especificación OpenAPI 3.1 |
| `GET` | `/api/docs` | Interfaz (Scalar) |
