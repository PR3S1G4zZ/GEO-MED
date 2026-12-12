# Reporte de Pruebas y Verificación Técnica

Este documento registra únicamente los comandos, resultados, alcances y bloqueos efectivamente observados durante la verificación del proyecto. No extrapola resultados de suites no ejecutadas ni oculta limitaciones de alcance.

---

## 1. Resumen Ejecutivo de Estado

| Suite / Verificación | Alcance | Momento de ejecución | Resultado observado |
| :--- | :--- | :--- | :--- |
| Backend Go (`go test -count=1 -v ./...`) | Dominio, almacenamiento local/S3, adaptador ArcGIS simulado, HTTP RBAC/idempotencia/concurrencia | Tras última edición de código Go | **Aprobado** (4 paquetes con pruebas en verde; 0 fallos) |
| Backend Análisis Estático y Compilación (`go vet ./...`, `go build ./...`) | Todos los paquetes de `apps/api` | Tras última edición de código Go | **Aprobado** (exit code `0`) |
| Integración PostgreSQL + PostGIS (`//go:build integration`) | `postgres_integration_test.go` contra contenedor PostGIS real | No ejecutada en entorno local | **No ejecutada** (Docker Desktop Linux Engine detenido en el entorno) |
| Frontend Tipado (`npm run typecheck`) | `apps/web` (`tsc --noEmit`) | Tras última edición de código frontend | **Aprobado** (`0` errores) |
| Frontend Pruebas Unitarias y de Componentes (`npm run test:unit`) | Vitest + React Testing Library en `apps/web` | Tras última edición de código frontend | **Aprobado** (`6` archivos, `12` pruebas en `14.80s`) |
| Frontend Build Producción + PWA (`npm run build`) | Vite + `vite-plugin-pwa` + Workbox (`VITE_DEMO_MODE=false`) | Tras última edición de código frontend | **Aprobado** (`11.82s`; precache `44` entradas, `1209.24 KiB`) |
| E2E Full-Stack (`e2e/full-stack-e2e.spec.ts`) | Playwright (`chromium-1243`) vs `go run ./cmd/e2e-server` (repos. en memoria) + `vite preview` | Tras última edición de código frontend | **Aprobado** (`1 passed` en `17.1s`; duración del caso `14.0s`) |
| Auditoría Visual Cartográfica F2 (`e2e/f2-visual-audit.spec.ts`) | Playwright (`390×844`, `768×1024`, `1440×900`, `1920×1080`) con `VITE_DEMO_MODE=true` | Ejecutada sobre el commit `250e3e2` (previa a F3–F8) | **Aprobado** (`4 passed` en `28.5s`; puntaje `24/24` en `F2-UI-REVIEW.md`) |

---

## 2. Backend Go (`apps/api`)

### 2.1 Pruebas unitarias y de transporte HTTP

- **Comando ejecutado (Windows PowerShell 5.1, con `;` y validación de `$LASTEXITCODE`):**
  ```powershell
  go test -count=1 -v ./...
  go vet ./...
  go build ./...
  ```
- **Resultado general:** Código de salida `0` (~13s en ejecución conjunta).
- **Desglose por paquete observado:**
  - `internal/domain`: **PASS** (`2.331s`)
    - `TestValidateCoordinates` (5 subcasos)
    - `TestValidateFormCode`
    - `TestOfficialCatalogAndSantaElenaRule`
  - `internal/infrastructure/arcgis`: **PASS** (`3.774s`)
    - `TestExportGeoJSONAndEsriJSON`
    - `TestRESTClientSimulatedFeatureService`
    - `TestCodedDomainsAndIdempotentReconcileMigration`
  - `internal/infrastructure/storage`: **PASS** (`3.515s`)
    - `TestValidateAndHashImage`
    - `TestLocalStorageTraversalAndRoundTrip`
    - `TestS3CompatibleStoragePutSigned`
  - `internal/transport/http`: **PASS** (`3.032s`)
    - `TestEndToEndIdempotencyPrivacyRBACAndExports`
    - `TestConcurrentCodeAssignmentAndExhaustion`
  - Paquetes sin archivos `*_test.go` bajo etiquetas por defecto (`[no test files]`):
    - `cmd/e2e-server`, `cmd/server`, `internal/application`, `internal/config`, `internal/infrastructure/memory`, `internal/infrastructure/postgres`.
    - Los flujos de `application`, `config` y `memory` se ejercitan de forma integrada a través de `internal/transport/http` y `cmd/e2e-server`.

### 2.2 Notas de plataforma y pruebas de integración PostgreSQL/PostGIS

