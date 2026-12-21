# Revisión de Seguridad y Calidad de Código (`gsd-secure-phase` & `gsd-code-review`)

## 1. Modelo de Amenazas y Mitigaciones Verificadas (`gsd-secure-phase`)

| Amenaza | Vector | Mitigación implementada y verificada |
|---|---|---|
| Exposición pública de PII y firmas | Consultas públicas `/api/v1/establishments`, `/files/public/{id}` o exportaciones | `ListPublic`, `GetPublicByID` y `ExportGeoJSON`/`ExportEsriJSON` excluyen `responsable`, `consentimientos` y `firma`; `/files/public/{id}` retorna `403` si `es_privado = TRUE`. La portada de una ficha de inventario (foto activa de orden 1) es pública por decisión del proyecto y se sirve en `/establishments/{id}/cover/{photoId}` solo si la ficha está activa; un disparador de base de datos (`marcar_portada_publica`) deja privadas las demás fotos y las eliminadas. |
| Acceso no autorizado a panel o evidencias | Recolector o anónimo llamando rutas `/admin/*` o `/files/private/*` | `RequireAuth` + `RequireRole("administrador")` retornan `401`/`403`; firmas privadas requieren rol administrador o firma HMAC-SHA256 temporal (`exp` + `sig`). |
| XSS en marcadores cartográficos | Inyección HTML en `nombre` dentro de `DivIcon` de Leaflet | `createEstablishmentMarkerNode` construye nodos DOM con `.textContent` y valida esquemas seguros de URL en `isSafeImageUrl` (cero interpolación HTML). |
| SQL Injection | Filtros `q`, `comuna`, `barrio`, `bbox` | Todas las consultas en `postgres/repo.go` usan marcadores posicionales `$1..$N` de `pgx` y parseo estricto numérico de `bbox`. |
| Carga de archivos maliciosos / Path Traversal | Subida de scripts renombrados o `../` en `storage_key` | `ValidateAndHashImage` inspecciona *magic bytes* reales (JPEG/PNG/WebP), verifica límite `MAX_UPLOAD_BYTES` y `X-File-SHA256`; `LocalStorage.safePath` bloquea traversal. |
| Secretos inseguros en producción | Despliegue con secretos de ejemplo | `config.Load()` falla al arrancar en cualquier entorno de Railway (o con `API_ENV=production`) si `JWT_SECRET`/`FILE_SIGNING_SECRET` son de desarrollo, cortos o iguales entre sí, y en producción si `DATABASE_URL` está vacío. |
| Credenciales en cliente | Almacenamiento local del navegador | IndexedDB almacena únicamente formularios, Blobs locales y cola de sincronización; nunca credenciales ArcGIS. |

## 2. Revisión de Arquitectura y Calidad (`gsd-code-review`)

- **Separación de capas Go:** `domain` no importa frameworks HTTP ni PostgreSQL; `application` orquesta casos de uso vía puertos (`GeospatialRepository`, `FileStorage`, `FeatureExporter`, `ArcGISClient`); `infrastructure` encapsula PostGIS, Storage Local/S3 y ArcGIS REST.
- **Sin duplicación en pruebas Go:** el repositorio en memoria transaccional reside en un único módulo compartido (`internal/infrastructure/memory`) consumido por `router_test.go` y `cmd/e2e-server`.
- **TypeScript estricto:** `"strict": true` y `"noUncheckedIndexedAccess": true` habilitados y verificados en cero errores.
- **División de código PWA:** `AdminDashboard` se carga diferidamente (`React.lazy`), manteniendo el paquete principal de campo liviano.
