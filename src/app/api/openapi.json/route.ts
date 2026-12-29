import { NextResponse } from "next/server";

export const runtime = "nodejs";

const errorEnvelope = {
  type: "object",
  properties: {
    error: {
      type: "object",
      properties: {
        code: { type: "string", example: "BUSINESS_RULE" },
        message: { type: "string" },
        details: {},
      },
    },
  },
};

const okEnvelope = (dataSchema: object) => ({
  type: "object",
  properties: { data: dataSchema, meta: { type: "object" } },
});

const jsonBody = (schema: object) => ({
  required: true,
  content: { "application/json": { schema } },
});

function op(summary: string, tag: string, permission?: string, params?: object[], body?: object, status = 200) {
  return {
    tags: [tag],
    summary,
    security: [{ sessionCookie: [] }],
    ...(params ? { parameters: params } : {}),
    ...(body ? { requestBody: body } : {}),
    responses: {
      [status]: { description: "OK", content: { "application/json": { schema: okEnvelope({}) } } },
      "401": { description: "No autenticado", content: { "application/json": { schema: errorEnvelope } } },
      "403": { description: "Sin permiso", content: { "application/json": { schema: errorEnvelope } } },
      ...(permission ? { "403": { description: `Requiere permiso ${permission}`, content: { "application/json": { schema: errorEnvelope } } } } : {}),
      "422": { description: "Validación", content: { "application/json": { schema: errorEnvelope } } },
      "409": { description: "Regla de negocio", content: { "application/json": { schema: errorEnvelope } } },
    },
  };
}

