BEGIN;

-- Widen the code without rewriting existing numeric establishment codes.
ALTER TABLE establecimientos
    ALTER COLUMN codigo TYPE VARCHAR(32);

ALTER TABLE establecimientos
    DROP CONSTRAINT IF EXISTS establecimientos_codigo_check;

ALTER TABLE establecimientos
    ADD CONSTRAINT establecimientos_codigo_check CHECK (
        (codigo ~ '^[1-9][0-9]{3}$' AND codigo <> '1000')
        OR codigo ~ '^(DEP|SEC-CUL|SEC-SOC|SEC-DEP)-(00[1-9]|0[1-9][0-9]|[1-9][0-9]{2})$'
    );

-- New inventory fields are nullable for compatibility with legacy clients.
ALTER TABLE establecimientos
    ADD COLUMN IF NOT EXISTS sector_codigo VARCHAR(16) NULL
        CHECK (sector_codigo IS NULL OR sector_codigo IN ('DEP', 'SEC-CUL', 'SEC-SOC', 'SEC-DEP'));

ALTER TABLE establecimientos
    ALTER COLUMN responsable DROP NOT NULL;

ALTER TABLE establecimientos
    DROP CONSTRAINT IF EXISTS establecimientos_responsable_check;

ALTER TABLE establecimientos
    ADD CONSTRAINT establecimientos_responsable_check
        CHECK (responsable IS NULL OR char_length(trim(responsable)) >= 2);

ALTER TABLE establecimientos
    ADD COLUMN IF NOT EXISTS ruta TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS subruta TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS tipo VARCHAR(120) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS descripcion TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS categoria VARCHAR(120) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS direccion TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS barrio_vereda_texto TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS contacto_privado VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS rnt VARCHAR(64) NULL,
    ADD COLUMN IF NOT EXISTS operacion TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS servicios TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS accesibilidad TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS seguridad TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS sostenibilidad TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS acuerdos TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS gps_metodo VARCHAR(32) NULL CHECK (gps_metodo IS NULL OR gps_metodo = 'web_geolocation'),
    ADD COLUMN IF NOT EXISTS gps_fecha_captura TIMESTAMPTZ NULL;

-- Independent counters keep the existing 1001..9999 sequence untouched.
CREATE TABLE IF NOT EXISTS secuencia_codigos_sector (
    sector_codigo VARCHAR(16) PRIMARY KEY
        CHECK (sector_codigo IN ('DEP', 'SEC-CUL', 'SEC-SOC', 'SEC-DEP')),
    ultimo_valor INTEGER NOT NULL DEFAULT 0 CHECK (ultimo_valor BETWEEN 0 AND 999)
);

INSERT INTO secuencia_codigos_sector (sector_codigo, ultimo_valor) VALUES
    ('DEP', 0),
    ('SEC-CUL', 0),
    ('SEC-SOC', 0),
    ('SEC-DEP', 0)
ON CONFLICT (sector_codigo) DO NOTHING;

-- Keep every scoring run as an immutable, attributable snapshot.
CREATE TABLE IF NOT EXISTS priorizaciones_establecimiento (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    establecimiento_id UUID NOT NULL REFERENCES establecimientos(id) ON DELETE RESTRICT,
    version_formula VARCHAR(16) NOT NULL,
    pertinencia NUMERIC NOT NULL CHECK (pertinencia BETWEEN 0 AND 5),
    accesibilidad NUMERIC NOT NULL CHECK (accesibilidad BETWEEN 0 AND 5),
    sostenibilidad NUMERIC NOT NULL CHECK (sostenibilidad BETWEEN 0 AND 5),
    calidad_seguridad NUMERIC NOT NULL CHECK (calidad_seguridad BETWEEN 0 AND 5),
    logistica NUMERIC NOT NULL CHECK (logistica BETWEEN 0 AND 5),
    articulacion NUMERIC NOT NULL CHECK (articulacion BETWEEN 0 AND 5),
    promocion NUMERIC NOT NULL CHECK (promocion BETWEEN 0 AND 5),
    puntaje_total NUMERIC NOT NULL CHECK (puntaje_total BETWEEN 0 AND 100),
    clasificacion VARCHAR(32) NOT NULL CHECK (clasificacion IN ('incluida', 'complementaria', 'solo_inventario')),
    creado_por UUID NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_priorizaciones_establecimiento_historial
    ON priorizaciones_establecimiento (establecimiento_id, creado_en DESC, id DESC);

-- Inventory gallery images stay private and historical rows are soft-deleted.
-- The legacy unique file slot and its public cover behavior stay unchanged.
CREATE TABLE IF NOT EXISTS establecimiento_fotografias (
    id UUID PRIMARY KEY,
    establecimiento_id UUID NOT NULL REFERENCES establecimientos(id) ON DELETE RESTRICT,
    orden SMALLINT NOT NULL CHECK (orden BETWEEN 1 AND 5),
    archivo_id UUID NULL REFERENCES archivos(id) ON DELETE RESTRICT,
    storage_key TEXT NOT NULL UNIQUE,
    mime_type VARCHAR(100) NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
    tamano BIGINT NOT NULL CHECK (tamano > 0),
    checksum VARCHAR(64) NOT NULL CHECK (checksum ~ '^[0-9a-fA-F]{64}$'),
    es_privado BOOLEAN NOT NULL DEFAULT TRUE CHECK (es_privado = TRUE),
    creado_por UUID NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    eliminada_en TIMESTAMPTZ NULL,
    eliminada_por UUID NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    orden_activa SMALLINT GENERATED ALWAYS AS (
        CASE WHEN eliminada_en IS NULL THEN orden ELSE NULL END
    ) STORED,
    CONSTRAINT establecimiento_fotografias_orden_activa_key
        UNIQUE (establecimiento_id, orden_activa) DEFERRABLE INITIALLY IMMEDIATE,
    CHECK (archivo_id IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_establecimiento_fotografias_historial
    ON establecimiento_fotografias (establecimiento_id, orden, fecha_creacion);

CREATE OR REPLACE FUNCTION validar_orden_fotografias_inventario()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    target_establishment UUID;
    active_count INTEGER;
    minimum_order INTEGER;
    maximum_order INTEGER;
    distinct_orders INTEGER;
BEGIN
    target_establishment := COALESCE(NEW.establecimiento_id, OLD.establecimiento_id);
    SELECT COUNT(*), MIN(orden), MAX(orden), COUNT(DISTINCT orden)
      INTO active_count, minimum_order, maximum_order, distinct_orders
      FROM establecimiento_fotografias
     WHERE establecimiento_id = target_establishment
       AND eliminada_en IS NULL;

    IF active_count < 1 OR active_count > 5
       OR minimum_order <> 1 OR maximum_order <> active_count
       OR distinct_orders <> active_count THEN
        RAISE EXCEPTION 'galería debe contener de 1 a 5 fotos con orden consecutivo desde 1'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_orden_fotografias_inventario ON establecimiento_fotografias;
CREATE CONSTRAINT TRIGGER trg_validar_orden_fotografias_inventario
AFTER INSERT OR UPDATE OR DELETE ON establecimiento_fotografias
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION validar_orden_fotografias_inventario();

COMMIT;
