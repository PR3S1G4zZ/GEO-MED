#!/bin/sh
set -eu

: "${DATABASE_URL:?DATABASE_URL debe apuntar a PostgreSQL}"
export PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-10}"

set -- /app/database/migrations/*.up.sql
[ -f "$1" ] || { echo "No se encontraron migraciones" >&2; exit 1; }

# Una sola sesión mantiene el bloqueo durante las migraciones y la carga del catálogo.
{
  cat <<'SQL'
SELECT pg_advisory_lock(608124631);
CREATE TABLE IF NOT EXISTS geo_schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
SQL
  for migration do
    version=${migration##*/}
    printf '%s\n' \
      "SELECT NOT EXISTS (SELECT 1 FROM geo_schema_migrations WHERE version = '$version') AS pending \\gset" \
      '\if :pending' \
      'BEGIN;' \
      "\\i $migration" \
      "INSERT INTO geo_schema_migrations (version) VALUES ('$version');" \
      'COMMIT;' \
      '\endif'
  done
  printf '%s\n' '\i /app/database/seeds/001_territorios_medellin.sql'
} | psql -X --set=ON_ERROR_STOP=1 --dbname="$DATABASE_URL"
