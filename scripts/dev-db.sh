#!/usr/bin/env bash
# Utilidades de PostgreSQL local para desarrollo (sin Docker):
#   ./scripts/dev-db.sh start | stop | status | psql
set -euo pipefail
BIN="$(cd "$(dirname "$0")/.." && pwd)/node_modules/@embedded-postgres/linux-x64/native/bin"
PGDATA="${PGDATA:-/tmp/facturas-pgdata}"
DB_USER="${DB_USER:-dhrico}"
DB_NAME="${DB_NAME:-facturas_dhrico}"
PORT="${DB_PORT:-5432}"

case "${1:-}" in
  init)
    if [ ! -d "$PGDATA" ]; then
      "$BIN/initdb" -D "$PGDATA" -U "$DB_USER" -A trust -E UTF8
    fi
    ;;
  start)
    mkdir -p "$(dirname "$PGDATA")"
    [ -d "$PGDATA" ] || "$0" init
    "$BIN/pg_ctl" -D "$PGDATA" -o "-p $PORT -c listen_addresses=127.0.0.1" -l /tmp/facturas-pg.log start || true
    # La base se crea con `npx prisma db push` (psql/createdb no vienen en el paquete embebido).
    echo "PostgreSQL listo en 127.0.0.1:$PORT (usuario $DB_USER)"
    ;;
  stop)
    "$BIN/pg_ctl" -D "$PGDATA" stop || true
    ;;
  status)
    "$BIN/pg_ctl" -D "$PGDATA" status || true
    ;;
  psql)
    echo "psql no está incluido; usa: npx prisma db push / studio"
    ;;
  *)
    echo "Uso: $0 init|start|stop|status|psql"
    ;;
esac
