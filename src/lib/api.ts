import { NextResponse } from "next/server";
import { ZodError, type ZodType, type ZodTypeDef } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const Errors = {
  unauthenticated: (msg = "Sesión no válida o expirada") => new ApiError(401, "UNAUTHENTICATED", msg),
  forbidden: (msg = "No tienes permiso para esta operación", code = "FORBIDDEN") => new ApiError(403, code, msg),
  notFound: (msg = "Recurso no encontrado") => new ApiError(404, "NOT_FOUND", msg),
  conflict: (msg: string, details?: unknown) => new ApiError(409, "BUSINESS_RULE", msg, details),
  validation: (details?: unknown, msg = "Datos inválidos") => new ApiError(422, "VALIDATION_ERROR", msg, details),
  internal: (msg = "Error interno") => new ApiError(500, "INTERNAL", msg),
};

function replacer(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  return value;
}

export function ok(data: unknown, meta?: Record<string, unknown>, status = 200): NextResponse {
  const body = meta ? { data, meta } : { data };
  return new NextResponse(JSON.stringify(body, replacer), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export function fail(error: ApiError): NextResponse {
  return new NextResponse(
    JSON.stringify({ error: { code: error.code, message: error.message, details: error.details ?? null } }, replacer),
    { status: error.status, headers: { "content-type": "application/json; charset=utf-8" } }
  );
}

function normalizeError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof ZodError) {
    return Errors.validation(e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  if (e instanceof Error) {
    const known = ["INVALID_QUANTITY", "INVALID_UNIT_PRICE", "INVALID_DISCOUNT", "INVALID_TAX_RATE", "INVALID_RATE"];
    if (known.includes(e.message)) {
      return Errors.conflict(`Valor inválido en cálculo financiero (${e.message})`);
    }
    console.error("[api] unhandled:", e);
    return Errors.internal();
  }
  console.error("[api] unknown:", e);
  return Errors.internal();
}

/** Envoltorio estándar para Route Handlers con envelope de error uniforme. */
export function route(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  return fn().catch((e) => fail(normalizeError(e)));
}

export async function parseBody<T>(req: Request, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw Errors.validation(null, "JSON inválido");
  }
  return schema.parse(raw);
}

export function parseQuery<T>(url: string, schema: ZodType<T, ZodTypeDef, unknown>): T {
  const params = Object.fromEntries(new URL(url).searchParams.entries());
  return schema.parse(params);
}

export function getPagination(url: string, defaultPageSize = 20): { page: number; pageSize: number; skip: number; take: number } {
  const sp = new URL(url).searchParams;
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") ?? String(defaultPageSize), 10) || defaultPageSize));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}
