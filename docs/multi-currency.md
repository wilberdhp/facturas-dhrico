# Sistema multimoneda

## 1. Modelo

- **Catálogo global** `Currency`: código ISO, nombre, símbolo y **`decimals`** (USD/EUR=2, JPY=0, KWD/BHD=3…). **Nada asume 2 decimales**: todo redondeo usa los `decimals` de la moneda destino.
- **`BusinessCurrency`**: monedas habilitadas por negocio; exactamente una `isPrimary` (moneda principal/referencia). Cambiar la principal no altera registros históricos.
- **Precios por moneda** (`ProductPrice`): precio del producto en cada moneda habilitada; si una moneda no tiene precio definido, se **convierte** desde la moneda del precio base con la tasa efectiva del día.
- **`ExchangeRate`**: `businessId` + `baseCurrencyId` + `quoteCurrencyId` + `rate` con semántica **`1 base = rate quote`**, vigencia `validFrom` y origen `MANUAL` o `PROVIDER`. La **tasa efectiva** para un par (A→B) es la fila más reciente con `validFrom <= ahora`; si no existe directa, se usa la **inversa** de (B→A); si tampoco, conversión **cruzada vía la moneda principal** (A→P · P→B).

## 2. Reglas de registro histórico (inmutabilidad)

Toda operación registra en el momento:

| Operación | Campos conservados |
|---|---|
| `Sale` | `currencyId`, `exchangeRate` (hacia la moneda principal), importes en moneda de venta y `totalInPrimary` |
| `SaleItem` | precio unitario, costo, impuestos en moneda de venta |
| `Payment` | `currencyId` propia, `exchangeRate`, `convertedAmount` a la principal, fecha de conversión |
| `PaymentAllocation` | importe en la **moneda de la venta** |
| `CurrencyConversion` | log: origen→destino, importes, tasa aplicada, referencia (`SALE/PAYMENT/REPORT`) |
| Informes | conversión **a la moneda principal** usando la tasa registrada en cada venta/pago |

Cambiar tipos de cambio **nunca** modifica operaciones históricas: los informes históricos son reproducibles.

## 3. Aritmética del dinero

- Prisma `Decimal` (PostgreSQL `NUMERIC(18,4)`); en aplicación `decimal.js` con `ROUND_HALF_UP`.
- Redondeo **por línea** al número de decimales de la moneda de la venta; totales = suma de líneas redondeadas (evita diferencias de centavos).
- Conversión: `convertido = round(monto × tasa, decimalsDestino)`.
- Asignación de pagos entre monedas: `montoEnMonedaVenta = round(montoPago × tasaPago→Venta, decimalsVenta)`; el saldo de la venta se calcula en su moneda.
- Se rechaza sobre-pago (si `allowOverPayment` está desactivado) y pagos ≤ 0.

## 4. Pagos multidivisa

Una venta acepta **N pagos**, cada uno en su propia moneda:

```
venta: total 1000 HNL (moneda principal)
pago 1: 300 USD  (tasa 24.50)  → asigna 7350 HNL  ⚠ excede → rechazado o ajustado según configuración
pago 2: 500 EUR  (tasa 26.80)  → asigna 13400 HNL
```

El servicio valida que la suma de asignaciones ≤ total y actualiza `paidTotal`/`paymentStatus` (`UNPAID/PARTIAL/PAID`) **en la moneda de la venta**.

## 5. Proveedores de tipos de cambio

- `ExchangeRateSource.MANUAL`: carga manual desde UI (`Currencies`).
- `ExchangeRateSource.PROVIDER`: interfaz `ExchangeRateProvider` en `src/integrations/exchange-rates/` (con proveedor "manual" por defecto); un provider externo (p. ej. openexchangerates) puede sembrar tasas vía job/API. Las tasas traídas se registran con vigencia, nunca se sobreescriben.

## 6. Informes

- Selector de **moneda de visualización** (principal por defecto) y período.
- Todo importe de moneda distinta a la de visualización se convierte con la tasa **registrada en la operación** (histórica), y las tablas/tarjetas indican “convertido” cuando corresponde.
- **Nunca** se suman importes de monedas distintas sin conversión previa.
