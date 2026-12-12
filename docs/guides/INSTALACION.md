# Guía de Instalación Local

## Requisitos previos

- **Node.js:** `24.x` (verificado con `v24.19.0` y `npm 11.13.0`)
- **Go:** `1.26` (verificado con `go1.26.5`)
- **Docker y Docker Compose:** para levantar PostgreSQL 16 + PostGIS 3.4 (o instancia PostgreSQL/PostGIS equivalente accesible por red)
- **Git:** `2.40+`

## 1. Configuración de variables de entorno

```bash
cp .env.example .env
```

Edita `.env` ajustando al menos `POSTGRES_PASSWORD`, `JWT_SECRET` (mínimo 32 caracteres) y `FILE_SIGNING_SECRET` en entornos compartidos.

## 2. Levantar PostgreSQL + PostGIS y aplicar migraciones/semillas

```bash
docker compose up -d db
```

El script `infrastructure/postgres/00-init.sh` aplica automáticamente:
1. `database/migrations/000001_init_schema.up.sql` (tablas, PostGIS `EPSG:4326`, índice `GIST`, tabla `secuencia_codigos`).
2. `database/seeds/001_territorios_medellin.sql` (16 comunas, 5 corregimientos y 249 barrios urbanos oficiales).
3. `database/seeds/002_dev_users.sql` (solo si `SEED_DEV_DATA=true` en desarrollo).

## 3. Ejecutar el backend Go (`apps/api`)

```bash
cd apps/api
go mod download
go run ./cmd/server
```

El servidor expone `/api/v1/healthz`, `/api/v1/readyz` y los demás endpoints en `http://localhost:8080`.

## 4. Ejecutar el frontend PWA (`apps/web`)

```bash
cd apps/web
npm install
npm run dev
```

Abre `http://localhost:5173`. Para vista previa de demostración sin base de datos activa:

```bash
VITE_DEMO_MODE=true npm run dev
```

## 5. Ejecutar pruebas

```bash
# Backend Go
cd apps/api
go test ./...

# Frontend Vitest + React Testing Library
cd apps/web
npm run typecheck
npm run test:unit
```
