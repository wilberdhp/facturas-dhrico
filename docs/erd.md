# Entidades y relaciones (ERD)

Todas las entidades comerciales llevan `businessId` (aislamiento por negocio), índices sobre él y, cuando corresponde, unicidad compuesta `[businessId, …]`. Los importes y cantidades usan `Decimal(18,4)`; tasas de cambio `Decimal(18,8)`; tasas de impuesto `Decimal(7,4)`. Registros con **snapshot** (históricos inmutables): `SaleItem`, `InvoiceItem`, `Invoice.customerSnapshot`, `ExchangeRate` aplicada en `Sale`/`Payment`/`CurrencyConversion`.

## Diagrama (núcleo)

```mermaid
erDiagram
    User ||--o{ BusinessMembership : tiene
    Business ||--o{ BusinessMembership : membresias
    BusinessMembership }o--o{ Role : MembershipRole
    Role }o--o{ Permission : RolePermission
    Business ||--o{ Invitation : invita

    Business ||--o{ BusinessCurrency : monedas
    Currency ||--o{ BusinessCurrency : habilitada_en
    Business ||--o{ ExchangeRate : tipos_de_cambio
    Currency ||--o{ ExchangeRate : base_quote

    Business ||--o{ Category : categorias
    Business ||--o{ Product : productos
    Category ||--o{ Product : agrupa
    UnitOfMeasure ||--o{ Product : unidad
    Product ||--o{ ProductVariant : variantes
    Product ||--o{ ProductPrice : precios_por_moneda
    Currency ||--o{ ProductPrice : moneda
    Product ||--o| Inventory : stock
    Inventory ||--o{ InventoryMovement : movimientos
    Inventory ||--o{ StockAdjustment : ajustes

    Business ||--o{ Customer : clientes
    Business ||--o{ Sale : ventas
    Customer ||--o{ Sale : compra
    Sale ||--o{ SaleItem : lineas
    Product ||--o{ SaleItem : producto_snapshot
    Sale ||--o{ Payment : pagos
    Payment ||--o{ PaymentAllocation : asignaciones
    Sale ||--o{ PaymentAllocation : asignado_a
    Sale ||--o{ Refund : devoluciones
    Sale ||--o| Invoice : factura

    Business ||--o{ Invoice : facturas
    Invoice ||--o{ InvoiceItem : lineas
    Invoice ||--o{ FiscalSubmission : envios_fiscales
    FiscalSubmission ||--o| FiscalDocument : documento
    Business ||--o| FiscalConfiguration : config_fiscal

    Business ||--o{ DocumentSequence : numeracion
    Business ||--o{ CashRegister : cajas
    CashRegister ||--o{ CashMovement : movimientos
    Business ||--o{ BusinessSettings : ajustes
    Business ||--o{ Tax : impuestos
    Business ||--o{ AuditLog : auditoria
    Business ||--o{ CurrencyConversion : conversiones
```

## Entidades

### Usuarios y negocios
| Modelo | Descripción | Notas clave |
|---|---|---|
| `User` | Cuenta global (email único, `passwordHash` bcrypt) | estado activo, timestamps |
| `Business` | Negocio (información comercial y fiscal, `ownerId`) | `slug` único; `defaultCurrencyId` |
| `BusinessMembership` | Pertenencia usuario↔negocio, `isActive` | única por `[businessId, userId]` |
| `Role` | Roles del sistema (copiados por negocio al crearlo) o personalizados | `isSystem`, única `[businessId, key]` |
| `Permission` | Permisos globales (`products:write`, `sales:create`…) | sembrados |
| `RolePermission` | N–N rol↔permiso | |
| `MembershipRole` | N–N membresía↔rol (roles **por negocio**) | |
| `Invitation` | Invitación por email con token y expiración | estados `PENDING/ACCEPTED/EXPIRED/REVOKED` |
| `AuditLog` | Registro de auditoría por negocio | acción, entidad, metadata JSON, IP |