- **Detector de condiciones de carrera (`-race`):** En este host Windows `go test -race ./...` falla porque `-race requires cgo` y `gcc`/CGO no está instalado. El flujo de CI Linux (`.github/workflows/ci.yml` en `ubuntu-latest`) mantiene `-race` habilitado.
- **Pruebas reales de PostGIS (`apps/api/internal/infrastructure/postgres/postgres_integration_test.go`, etiqueta `//go:build integration`):**
  - **Estado:** **No ejecutadas** en esta sesión.
  - **Causa comprobada:** `wsl -l -v` reporta `docker-desktop Stopped` y la canalización `//./pipe/dockerDesktopLinuxEngine` no está disponible en este entorno headless, ni existe `psql` instalado nativamente.
  - **Impacto en cobertura:** La serialización y lógica de aplicación/RBAC/concurrencia/exportación se verificó en memoria ACID (`internal/infrastructure/memory` y `cmd/e2e-server`); la ejecución real del DDL PostGIS (`000001_init_schema.up.sql`, índices `GIST` y `secuencia_codigos`) contra un servidor PostgreSQL/PostGIS real queda pendiente de ejecución cuando Docker Desktop o PostgreSQL esté iniciado.

---

## 3. Frontend (`apps/web`)

### 3.1 Verificación de tipos, pruebas unitarias y build de producción

- **Comandos ejecutados tras la última edición:**
  ```powershell
  npm run typecheck
  npm run test:unit
  $env:VITE_DEMO_MODE="false"
  $env:VITE_API_BASE_URL="http://127.0.0.1:8080/api/v1"
  npm run build
  ```
- **Resultados observados:**
  - `tsc --noEmit`: **0 errores**.
  - `vitest run`: **Test Files 6 passed (6)**, **Tests 12 passed (12)** (`14.80s`):
    - `medellinTerritories.test.ts` (`2` pruebas)
    - `markerCollision.test.ts` (`2` pruebas)
    - `syncEngine.test.ts` (`2` pruebas)
    - `Explorer.test.tsx` (`1` prueba)
    - `AdminDashboard.test.tsx` (`2` pruebas)
    - `CharacterizationFormDialog.test.tsx` (`3` pruebas)
  - `vite build`: completado en `11.82s`. Generó `dist/sw.js`, `dist/workbox-d8d3a357.js`, `dist/manifest.webmanifest`, chunk diferido `dist/assets/AdminDashboard-N0P70eDd.js` (`33.69 kB`) y precache `PWA v0.21.2` de `44 entries` (`1209.24 KiB`).

---

## 4. Pruebas End-to-End (Playwright) y Auditoría Visual

### 4.1 Flujo completo Full-Stack (`apps/web/e2e/full-stack-e2e.spec.ts`)

- **Entorno de ejecución:**
  - API: `go run ./cmd/e2e-server` (almacén ACID en memoria + almacenamiento local temporal; sin PostgreSQL/PostGIS externo).
  - Web: `vite preview` sirviendo el build de producción (`VITE_DEMO_MODE=false`).
  - Navegador: Playwright `chromium-1243`.
- **Comando:**
  ```powershell
  npx playwright test e2e/full-stack-e2e.spec.ts --reporter=list
  ```
- **Resultado observado:** `1 passed (17.1s)` (duración de ejecución del test: `14.0s`).
- **Escenarios verificados en navegador real:**
  1. Manifiesto PWA (`/manifest.webmanifest`) con estado HTTP `200` y Service Worker listo.
  2. Autenticación de rol recolector y persistencia de sesión entre recargas y cierre/reapertura de pestaña (`localStorage`).
  3. Registro en línea válido con código consecutivo asignado (`1001`) y recarga posterior.
  4. Registro sin conexión en Corregimiento de Santa Elena (`comuna_codigo: "90"`, `barrio_codigo: null`), recarga sin conexión, cierre y reapertura de pestaña (conservación en `IndexedDB`) y sincronización automática al restaurar conexión (`1002`), comprobando `total === 2` sin duplicados.
  5. Verificación de privacidad en `/api/v1/establishments` y vista anónima sin exposición de `responsable`, `consentimiento` ni `firma`.
  6. Módulo administrativo (`administrador`): indicadores KPI, tabla de registros, carga de firma con URL firmada HMAC (`<img>` con `naturalWidth > 0`), trazabilidad de auditoría (`CREACION_SINCRONIZACION` y `DESACTIVACION_ADMIN`), descarga de `Exportar GeoJSON` (`establecimientos-medellin.geojson`) y `Exportar Esri JSON` (`establecimientos-medellin.esri.json`), desactivación lógica y exclusión en consulta pública (`total === 1`).

