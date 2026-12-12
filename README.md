# GeoEstablecimientos Medellín — Plataforma PWA de Caracterización Georreferenciada

Plataforma web progresiva (**PWA**) *local-first* centrada en mapa para la caracterización georreferenciada de establecimientos comerciales en **Medellín y el corregimiento de Santa Elena**, diseñada para proyecto piloto institucional con arquitectura desacoplada preparada para migración a **ArcGIS Online**.

> **Aviso institucional:** Proyecto piloto técnico sin logotipos oficiales ni publicación institucional autorizada. Los datos personales, firmas manuscritas y textos de derechos de autor en desarrollo emplean controles de acceso estrictos y términos provisionales configurables.

---

## Arquitectura y Stack Tecnológico

- **Frontend PWA (`apps/web`):** React 18 + TypeScript estricto + Vite + Tailwind CSS + Radix UI + Lucide Icons + Zustand + TanStack Query + React Hook Form + Zod.
- **Cartografía y Georreferenciación:** Leaflet + OpenStreetMap (con atribución oficial), Supercluster con supresión de colisiones en pantalla, Web Geolocation API (`EPSG:4326`), GeoJSON y Esri JSON.
- **Capacidades Offline (`PWA`):** `vite-plugin-pwa` + Workbox (`StaleWhileRevalidate` para mosaicos OSM y App Shell precacheado) + Dexie.js / IndexedDB (`draft`, `pending`, `syncing`, `synced`, `failed`) + sincronización resiliente por etapas con SHA-256 sin depender de Background Sync (compatible con iOS/Safari).
- **Límites territoriales:** la PWA incluye los polígonos de las 16 comunas y los 5 corregimientos, más 249 barrios, 51 veredas y 2 cabeceras rurales. El mapa muestra el detalle desde el zoom 15 o al seleccionar un barrio.
- **Backend (`apps/api`):** Monolito modular en Go 1.26 (`domain`, `application`, `infrastructure`, `transport/http`) + Chi Router v5 + `pgx/v5` + JWT/bcrypt + URLs firmadas HMAC-SHA256 + Rate Limiting.
- **Persistencia Etapa 1 (`database`):** PostgreSQL 16 + PostGIS (`geometry(Point, 4326)`, índice espacial `GIST`, asignación transaccional de consecutivos `1001..9999`), almacenamiento abstraído (`LocalStorage` y adaptador `S3CompatibleStorage`).
- **Integración Etapa 2 (`ArcGIS`):** Adaptador `RESTClient` + `Exporter` (GeoJSON RFC 7946, Esri JSON `esriGeometryPoint` wkid 4326, dominios codificados, `addFeatures`, `applyEdits`, `addAttachment` y separación de adjuntos privados).

Los archivos en `apps/web/public/territorio` se descargaron el 12 de diciembre de 2026 de las capas distritales [COMUNAS_CORREGIMIENTOS](https://services1.arcgis.com/FZVaYraI7sEGQ6rF/arcgis/rest/services/COMUNAS_CORREGIMIENTOS/FeatureServer/0) y [Planeac_Barrio_Vereda_DM](https://services1.arcgis.com/FZVaYraI7sEGQ6rF/arcgis/rest/services/Planeac_Barrio_Vereda_DM/FeatureServer/0). Se solicitó GeoJSON en EPSG:4326, se conservaron los códigos y nombres territoriales y se simplificaron los contornos para visualización con tolerancias de 8 m y 3 m, respectivamente. La capa de detalle conserva `BARRIO`, `VEREDA` y `VEREDA2`. Estas copias sirven como referencia visual y se precachean al instalar la PWA.

---

## Estructura del Repositorio

```text
/
├── apps/
│   ├── web/                    # PWA React + TypeScript + Leaflet + Dexie + Playwright
│   └── api/                    # Monolito modular Go + Chi + pgx + PostGIS + ArcGIS adapter
├── database/
│   ├── migrations/             # Migraciones SQL versionadas (000001_init_schema)
│   └── seeds/                  # Catálogo oficial Medellín (21 territorios, 249 barrios) y usuarios dev
├── infrastructure/             # Dockerfiles, Nginx PWA y bootstrap PostGIS
├── docs/
│   ├── PRD.md                  # Requisitos funcionales y alcance
│   ├── api/openapi.yaml        # Contrato OpenAPI 3.1
│   ├── architecture/           # Arquitectura, modelo ER, sincronización y metodología/skills
│   ├── arcgis/                 # Plan de integración y migración Etapa 2
│   ├── decisions/              # ADRs (ADR-001)
│   ├── design/                 # Sistema de diseño, UI-SPEC y revisión visual F2
│   ├── guides/                 # Instalación, despliegue, PWA y continuación
│   └── qa/                     # Seguridad, revisión de código, limitaciones y reporte de pruebas
├── tests/                      # Guía general de pruebas
├── .github/workflows/ci.yml    # Pipeline CI (Go vet/test/build + Web typecheck/test/build)
├── docker-compose.yml          # Orquestación PostGIS + API + Web
└── .env.example                # Plantilla de variables de entorno
```

---

## Inicio Rápido

### 1. Con Docker Compose (PostgreSQL + PostGIS + API + Web)

```bash
cp .env.example .env
docker compose up -d --build
```

### 2. Desarrollo local manual

```bash
# Backend Go
cd apps/api
go test ./...
go build ./...

# Frontend PWA
cd apps/web
npm install
npm run typecheck
npm run test:unit
VITE_DEMO_MODE=true npm run dev   # Modo demostración visual sin backend
```

Consulta las guías completas en:
- [Guía de instalación](docs/guides/INSTALACION.md)
- [Guía de despliegue](docs/guides/DESPLIEGUE.md)
- [Configuración PWA](docs/guides/PWA-CONFIGURACION.md)
- [Sincronización offline](docs/architecture/SINCRONIZACION.md)
- [Integración ArcGIS Online](docs/arcgis/ARCGIS-INTEGRATION-PLAN.md)
- [Limitaciones conocidas](docs/qa/LIMITACIONES-CONOCIDAS.md)
- [Reporte de pruebas](docs/qa/REPORTE-PRUEBAS.md)
