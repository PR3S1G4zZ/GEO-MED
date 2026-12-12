-- Migración inicial 000001: Esquema base georreferenciado (PostgreSQL + PostGIS)
-- Referencia espacial: EPSG:4326 (WGS84), X = longitud, Y = latitud

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Roles y usuarios
CREATE TABLE IF NOT EXISTS roles (
    codigo VARCHAR(32) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT NOT NULL DEFAULT ''
);

INSERT INTO roles (codigo, nombre, descripcion) VALUES
    ('recolector', 'Recolector de campo', 'Puede capturar y sincronizar caracterizaciones y consultar sus registros'),
    ('administrador', 'Administrador institucional', 'Acceso completo al módulo administrativo, evidencias privadas, auditoría y exportaciones')
ON CONFLICT (codigo) DO NOTHING;

CREATE TABLE IF NOT EXISTS usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    nombre VARCHAR(255) NOT NULL,
    password_hash TEXT NOT NULL,
    rol_codigo VARCHAR(32) NOT NULL REFERENCES roles(codigo),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usuarios_rol ON usuarios (rol_codigo);

-- 2. Catálogo territorial oficial de Medellín
CREATE TABLE IF NOT EXISTS comunas_corregimientos (
    codigo VARCHAR(16) PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    tipo VARCHAR(32) NOT NULL CHECK (tipo IN ('comuna', 'corregimiento')),
    identifica VARCHAR(80) NOT NULL
);

CREATE TABLE IF NOT EXISTS barrios (
    codigo VARCHAR(16) PRIMARY KEY,
    comuna_codigo VARCHAR(16) NOT NULL REFERENCES comunas_corregimientos(codigo) ON DELETE RESTRICT,
    nombre VARCHAR(150) NOT NULL,
    tipo_oficial VARCHAR(32) NOT NULL DEFAULT 'BARRIO'
);

CREATE INDEX IF NOT EXISTS idx_barrios_comuna ON barrios (comuna_codigo);

-- 3. Control transaccional de consecutivos 1001..9999
CREATE TABLE IF NOT EXISTS secuencia_codigos (
    nombre VARCHAR(64) PRIMARY KEY,
    ultimo_valor INTEGER NOT NULL CHECK (ultimo_valor >= 1000 AND ultimo_valor <= 9999)
);

INSERT INTO secuencia_codigos (nombre, ultimo_valor)
VALUES ('establecimiento_codigo', 1000)
ON CONFLICT (nombre) DO NOTHING;

-- 4. Establecimientos caracterizados
CREATE TABLE IF NOT EXISTS establecimientos (
    id UUID PRIMARY KEY,
    codigo VARCHAR(4) NOT NULL UNIQUE CHECK (codigo ~ '^[1-9][0-9]{3}$' AND codigo::integer BETWEEN 1001 AND 9999),
    nombre VARCHAR(255) NOT NULL CHECK (char_length(trim(nombre)) >= 2),
    responsable VARCHAR(255) NOT NULL CHECK (char_length(trim(responsable)) >= 2),
    comuna_codigo VARCHAR(16) NOT NULL REFERENCES comunas_corregimientos(codigo),
    barrio_codigo VARCHAR(16) NULL REFERENCES barrios(codigo),
    ubicacion GEOMETRY(Point, 4326) NOT NULL CHECK (
        ST_SRID(ubicacion) = 4326
        AND ST_X(ubicacion) BETWEEN -180 AND 180
        AND ST_Y(ubicacion) BETWEEN -90 AND 90
        AND NOT (ST_X(ubicacion) = 0 AND ST_Y(ubicacion) = 0)
    ),
    precision_gps DOUBLE PRECISION NOT NULL CHECK (precision_gps >= 0),
    fecha_captura TIMESTAMPTZ NOT NULL,
    fecha_sincronizacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    creado_por UUID NULL REFERENCES usuarios(id),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    estado VARCHAR(32) NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'inactivo')),
    arcgis_object_id BIGINT NULL,
    arcgis_global_id UUID NULL
);