### 4.2 Auditoría Visual F8 (capturas reales inspeccionadas)

Capturas generadas durante la ejecución y revisadas visualmente en el directorio de artefactos temporales del workspace (`scratch/ui-reviews/f8/`):
- `form-desktop-1440x900.png`: formulario de caracterización en escritorio (`1440×900`).
- `sync-queue-drawer.png`: panel/drawer de cola de sincronización local.
- `form-mobile-390x844.png`: formulario adaptado a móvil (`390×844`).
- `admin-desktop-1440x900.png`: panel administrativo en escritorio estándar (`1440×900`).
- `admin-desktop-1920x1080.png`: panel administrativo en escritorio amplio (`1920×1080`).
- `admin-tablet-768x1024.png`: panel administrativo en tablet (`768×1024`) con las 6 columnas visibles y sin recortes.
- `admin-mobile-390x844.png`: vista móvil administrativa con tarjetas dedicadas (`useIsMobile()`).

### 4.3 Auditoría Visual F2 (`apps/web/e2e/f2-visual-audit.spec.ts`)

- **Alcance y momento:** Ejecutada previamente sobre el commit `250e3e2` en modo demostración (`VITE_DEMO_MODE=true`) antes de los cambios de F3–F8.
- **Resultado observado:** `4 passed (28.5s)` cubriendo `390×844`, `768×1024`, `1440×900` y `1920×1080`.
- **Evaluación documentada:** `docs/design/F2-UI-REVIEW.md` (`24/24`) con capturas en `scratch/ui-reviews/f2/`.

---

## 5. Matriz de Pruebas Obligatorias vs. Evidencia

| Requisito de prueba | Mecanismo que lo verifica | Estado observado |
| :--- | :--- | :--- |
| Registro válido con conexión | `full-stack-e2e.spec.ts` (`1001`) + `router_test.go` | **Aprobado** |
| Registro válido sin conexión | `full-stack-e2e.spec.ts` (Santa Elena `90`) + `syncEngine.test.ts` | **Aprobado** |
| Recuperación tras recargar | `full-stack-e2e.spec.ts` | **Aprobado** |
| Recuperación tras cerrar y abrir | `full-stack-e2e.spec.ts` (cierre/reapertura de pestaña) | **Aprobado** |
| Sincronización al recuperar Internet | `full-stack-e2e.spec.ts` (`window.online` -> `1002`) | **Aprobado** |
| Prevención de duplicados | `router_test.go` (`TestEndToEndIdempotencyPrivacyRBACAndExports`) + E2E (`total === 2`) | **Aprobado** |
| Asignación concurrente de códigos | `router_test.go` (`TestConcurrentCodeAssignmentAndExhaustion`) | **Aprobado** (lógica en memoria; pendiente prueba real en PostgreSQL) |
| Agotamiento del rango de códigos (`9999`) | `router_test.go` (`TestConcurrentCodeAssignmentAndExhaustion`) | **Aprobado** |
| Reintentos ante errores de servidor | `syncEngine.test.ts` (backoff + estado `failed`) | **Aprobado** |
| Recuperación ante subida parcial de archivos | `router_test.go` (staging por checksum + reintento idempotente) | **Aprobado** |
| Rechazo sin consentimiento / sin firma / GPS inválido | `CharacterizationFormDialog.test.tsx` + `domain` + `router_test.go` | **Aprobado** |
| Permisos GPS denegados | `CharacterizationFormDialog.test.tsx` | **Aprobado** |
| Filtrado territorial dependiente | `medellinTerritories.test.ts` + `Explorer.test.tsx` | **Aprobado** |
| Marcadores, clustering y asociación fotografía-punto | `markerCollision.test.ts` + `f2-visual-audit.spec.ts` (en F2 `250e3e2`) | **Aprobado** |
| Restricciones de acceso a firmas | `router_test.go` + `full-stack-e2e.spec.ts` | **Aprobado** |
| Exportación GeoJSON y Esri JSON válidas | `arcgis/exporter.go` tests + descarga real en `full-stack-e2e.spec.ts` | **Aprobado** |
| Contratos de migración y attachments ArcGIS | `TestRESTClientSimulatedFeatureService` + `TestCodedDomainsAndIdempotentReconcileMigration` | **Aprobado (simulado)**; integración real bloqueada por ausencia de credenciales |
| Diseño responsive (escritorio, tablet, móvil) | Capturas F2 (`390`, `768`, `1440`, `1920`) y F8 (`390`, `768`, `1440`, `1920`) | **Aprobado** |
