# Documentación de Persistencia Local y Sincronización

## 1. Almacenamiento Local (Dexie.js / IndexedDB)

Definido en `apps/web/src/db/localDb.ts` (`GeoLocalDatabase`):
- `establishments`: registros caracterizados localmente con UUID v4 generado en el dispositivo, código provisional (`"PEND"` o `"BORR"`), estado de sincronización (`draft`, `pending`, `syncing`, `synced`, `failed`), error visible, contador de reintentos y `next_retry_at`.
- `fileBlobs`: binarios `Blob` separados (`fotografia`, `miniatura`, `firma`) con su resumen SHA-256 calculado con Web Crypto API.
- `syncQueue`: cola operativa vinculada al ciclo de vida del envío.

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