export async function GET() {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "Facturas Dhrico API",
      version: "1.0.0",
      description:
        "API multiempresa de ventas, facturación e inventario. El contexto de negocio se resuelve con la cookie `activeBusinessId` (fijada por el selector); los `businessId` del payload se ignoran y la membresía/permisos se validan en servidor.",
    },
    servers: [{ url: "/" }],
    components: {
      securitySchemes: {
        sessionCookie: { type: "apiKey", in: "cookie", name: "authjs.session-token" },
      },
      schemas: {
        Sale: { type: "object", properties: { id: { type: "string" }, number: { type: "string" }, total: { type: "string" }, status: { type: "string" }, paymentStatus: { type: "string" } } },
        Invoice: { type: "object", properties: { id: { type: "string" }, series: { type: "string" }, number: { type: "string" }, type: { type: "string", enum: ["COMMERCIAL", "FISCAL"] }, status: { type: "string", enum: ["DRAFT", "PENDING", "SUBMITTED", "AUTHORIZED", "REJECTED", "CANCELLED", "ISSUED", "VOIDED"] } } },
      },
    },
    paths: {
      "/api/me": { get: op("Sesión, membresías y contexto activo", "Sesión") },
      "/api/businesses": {
        get: op("Negocios del usuario", "Negocios"),
        post: op("Crear negocio (seed de roles/monedas/secuencias)", "Negocios", undefined, undefined, jsonBody({ type: "object", required: ["name"], properties: { name: { type: "string" }, currencyCode: { type: "string", example: "USD" }, extraCurrencyCodes: { type: "array", items: { type: "string" } } } }), 201),
        patch: op("Actualizar datos del negocio activo", "Negocios", "settings:write", undefined, jsonBody({ type: "object", properties: { name: { type: "string" } } })),
      },
      "/api/products": {
        get: op("Listar productos (q, categoryId, status)", "Catálogo", "products:read", [{ name: "q", in: "query", schema: { type: "string" } }, { name: "page", in: "query", schema: { type: "integer" } }]),
        post: op("Crear producto (stock inicial opcional)", "Catálogo", "products:write", undefined, jsonBody({ type: "object", required: ["name", "salePrice", "saleCurrencyId", "unitId"], properties: { name: { type: "string" }, sku: { type: "string" }, barcode: { type: "string" }, salePrice: { type: "string" }, saleCurrencyId: { type: "string" }, unitId: { type: "string" }, trackInventory: { type: "boolean" }, initialStock: { type: "string" } } }), 201),
      },
      "/api/products/{productId}": {
        get: op("Detalle de producto", "Catálogo", "products:read"),
        patch: op("Actualizar producto", "Catálogo", "products:write"),
      },
      "/api/categories": {
        get: op("Categorías", "Catálogo", "products:read"),
        post: op("Crear categoría", "Catálogo", "products:write", undefined, jsonBody({ type: "object", required: ["name"], properties: { name: { type: "string" } } }), 201),
      },
      "/api/categories/{categoryId}": {
        patch: op("Actualizar categoría", "Catálogo", "products:write"),
        delete: op("Eliminar categoría (sin productos)", "Catálogo", "products:write"),
      },
      "/api/units": { get: op("Unidades de medida", "Catálogo") },
      "/api/inventory": { get: op("Stock (lowStock=true para alertas)", "Inventario", "inventory:read") },
      "/api/inventory/adjustments": { post: op("Ajuste de stock con motivo", "Inventario", "inventory:adjust", undefined, jsonBody({ type: "object", required: ["productId", "quantityDelta", "reason"], properties: { productId: { type: "string" }, quantityDelta: { type: "string" }, reason: { type: "string" } } }), 201) },
      "/api/inventory/movements": { get: op("Historial de movimientos", "Inventario", "inventory:read") },
      "/api/customers": {
        get: op("Clientes (q)", "Clientes", "customers:read"),
        post: op("Crear cliente", "Clientes", "customers:write", undefined, jsonBody({ type: "object", required: ["name"], properties: { name: { type: "string" }, taxId: { type: "string" } } }), 201),
      },
      "/api/customers/{customerId}": {
        get: op("Cliente + resumen + ventas recientes", "Clientes", "customers:read"),
        patch: op("Actualizar cliente", "Clientes", "customers:write"),
      },
      "/api/sales": {
        get: op("Historial de ventas (filtros)", "Ventas", "sales:read"),
        post: op("Crear venta (transaccional, idempotente)", "Ventas", "sales:create", undefined, jsonBody({ type: "object", required: ["items", "currencyId"], properties: { items: { type: "array", items: { type: "object", properties: { productId: { type: "string" }, name: { type: "string" }, quantity: { type: "string" }, unitPrice: { type: "string" }, discountRate: { type: "string" }, taxRate: { type: "string" } } } }, customerId: { type: "string" }, currencyId: { type: "string", example: "USD" }, payments: { type: "array", items: { type: "object", properties: { method: { type: "string", enum: ["CASH", "CARD", "BANK_TRANSFER", "MOBILE", "OTHER"] }, amount: { type: "string" }, currencyId: { type: "string" } } } }, issueInvoice: { type: "boolean" }, invoiceType: { type: "string", enum: ["COMMERCIAL", "FISCAL"] }, idempotencyKey: { type: "string" } } }), 201),
      },
      "/api/sales/{saleId}": { get: op("Detalle de venta", "Ventas", "sales:read") },
      "/api/sales/{saleId}/void": { post: op("Anular venta (sin pagos)", "Ventas", "sales:void", undefined, jsonBody({ type: "object", required: ["reason"], properties: { reason: { type: "string" } } })) },
      "/api/sales/{saleId}/refunds": { post: op("Devolución total/parcial", "Ventas", "sales:refund", undefined, jsonBody({ type: "object", required: ["kind"], properties: { kind: { type: "string", enum: ["FULL", "PARTIAL"] }, amount: { type: "string" }, restock: { type: "boolean" } } }), 201) },
      "/api/sales/{saleId}/invoices": { post: op("Emitir factura de la venta", "Ventas", "invoices:create", undefined, jsonBody({ type: "object", properties: { type: { type: "string", enum: ["COMMERCIAL", "FISCAL"] } } }), 201) },
      "/api/payments": { get: op("Pagos con filtros", "Pagos", "payments:read") },
      "/api/invoices": { get: op("Facturas (tipo, estado, q)", "Facturas", "invoices:read") },
      "/api/invoices/{invoiceId}": { get: op("Detalle de factura", "Facturas", "invoices:read") },
      "/api/invoices/{invoiceId}/pdf": { get: op("PDF A4", "Facturas", "invoices:read"), responses: { "200": { description: "PDF", content: { "application/pdf": { schema: { type: "string", format: "binary" } } } } } },
      "/api/invoices/{invoiceId}/ticket": { get: op("PDF ticket 80mm", "Facturas", "invoices:read"), responses: { "200": { description: "PDF", content: { "application/pdf": { schema: { type: "string", format: "binary" } } } } } },
      "/api/invoices/{invoiceId}/void": { post: op("Anular factura (comercial)", "Facturas", "invoices:void", undefined, jsonBody({ type: "object", required: ["reason"], properties: { reason: { type: "string" } } })) },
      "/api/invoices/{invoiceId}/fiscal/submit": { post: op("Encolar envío fiscal", "Fiscal", "fiscal:submit", undefined, undefined, 202) },
      "/api/invoices/{invoiceId}/fiscal/status": { get: op("Estado fiscal (submissions + documentos)", "Fiscal", "invoices:read") },
      "/api/invoices/{invoiceId}/credit-notes": { post: op("Nota de crédito (fiscal autorizada)", "Fiscal", "invoices:create", undefined, jsonBody({ type: "object", required: ["reason"], properties: { reason: { type: "string" } } }), 201) },
      "/api/currencies": { get: op("Catálogo + habilitadas + tasas vigentes", "Monedas") },
      "/api/exchange-rates": { post: op("Registrar tasa manual", "Monedas", "currencies:manage", undefined, jsonBody({ type: "object", required: ["baseCurrencyId", "quoteCurrencyId", "rate"], properties: { baseCurrencyId: { type: "string" }, quoteCurrencyId: { type: "string" }, rate: { type: "string" } } }), 201) },
      "/api/reports/summary": { get: op("Resumen del período en moneda de visualización", "Informes", "reports:read") },
      "/api/reports/export": { get: op("Exportar Excel del período", "Informes", "reports:read"), responses: { "200": { description: "XLSX", content: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { schema: { type: "string", format: "binary" } } } } } },
      "/api/cash": { get: op("Sesión de caja actual (history=true para sesiones)", "Caja", "cash:manage") },
      "/api/cash/open": { post: op("Abrir caja", "Caja", "cash:manage", undefined, jsonBody({ type: "object", properties: { openingAmount: { type: "string" } } }), 201) },
      "/api/cash/close": { post: op("Cerrar caja", "Caja", "cash:manage", undefined, jsonBody({ type: "object", required: ["closingAmount"], properties: { closingAmount: { type: "string" } } })) },
      "/api/cash/movements": { post: op("Entrada/salida de caja", "Caja", "cash:manage", undefined, jsonBody({ type: "object", required: ["type", "amount", "reason"], properties: { type: { type: "string", enum: ["IN", "OUT"] }, amount: { type: "string" }, reason: { type: "string" } } }), 201) },
      "/api/team/members": { get: op("Miembros y roles", "Equipo", "team:manage") },
      "/api/team/members/{membershipId}": { patch: op("Cambiar roles/estado", "Equipo", "team:manage") },
      "/api/team/invitations": {
        get: op("Invitaciones", "Equipo", "team:manage"),
        post: op("Invitar por email (entrega enlace)", "Equipo", "team:manage", undefined, jsonBody({ type: "object", required: ["email", "roleKeys"], properties: { email: { type: "string" }, roleKeys: { type: "array", items: { type: "string" } } } }), 201),
      },
      "/api/team/invitations/{invitationId}/revoke": { post: op("Revocar invitación", "Equipo", "team:manage") },
      "/api/invitations/{token}": {
        get: op("Info pública de invitación", "Invitaciones"),
        post: op("Aceptar invitación (registro opcional)", "Invitaciones"),
      },
      "/api/settings": {
        get: op("Ajustes del negocio", "Ajustes", "settings:write"),
        patch: op("Actualizar ajustes", "Ajustes", "settings:write"),
      },
      "/api/fiscal/config": {
        get: op("Configuración fiscal", "Fiscal", "settings:write"),
        put: op("Actualizar configuración fiscal (proveedor/jurisdicción)", "Fiscal", "fiscal:configure"),
      },
      "/api/fiscal/submissions": { get: op("Cola/historial de envíos fiscales", "Fiscal", "invoices:read") },
      "/api/fiscal/process": { post: op("Procesar cola (cron o manual)", "Fiscal", "fiscal:submit") },
    },
  };

  return NextResponse.json(spec);
}

export const dynamic = "force-dynamic";