### Productos e inventario
| Modelo | Descripción | Notas clave |
|---|---|---|
| `Category` | Categorías por negocio (auto-referencia opcional) | única `[businessId, name]` |
| `UnitOfMeasure` | Unidades globales sembradas (unidad, kg, caja…) | |
| `Product` | Producto con SKU/código de barras, precios, moneda, unidad, estado | únicas `[businessId, sku]`, `[businessId, barcode]`; `trackInventory` |
| `ProductVariant` | Variantes con atributos JSON y delta de precio | |
| `ProductPrice` | Precio por producto **y moneda** | única `[productId, currencyId]` |
| `Inventory` | Stock por producto (cantidad, umbral de stock bajo) | única por producto |
| `InventoryMovement` | Movimientos `IN/OUT/ADJUSTMENT` con referencia y `balanceAfter` | auditoría de existencias |
| `StockAdjustment` | Ajuste con motivo, ligado a su movimiento | |

### Clientes y ventas
| Modelo | Descripción | Notas clave |
|---|---|---|
| `Customer` | Cliente por negocio | email/teléfono/taxId, `creditLimit` |
| `Sale` | Venta: moneda, tasa aplicada, subtotal/descuento/impuesto/total, estado, estado de pago | única `[businessId, idempotencyKey]`; snapshots |
| `SaleItem` | Líneas con snapshot (nombre, SKU, costo, tasa impuesto) | `productId` opcional (items personalizados) |
| `Payment` | Pago con **su propia moneda y tasa**, método, importe convertido | históricos inmutables (solo `VOIDED`) |
| `PaymentAllocation` | Asignación pago↔venta en moneda de la venta | soporta 1 pago a N ventas y pagos parciales |
| `Refund` | Devolución (total/parcial) con opción de reingreso a stock | ligada a la venta |
| `CashRegister` | Sesión de caja (apertura/cierre, montos esperados) | |
| `CashMovement` | Entradas/salidas de caja con motivo | |

### Facturación
| Modelo | Descripción | Notas clave |
|---|---|---|
| `Invoice` | Factura comercial o fiscal: tipo, estado, serie/número, snapshot del cliente, importes | única `[businessId, serie, numero]`; fiscal: `externalId`, `authorizedAt`, `providerResponse` |
| `InvoiceItem` | Líneas de factura (snapshot) | |
| `DocumentSequence` | Numeración por `[businessId, tipo, serie]` con `nextNumber` | asignación atómica `UPDATE…RETURNING` |
| `FiscalConfiguration` | Config fiscal por negocio: proveedor, jurisdicción, credenciales | única por negocio |
| `FiscalSubmission` | Job de envío fiscal: estado, intentos, `nextRetryAt`, último error | cola asíncrona con reintentos |
| `FiscalDocument` | Documento fiscal autorizado: `externalId`, payload/respuesta JSON | conservación completa del histórico |

### Monedas y administración
| Modelo | Descripción | Notas clave |
|---|---|---|
| `Currency` | Moneda ISO con `decimals` (JPY=0, KWD=3…) y símbolo | catálogo global |
| `BusinessCurrency` | Monedas habilitadas por negocio, una `isPrimary` | |
| `ExchangeRate` | Tasa `1 base = rate quote` con vigencia (`validFrom`) y origen `MANUAL/PROVIDER` | la vigente es la última `validFrom <= ahora` |
| `CurrencyConversion` | Log histórico de conversiones aplicadas | referencia a la operación |
| `BusinessSettings` | Ajustes por negocio (numeración, zona horaria, `allowNegativeStock`…) | única por negocio |
| `Tax` | Impuestos por negocio (nombre, tasa) | |

## Restricciones de integridad

- Unicidades anti-duplicación: `[businessId, idempotencyKey]` en `Sale`; `[businessId, serie, numero]` en `Invoice`; `[productId, currencyId]`; `[businessId, userId]`.
- Todo movimiento de inventario escribe `balanceAfter`; el stock se actualiza **solo** dentro de la misma transacción de la operación.
- Estados financieros: `Payment` y `Invoice` nunca se borran; se marcan `VOIDED/CANCELLED`.
- `onDelete` en relaciones comerciales: `Restrict` por defecto; los históricos conservan referencias.
