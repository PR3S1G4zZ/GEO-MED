# Metodología de Trabajo, Skills Seleccionadas y Plan por Fases (F0–F8)

## 1. Inspección del Entorno y Herramientas Verificadas

Inspección inicial ejecutada sobre `D:\Alcaldia Medellín`:

- **Estado inicial del repositorio:** directorio vacío, sin archivos ni historial Git previo.
- **Node.js / npm:** `v24.19.0` / `npm 11.13.0`.
- **Go:** `go1.26.5 windows/amd64`.
- **Git:** `2.51.0.windows.1`.
- **Docker CLI:** `28.5.2` (Docker Desktop instalado; demonio Linux Engine inactivo al momento de la inspección).
- **PostgreSQL cliente (`psql`):** no instalado en `PATH` nativo (se desplegará vía `docker-compose.yml` con imagen oficial PostGIS).
- **Playwright:** caché local de navegadores `chromium` / `chromium_headless_shell` detectada en `%LOCALAPPDATA%\ms-playwright`.

## 2. Selección y Registro de Skills

En cumplimiento estricto de la regla de veracidad (*no inventar skills ni afirmar haber usado herramientas no instaladas*):

- Las skills denominadas literalmente `Frontend Design`, `UI/UX Pro Max`, `Web Design Guidelines` y `Design Systems` **no están instaladas** en el entorno actual.
- Se verificaron las skills realmente instaladas en `~/.agents/skills` y `~/.gemini/skills`, seleccionando las equivalentes especializadas:

| Dominio | Skill instalada seleccionada | Propósito en el proyecto |
|---|---|---|
| Diseño UI/UX y Design System | `gsd-ui-phase` | Equivalente a *Design Systems / UI Contract*: fija paleta 60/30/10, tipografía, escala de espaciado, copywriting y cobertura de estados UI antes de codificar vistas. |
| Auditoría visual y guías web | `gsd-ui-review` | Equivalente a *Web Design Guidelines*: auditoría visual de 6 pilares respaldada por capturas reales en `390×844`, `768×1024`, `1440×900` y `1920×1080`. |
| Especificación y planificación | `gsd-spec-phase`, `gsd-plan-phase` | Desambiguación de requisitos, criterios de aceptación verificables y secuenciación de fases. |
| Calidad y arquitectura | `gsd-code-review` | Revisión multi-ángulo de código Go y TypeScript (separación dominio/aplicación/infraestructura/transporte, bugs y mantenibilidad). |
| Seguridad y privacidad | `gsd-secure-phase` | Modelado de amenazas STRIDE, validación de mitigaciones (SQLi, XSS, RBAC, archivos privados, firmas restringidas). |
| Pruebas automatizadas | `gsd-add-tests`, `gsd-validate-phase` | Diseño RED-GREEN y auditoría de cobertura (Vitest, React Testing Library, Playwright E2E, `go test`). |
| Documentación | `gsd-docs-update` | Verificación cruzada de que README, OpenAPI, ER y guías coincidan con rutas, símbolos y esquemas reales del código. |

> Nota sobre `adversary`: la skill `adversary` está instalada pero depende del binario/entorno Lixbon (`lxo`), por lo que no se simula su uso; cuando se requiera revisión independiente adicional, se emplearán subagentes nativos de solo lectura o revisión directa de artefactos.

## 3. Plan de Implementación por Fases y Criterios de Aceptación

### F0 — Arquitectura y diseño
- **Alcance:** inspección de entorno, selección de skills, consulta de catálogo territorial oficial de Medellín (`COMUNAS_CORREGIMIENTOS` y `Planeac_Barrio_Vereda_DM`), PRD, arquitectura de monolito modular, modelo ER, OpenAPI 3.1, sistema de diseño y contrato UI, plan ArcGIS y ADR inicial.
- **Criterios de aceptación:** todos los documentos base creados sin datos territoriales inventados; caso rural de Santa Elena documentado explícitamente; sistema de diseño aprobado antes de construir pantallas.

### F1 — Fundamentos técnicos
- **Alcance:** estructura monorepo (`apps/web`, `apps/api`, `database`, `infrastructure`, `docs`, `tests`, `.github/workflows`), frontend Vite + React + TS estricto + Tailwind + Radix + Lucide, backend Go + Chi + pgx, migraciones SQL versionadas + semillas oficiales, `docker-compose.yml`, `.env.example`, CI en GitHub Actions.
- **Criterios de aceptación:** `npm run build` y `npm run typecheck` pasan en `apps/web`; `go test ./...` y `go build ./...` pasan en `apps/api`; migraciones SQL válidas y listas para PostgreSQL + PostGIS.

