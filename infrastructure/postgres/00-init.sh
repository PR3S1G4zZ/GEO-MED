#!/bin/sh
set -e

echo "Aplicando migraciones SQL versionadas..."
for f in /docker-entrypoint-initdb.d/01-migrations/*.up.sql; do
  echo " -> Ejecutando $f"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f "$f"
done

echo "Aplicando catálogo territorial oficial de Medellín..."
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/02-seeds/001_territorios_medellin.sql

if [ "${SEED_DEV_DATA:-false}" = "true" ] && [ -f /docker-entrypoint-initdb.d/02-seeds/002_dev_users.sql ]; then
  echo "Aplicando usuarios de prueba (solo entorno de desarrollo)..."
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/02-seeds/002_dev_users.sql
fi
