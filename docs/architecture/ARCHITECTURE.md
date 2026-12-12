# Arquitectura Técnica — Monolito Modular y Adaptadores Geoespaciales

## 1. Visión General del Sistema

La plataforma adopta un **monolito modular** en backend (Go + Chi + pgx + PostgreSQL/PostGIS) acoplado vía API REST versionada (`/api/v1`) a una **PWA React + TypeScript estricto** con almacenamiento local **IndexedDB (Dexie.js)**.

```mermaid
flowchart LR
  subgraph Client["PWA Web / Móvil (React + TS + Vite)"]
    UI["Mapa Leaflet + Formulario + Admin"]
    IDB["IndexedDB (Dexie.js): Registros + Blobs + SyncQueue"]
    SW["Service Worker (Workbox App Shell)"]
    UI <--> IDB
    UI --> SW
  end

  subgraph API["Backend Monolito Modular (Go + Chi)"]
    HTTP["Transport HTTP + JWT/RBAC + RateLimit"]
    APP["Application Services (Sync, Establishments, Admin, Auth)"]
    DOM["Domain Models & Ports"]
    INF_PG["Infra Postgres/PostGIS (pgx)"]
    INF_ST["Infra FileStorage (Local / S3-Compatible)"]
    INF_AG["Infra ArcGIS Adapter (EsriJSON / GeoJSON / REST)"]
    HTTP --> APP --> DOM
    APP --> INF_PG
    APP --> INF_ST
    APP --> INF_AG
  end

  subgraph Data["Persistencia Etapa 1"]
    PG[("PostgreSQL + PostGIS (EPSG:4326)")]
    FS[("Storage Privado (Local / S3)")]
  end

  subgraph Stage2["Integración Etapa 2 (Bajo demanda)"]
    AGO["ArcGIS Online Hosted Feature Layer + Attachments"]
  end

  UI -- "REST / Multipart / JSON" --> HTTP
  INF_PG --> PG
  INF_ST --> FS
  INF_AG -. "addFeatures / applyEdits / addAttachment" .-> AGO
```

## 2. Capas del Backend (`apps/api`)

1. **`internal/domain`**: entidades puras (`Establecimiento`, `Archivo`, `Consentimiento`, `Territorio`, `Usuario`, `AuditEntry`, `SyncJob`), reglas de validación de dominio (rango `1001..9999`, coordenadas `EPSG:4326`, consentimiento obligatorio) e interfaces (*ports*): `EstablishmentRepository`, `FileStorage`, `ArcGISClient`, `AuditRepository`.
2. **`internal/application`**: casos de uso transaccionales:
   - `SyncService`: recibe staging de metadatos + carga idempotente de archivos (`fotografia`, `miniatura`, `firma`) + commit atómico que asigna el código consecutivo único.
   - `EstablishmentService`: consultas espaciales públicas (sin PII/firmas), detalle autorizado, edición auditada y desactivación lógica.
   - `AdminService`: KPIs operativos, historial de auditoría, exportación GeoJSON / Esri JSON y disparo de trabajos ArcGIS.
   - `AuthService`: emisión/verificación JWT y control de acceso por rol (`recolector`, `administrador`).
3. **`internal/infrastructure`**:
   - `postgres`: implementación `pgx/v5` con consultas PostGIS (`ST_MakePoint`, `ST_MakeEnvelope`, índice `GiST`), bloqueo transaccional de consecutivo y migraciones SQL versionadas.
   - `storage`: implementación `LocalStorage` (sistema de archivos privado servido exclusivamente por endpoints autorizados/firmados) y `S3Storage` (compatible con Supabase Storage / MinIO / S3).
   - `arcgis`: serializador Esri JSON (`esriGeometryPoint`, `spatialReference: {wkid: 4326}`), exportador GeoJSON (`[lng, lat]`), mapeo de dominios codificados y cliente HTTP REST para `addFeatures`, `applyEdits` y `addAttachment` (con `MockServer` en pruebas mientras no existan credenciales).
4. **`internal/transport/http`**: router `chi/v5`, middlewares de seguridad, rate limit, CORS, manejo uniforme de errores JSON y deserialización estricta.

## 3. Protocolo de Sincronización Resiliente e Idempotente

Para garantizar **cero duplicados**, **recuperación ante subidas parciales** y **no desperdicio de consecutivos `1001..9999`**, la sincronización usa un flujo por etapas con commit atómico:

1. **Verificación / Staging (`PUT /api/v1/sync/establishments/{id}/staging`):**
   - El cliente envía metadatos del establecimiento, coordenadas, datos de consentimiento y el inventario esperado de hashes SHA-256 (`fotografia_sha256`, `miniatura_sha256`, `firma_sha256`).
   - Si el UUID `id` ya fue confirmado (`establecimientos`), el servidor responde `200 OK` con `already_synced: true` y el `codigo` asignado (idempotencia total tras cortes de red después de confirmar).
   - Si está en curso o parcial, el servidor responde la lista de archivos faltantes (`missing_files: ["fotografia", "firma", ...]`).
2. **Subida de Blobs faltantes (`PUT /api/v1/sync/establishments/{id}/files/{tipo}`):**
   - El servidor valida tamaño, MIME y **magic bytes** reales de la imagen (`JPEG/PNG/WEBP`), calcula el SHA-256, compara contra el hash declarado y guarda el binario en el almacenamiento temporal/definitivo asociándolo al staging `(id, tipo)`.
   - Si la conexión se corta entre la fotografía y la firma, el siguiente reintento solo sube el archivo faltante.
3. **Commit Atómico (`POST /api/v1/sync/establishments/{id}/commit`):**
   - Dentro de una única transacción PostgreSQL (`BEGIN`):
     - Adquiere `pg_advisory_xact_lock(hashtext(id))` para serializar reintentos simultáneos del mismo UUID.
     - Re-verifica si `id` ya existe en `establecimientos`; si existe, devuelve `200 OK` idempotente sin consumir nuevo código.
     - Verifica existencia de `fotografia`, `miniatura` y `firma`, consentimiento `aceptado = true`, coordenadas válidas (`EPSG:4326`) y regla territorial (`comuna_codigo` válido y `barrio_codigo` acorde al catálogo).
     - Ejecuta `UPDATE secuencia_codigos SET ultimo_valor = ultimo_valor + 1 WHERE nombre = 'establecimiento_codigo' AND ultimo_valor < 9999 RETURNING ultimo_valor`. Si no retorna fila, aborta con `409 CODE_RANGE_EXHAUSTED`.
     - Inserta en `establecimientos`, `archivos`, `consentimientos`, `auditoria` y `trabajos_sincronizacion`.
     - `COMMIT`. Si cualquier paso falla, la transacción revierte también el incremento del consecutivo, evitando huecos por errores.

## 4. Separación de Datos Públicos vs. Privados

- **Endpoints públicos (`GET /api/v1/establishments`, `GET /api/v1/establishments/{id}/public`, `GET /api/v1/files/public/{archivoId}`):**
  - Exponen únicamente código, nombre, comuna/corregimiento, barrio, coordenadas, fecha de captura, estado, miniatura y fotografía del establecimiento.
  - **Nunca** exponen `responsable`, datos de `consentimientos` ni el archivo de `firma`.
- **Endpoints privados (`GET /api/v1/admin/...`, `GET /api/v1/files/private/{archivoId}`):**
  - Exigen JWT válido + rol `administrador` (o URL firmada HMAC temporal emitida solo tras validar rol autorizado).
