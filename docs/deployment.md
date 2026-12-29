# Despliegue

## Requisitos

- Node.js ≥ 18.17 (recomendado 20/22)
- PostgreSQL ≥ 14
- Variables de entorno (ver `.env.example`): `DATABASE_URL`, `AUTH_SECRET`, `NEXTAUTH_URL`/`AUTH_URL` (si aplica), `CRON_SECRET` para el procesador fiscal.

## Docker Compose (local/staging)

`docker-compose.yml` levanta PostgreSQL 16 con volumen persistente:

```bash
docker compose up -d
npm install && npm run db:push && npm run db:seed
npm run dev     # o: npm run build && npm start
```

## Producción

1. **Base de datos**: PostgreSQL gestionado (RDS/Neon/Supabase). Aplicar esquema con `prisma migrate deploy` (en producción usar migraciones, no `db push`).
2. **Build**: `npm ci && npm run build && npm start` (o Vercel/Docker).
3. **Secretos**: nunca en el código; usar gestor de secretos del proveedor. Rotar `AUTH_SECRET` invalida sesiones.
4. **Procesador fiscal**: programar `POST /api/fiscal/process` cada 1–5 min con header `x-cron-secret: $CRON_SECRET` (GitHub Actions cron, Vercel Cron, systemd timer…). Es seguro ejecutarlo concurrentemente (bloqueo optimista por estado).
5. **Backups**: PostgreSQL con PITR; la inmutabilidad de facturas depende también de backups.
6. **HTTPS** obligatorio (cookies Secure); configurar dominio en el proveedor.
7. **Monitoreo**: logs estructurados de Route Handlers; vigilar `FiscalSubmission.FAILED` y errores `INTERNAL`.

## Credenciales fiscales

Por negocio en `FiscalConfiguration`. En producción, preferir almacenar credenciales cifradas o inyectadas por el despliegue (variables de entorno por tenant) en lugar de JSON plano en BD.

## Pruebas en CI (recomendado)

```yaml
services: postgres:16
steps:
  - npm ci
  - npx prisma migrate deploy
  - npm test          # Vitest
  - npm run build
```