### F2 — Experiencia cartográfica
- **Alcance:** mapa Leaflet + OpenStreetMap a pantalla completa (escritorio y móvil), marcadores geográficos personalizados con miniatura, nombre y fallback, clustering por zoom, evasión de superposición de etiquetas, buscador, filtros por comuna/corregimiento y barrio, listado sincronizado, panel contextual de detalle (y bottom sheet táctil con áreas seguras iOS en móvil).
- **Criterios de aceptación:** auditoría visual (`gsd-ui-review`) sobre servidor real en `390×844`, `768×1024`, `1440×900` y `1920×1080` sin solapamientos críticos, contraste legible y flujo mapa-listado-detalle bidireccional funcional.

### F3 — Formulario de caracterización
- **Alcance:** formulario con los 8 campos obligatorios (código automático/pendiente `1001..9999`, nombre, responsable, fotografía con compresión y miniatura, comuna/corregimiento, barrio dependiente, aceptación de derechos versionada, firma manuscrita canvas), más captura automática GPS (`EPSG:4326`, precisión estimada, manejo de permisos denegados y reintento).
- **Criterios de aceptación:** validaciones Zod bloquean envío sin consentimiento, firma o coordenadas válidas; Santa Elena (`90`) no inventa barrios falsos; pruebas unitarias/componentes pasan.

### F4 — PWA y sincronización
- **Alcance:** `manifest`, Service Worker Workbox (`vite-plugin-pwa`), prompt/soporte de instalación, Dexie.js + IndexedDB (`establecimientos`, `archivos_blob`, `sync_queue`), estados `draft | pending | syncing | synced | failed`, backoff exponencial, disparadores `online`, `visibilitychange` e inicio de app, solicitud `navigator.storage.persist()`, idempotencia y recuperación de subidas parciales.
- **Criterios de aceptación:** registros offline sobreviven a recarga y cierre/reapertura; sincronización automática al recuperar red; cero duplicados por UUID; tests en Playwright/Vitest verificados.

### F5 — Backend y persistencia definitiva inicial
- **Alcance:** API REST en Go/Chi/pgx contra PostgreSQL+PostGIS, asignación transaccional de consecutivos `1001..9999` (con manejo de agotamiento), subida por etapas + commit atómico, almacenamiento abstraído (local + S3-compatible), consultas espaciales por bbox/radio, autenticación JWT, RBAC (`recolector` / `administrador`), auditoría, rate limiting, validación de magic bytes y privacidad estricta de `responsable`, `consentimiento` y `firma`.
- **Criterios de aceptación:** pruebas de concurrencia de códigos, agotamiento `9999`, idempotencia, recuperación parcial y denegación pública (`401`/`403`) a firmas.

### F6 — Administración
- **Alcance:** módulo administrativo separado (`/admin`), inicio de sesión, KPIs operativos (total, por territorio, recientes, pendientes ArcGIS, errores), vista sincronizada tabla + mapa, filtros por código/nombre/territorio/estado, visor de evidencias/firmas/consentimientos según rol, edición con historial `auditoria`, desactivación lógica con confirmación, exportación GeoJSON y Esri JSON, y reintento de cola ArcGIS.
- **Criterios de aceptación:** un usuario `recolector` o anónimo no accede a endpoints administrativos ni firmas; todas las mutaciones registran auditoría.

### F7 — Preparación ArcGIS Online
- **Alcance:** adaptador independiente `ArcGISAdapter`, serialización Esri JSON (`esriGeometryPoint`, `spatialReference: {wkid: 4326}`, `GlobalID`, `ObjectID`), mapeo de dominios codificados, exportación GeoJSON, contratos `addFeatures`/`applyEdits`/`addAttachment`, suite de pruebas contra servidor HTTP simulado (`httptest`), y guía paso a paso de migración Etapa 2.
- **Criterios de aceptación:** contratos Esri JSON y GeoJSON validados por pruebas automatizadas; ninguna credencial ni publicación real ejecutada.

### F8 — QA, optimización y entrega
- **Alcance:** ejecución completa de pruebas unitarias, integración, concurrencia, E2E Playwright (online/offline/recarga/sincronización/admin/responsive), auditoría visual final en los 4 viewports, revisión de seguridad (`gsd-secure-phase`), accesibilidad, rendimiento de marcadores y actualización final de documentación (`gsd-docs-update`).
- **Criterios de aceptación:** todos los criterios de la sección 18 y 22 verificados con evidencia real en terminal y capturas inspeccionadas.