CREATE INDEX IF NOT EXISTS idx_establecimientos_ubicacion_gist ON establecimientos USING GIST (ubicacion);
CREATE INDEX IF NOT EXISTS idx_establecimientos_comuna ON establecimientos (comuna_codigo);
CREATE INDEX IF NOT EXISTS idx_establecimientos_barrio ON establecimientos (barrio_codigo);
CREATE INDEX IF NOT EXISTS idx_establecimientos_estado ON establecimientos (estado);
CREATE INDEX IF NOT EXISTS idx_establecimientos_fecha_captura ON establecimientos (fecha_captura DESC);
CREATE INDEX IF NOT EXISTS idx_establecimientos_arcgis_obj ON establecimientos (arcgis_object_id) WHERE arcgis_object_id IS NOT NULL;

-- 5. Archivos adjuntos (nunca Base64 en tablas principales)
CREATE TABLE IF NOT EXISTS archivos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    establecimiento_id UUID NOT NULL REFERENCES establecimientos(id) ON DELETE CASCADE,
    tipo VARCHAR(32) NOT NULL CHECK (tipo IN ('fotografia', 'miniatura', 'firma')),
    storage_key TEXT NOT NULL UNIQUE,
    mime_type VARCHAR(100) NOT NULL,
    tamano BIGINT NOT NULL CHECK (tamano > 0),
    checksum VARCHAR(64) NOT NULL,
    es_privado BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (establecimiento_id, tipo)
);

CREATE INDEX IF NOT EXISTS idx_archivos_establecimiento ON archivos (establecimiento_id);

-- 6. Consentimientos de derechos de autor y evidencia de firma
CREATE TABLE IF NOT EXISTS consentimientos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    establecimiento_id UUID NOT NULL UNIQUE REFERENCES establecimientos(id) ON DELETE CASCADE,
    nombre_firmante VARCHAR(255) NOT NULL,
    aceptado BOOLEAN NOT NULL CHECK (aceptado = TRUE),
    version_terminos VARCHAR(64) NOT NULL,
    hash_contenido VARCHAR(64) NOT NULL,
    firma_archivo_id UUID NOT NULL REFERENCES archivos(id) ON DELETE RESTRICT,
    fecha_aceptacion TIMESTAMPTZ NOT NULL
);

-- 7. Auditoría de modificaciones
CREATE TABLE IF NOT EXISTS auditoria (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    establecimiento_id UUID NOT NULL REFERENCES establecimientos(id) ON DELETE CASCADE,
    usuario_id UUID NULL REFERENCES usuarios(id),
    accion VARCHAR(64) NOT NULL,
    detalle_anterior JSONB NULL,
    detalle_nuevo JSONB NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auditoria_establecimiento ON auditoria (establecimiento_id, creado_en DESC);

-- 8. Trabajos de sincronización e integración externa (ArcGIS Online Etapa 2)
CREATE TABLE IF NOT EXISTS trabajos_sincronizacion (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    establecimiento_id UUID NOT NULL REFERENCES establecimientos(id) ON DELETE CASCADE,
    destino VARCHAR(32) NOT NULL DEFAULT 'arcgis_online',
    estado VARCHAR(32) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'procesando', 'completado', 'fallido')),
    intentos INTEGER NOT NULL DEFAULT 0,
    ultimo_error TEXT NULL,
    proximo_reintento TIMESTAMPTZ NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (establecimiento_id, destino)
);

CREATE INDEX IF NOT EXISTS idx_trabajos_sync_estado ON trabajos_sincronizacion (estado, proximo_reintento);

-- 9. Staging para recuperación idempotente de subidas parciales
CREATE TABLE IF NOT EXISTS sync_staging (
    establecimiento_id UUID PRIMARY KEY,
    payload JSONB NOT NULL,
    expected_hashes JSONB NOT NULL,
    uploaded_files JSONB NOT NULL DEFAULT '{}'::jsonb,
    creado_por UUID NULL REFERENCES usuarios(id),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days')
);
