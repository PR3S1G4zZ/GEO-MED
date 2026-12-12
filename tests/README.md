# Suite de Pruebas — GeoEstablecimientos Medellín

- **Unitarias Frontend (`apps/web`):** `npm run test:unit` (Vitest + React Testing Library + fake-indexeddb)
- **E2E y Auditoría Visual (`apps/web/e2e`):** `npm run test:e2e` (Playwright Chromium en viewports `390×844`, `768×1024`, `1440×900`, `1920×1080`)
- **Backend Go (`apps/api`):** `go test -race ./...` (unidad, concurrencia, contratos ArcGIS y pruebas de integración PostgreSQL/PostGIS cuando la base está disponible)
