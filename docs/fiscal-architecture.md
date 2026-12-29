# Arquitectura fiscal (facturación electrónica)

## 1. Principios

1. **La operación comercial (venta) y la emisión fiscal están desacopladas.** Una venta se registra siempre; la factura fiscal se emisión **asíncrona** vía cola con reintentos. Una indisponibilidad del proveedor **nunca** bloquea el POS ni provoca ventas/facturas duplicadas.
2. **No se simulan autorizaciones fiscales.** Sin proveedor configurado (o proveedor no disponible), el envío falla con un error explícito y la factura permanece `PENDING`. Un documento comercial **jamás** se presenta como factura fiscal autorizada.
3. **Por jurisdicción y proveedor**: cada país/VTech tiene su integración propia bajo un contrato común.
4. **Trazabilidad total**: `externalId`, respuestas crudas del proveedor (`FiscalDocument.payload/response`), fechas de envío/autorización, intentos y errores quedan conservados e inmutables.
5. Estados y transiciones definitivos **se adaptan a cada proveedor**; el núcleo define el conjunto común.

## 2. Ciclo de vida de la factura fiscal

```
DRAFT ──emitir──▶ PENDING ──cola──▶ SUBMITTED ──▶ AUTHORIZED
                    │                    │              │
                    │                    ├──▶ REJECTED  ├──▶ CANCELLED (nota/cancelación por proveedor)
                    └── sin proveedor: PENDING + error explícito (reintentable)
```

- Facturas **comerciales**: `ISSUED` → `VOIDED/CANCELLED` (motivo requerido). Inmutables tras emisión.
- Facturas **fiscales**: `DRAFT → PENDING → SUBMITTED → AUTHORIZED | REJECTED → CANCELLED`. `AUTHORIZED` solo lo declara el **proveedor real**.

## 3. Contrato del proveedor (`src/integrations/fiscal/types.ts`)

```ts
export interface FiscalProvider {
  key: string                       // p.ej. "afip-ar", "sunat-pe", "manual"
  jurisdiction: string              // p.ej. "AR", "PE"
  validateConfig(config: FiscalConfig): ConfigValidation
  validateDocument(input: FiscalDocumentInput): Promise<ValidationResult>
  transform(input: FiscalDocumentInput): Promise<unknown>          // payload del proveedor
  submit(payload: unknown, input: FiscalDocumentInput): Promise<FiscalSubmitResult>
  // FiscalSubmitResult: { externalId?, status: SUBMITTED|AUTHORIZED|REJECTED, raw }
  fetchStatus(ref: FiscalRef): Promise<FiscalStatusResult>
  cancel(ref: FiscalRef, reason: string): Promise<FiscalCancelResult>
  createCreditNote?(input: CreditNoteInput): Promise<FiscalSubmitResult>
}
```

- `registry.ts`: `getFiscalProvider(key)` — registro de proveedores; añadir una jurisdicción = crear `providers/afip-ar.ts` que implemente la interfaz y registrarlo. **El resto de la plataforma no cambia.**
- `providers/manual.ts`: proveedor base que **no emite**: `submit()` lanza `FISCAL_PROVIDER_NOT_CONFIGURED` (mensaje claro) para que la cola registre el fallo y reintente cuando se configure uno real. Es un placeholder honesto, no una simulación.
- Credenciales por negocio en `FiscalConfiguration` (JSON cifrable; en producción usar KMS/vault o variables de entorno por despliegue).

## 4. Cola de envíos (`FiscalSubmission`)

- Al confirmar una venta con factura fiscal: se crea `Invoice(status=PENDING)` + `FiscalSubmission(status=QUEUED)` **en la misma transacción** de la venta. Nada se envía dentro de esa transacción.
- **Procesador** (`src/modules/fiscal/processor.ts`, invocado por `POST /api/fiscal/process` con `CRON_SECRET` o botón manual):
  1. toma `QUEUED` (o `FAILED` con `nextRetryAt <= now`), marca `PROCESSING`,
  2. `transform()` → `submit()` del proveedor,
  3. éxito: guarda `FiscalDocument`, `externalId`, `authorizedAt` si `AUTHORIZED` → factura `AUTHORIZED/SUBMITTED`,
  4. fallo: incrementa `attempts`, calcula `nextRetryAt` con **backoff exponencial** (1m, 5m, 30m, 2h…), `maxAttempts` configurable; agotados → `FAILED` (reprocesable manualmente),
  5. bloqueo optimista por estado para evitar doble procesamiento concurrente.
- Reintento manual desde UI (Historial fiscal) y consulta de estado (`fetchStatus`) para proveedores que autorizan después de aceptar.

## 5. Rechazos, notas de crédito y cancelaciones

- `REJECTED`: se conserva el motivo del proveedor; la factura queda rechazada y permite re-emisión como nuevo documento (sin borrar el rechazado).
- **Notas de crédito**: `POST /api/invoices/[id]/credit-notes` → nueva factura negativa vinculada (`relatedInvoiceId`) con `documentType=CREDIT_NOTE`, enviada por la misma cola.
- **Cancelaciones**: `cancel()` del proveedor; estado `CANCELLED` con respuesta conservada. Las facturas comerciales se anulan localmente (`VOIDED` + motivo) sin implicaciones fiscales.
- Las facturas emitidas/autorizadas **no se modifican ni eliminan** jamás.

## 6. Datos conservados en cada factura fiscal

`externalId` (CAE/CDR/UUID según jurisdicción), `authorizedAt`, `providerKey`, `FiscalDocument.payload` (lo enviado), `FiscalDocument.response` (crudo del proveedor), errores de cada intento (`FiscalSubmission.lastError`, `attempts`), y el PDF fiscal generado con los datos autorizados.
