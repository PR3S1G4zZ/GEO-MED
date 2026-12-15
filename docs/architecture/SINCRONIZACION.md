# Documentación de Persistencia Local y Sincronización

## 1. Almacenamiento Local (Dexie.js / IndexedDB)

Definido en `apps/web/src/db/localDb.ts` (`GeoLocalDatabase`):
- `establishments`: registros caracterizados localmente con UUID v4 generado en el dispositivo, código provisional (`"PEND"` o `"BORR"`), estado de sincronización (`draft`, `pending`, `syncing`, `synced`, `failed`), error visible, contador de reintentos y `next_retry_at`.
- `fileBlobs`: binarios `Blob` separados (`fotografia`, `miniatura`, `firma`) con su resumen SHA-256 calculado con Web Crypto API.
- `syncQueue`: cola operativa vinculada al ciclo de vida del envío.
- La versión 2 de Dexie agrega índices para sector y galería; no borra ni reescribe filas de la versión 1. Autoría de capturas (`capturado_por_id/nombre`) y último editor (`ultimo_editor_por_*`) se guardan sólo localmente para asociar los reintentos con la sesión correcta; el servidor deriva el usuario efectivo del JWT.
- Las fichas de inventario almacenan `gps`, sector, siete criterios, resultado local v1 y de una a cinco fotos. Cada foto tiene UUID estable, orden, Blob y SHA-256. Un borrador parcial permanece local; al completar la captura pasa a pendiente de sincronización. GPS ausente o inválido se guarda como `null` y no se añade al mapa.

> **Regla de seguridad:** Nunca se almacenan credenciales institucionales de ArcGIS Online en IndexedDB.

## 2. Flujo de Sincronización Resiliente (`apps/web/src/services/syncEngine.ts`)

1. Validación estricta Zod en cliente (`characterizationSchema`): exige los 8 campos, coordenadas WGS84 válidas (`EPSG:4326`), aceptación de derechos y firma no vacía.
2. Persistencia transaccional en IndexedDB (`saveLocalCharacterization`) antes de intentar cualquier petición de red.
3. **Disparadores compatibles con Safari/iOS y escritorio** (sin depender exclusivamente de Background Sync API):
   - Arranque de la aplicación.
   - Evento `window.online`.
   - Evento `document.visibilitychange` (`visible`).
   - Temporizador periódico cada 25 segundos evaluando backoff exponencial (`min(300s, 3s * 2^intentos)`).
   - Disparo manual (`Sincronizar ahora` y `Reintentar`).
4. **Protocolo por etapas e idempotencia (`PUT /staging` → `PUT /files/{tipo}` → `POST /commit`):**
   - Si el UUID ya fue sincronizado anteriormente, `/staging` responde `already_synced: true` con el código definitivo (`1001..9999`) sin duplicar el registro.
   - Si una carga previa falló a mitad (p. ej. subió fotografía pero cayó antes de subir la firma), el servidor devuelve `missing_files` y el cliente sube **únicamente** los archivos faltantes verificados por `X-File-SHA256`.
   - `/commit` ejecuta una transacción PostgreSQL con `pg_advisory_xact_lock`, asigna el código consecutivo único desde `secuencia_codigos` y persiste metadatos, archivos, consentimiento y auditoría atómicamente.
5. Los datos y Blobs locales **no se eliminan ni marcan como `synced`** hasta recibir confirmación HTTP `200`/`201` del servidor.

### Fichas de inventario y reintentos

- El alta usa el UUID de la ficha y UUIDs estables de fotos en `PUT /sync/establishments/{id}/staging`, uploads por UUID/checksum y `POST /commit`. Los reintentos repiten el manifiesto original y sólo suben las fotos que el servidor reporta faltantes.
- La edición de una ficha numerada usa `PATCH /inventory/{id}` y operaciones idempotentes de fotos (`PUT` por UUID/checksum, `DELETE` y `PUT /photos/order`). No cambia el código, sector ni autor de captura. Las ediciones offline conservan los UUID de foto, reemplazos y borrados en IndexedDB para reanudar la misma operación.
- El motor reanuda filas que quedaron en `syncing` al cerrar la PWA. Una captura sólo se sube con la misma identidad local de autor; una edición sólo se sube con la identidad local de quien la editó. Las personas administradoras pueden editar fichas de otros recolectores y el backend registra el editor autenticado.
