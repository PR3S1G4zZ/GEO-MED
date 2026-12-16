BEGIN;

-- Widen RNT and category fields cleanly without altering historical NULL or existing values.
ALTER TABLE establecimientos
    ALTER COLUMN rnt TYPE VARCHAR(120),
    ALTER COLUMN categoria TYPE VARCHAR(255);

-- Additive structured Ficha A extensions; historical rows stay NULL ("No capturado").
ALTER TABLE establecimientos
    ADD COLUMN IF NOT EXISTS responsable_cargo VARCHAR(150) NULL,
    ADD COLUMN IF NOT EXISTS responsable_telefono VARCHAR(64) NULL,
    ADD COLUMN IF NOT EXISTS responsable_correo VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS formalidad_estado VARCHAR(32) NULL
        CHECK (formalidad_estado IS NULL OR formalidad_estado IN (
            'formalizado',
            'en_proceso',
            'informal',
            'organizacion_comunitaria',
            'no_aplica',
            'por_verificar'
        )),
    ADD COLUMN IF NOT EXISTS rnt_estado VARCHAR(32) NULL
        CHECK (rnt_estado IS NULL OR rnt_estado IN (
            'tiene_rnt',
            'otra_habilitacion',
            'no_aplica',
            'por_verificar'
        )),
    ADD COLUMN IF NOT EXISTS operacion_detalle JSONB NULL,
    ADD COLUMN IF NOT EXISTS servicios_detalle JSONB NULL,
    ADD COLUMN IF NOT EXISTS accesibilidad_detalle JSONB NULL,
    ADD COLUMN IF NOT EXISTS seguridad_detalle JSONB NULL,
    ADD COLUMN IF NOT EXISTS sostenibilidad_detalle JSONB NULL,
    ADD COLUMN IF NOT EXISTS acuerdos_autorizacion_detalle JSONB NULL;

-- Additive per-criterion observations for Annex C prioritization snapshots.
ALTER TABLE priorizaciones_establecimiento
    ADD COLUMN IF NOT EXISTS obs_pertinencia TEXT NULL,
    ADD COLUMN IF NOT EXISTS obs_accesibilidad TEXT NULL,
    ADD COLUMN IF NOT EXISTS obs_sostenibilidad TEXT NULL,
    ADD COLUMN IF NOT EXISTS obs_calidad_seguridad TEXT NULL,
    ADD COLUMN IF NOT EXISTS obs_logistica TEXT NULL,
    ADD COLUMN IF NOT EXISTS obs_articulacion TEXT NULL,
    ADD COLUMN IF NOT EXISTS obs_promocion TEXT NULL;

COMMIT;
