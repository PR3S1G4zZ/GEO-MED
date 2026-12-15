BEGIN;

-- Refuse a rollback that would discard structured Ficha A+C fields or observations.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM establecimientos
        WHERE responsable_cargo IS NOT NULL
           OR responsable_telefono IS NOT NULL
           OR responsable_correo IS NOT NULL
           OR formalidad_estado IS NOT NULL
           OR rnt_estado IS NOT NULL
           OR operacion_detalle IS NOT NULL
           OR servicios_detalle IS NOT NULL
           OR accesibilidad_detalle IS NOT NULL
           OR seguridad_detalle IS NOT NULL
           OR sostenibilidad_detalle IS NOT NULL
           OR acuerdos_autorizacion_detalle IS NOT NULL
           OR (rnt IS NOT NULL AND char_length(rnt) > 64)
           OR (categoria IS NOT NULL AND char_length(categoria) > 120)
    ) OR EXISTS (
        SELECT 1
        FROM priorizaciones_establecimiento
        WHERE obs_pertinencia IS NOT NULL
           OR obs_accesibilidad IS NOT NULL
           OR obs_sostenibilidad IS NOT NULL
           OR obs_calidad_seguridad IS NOT NULL
           OR obs_logistica IS NOT NULL
           OR obs_articulacion IS NOT NULL
           OR obs_promocion IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'rollback blocked: ficha AC structured columns or prioritization observations exist';
    END IF;
END $$;

ALTER TABLE priorizaciones_establecimiento
    DROP COLUMN IF EXISTS obs_promocion,
    DROP COLUMN IF EXISTS obs_articulacion,
    DROP COLUMN IF EXISTS obs_logistica,
    DROP COLUMN IF EXISTS obs_calidad_seguridad,
    DROP COLUMN IF EXISTS obs_sostenibilidad,
    DROP COLUMN IF EXISTS obs_accesibilidad,
    DROP COLUMN IF EXISTS obs_pertinencia;

ALTER TABLE establecimientos
    DROP COLUMN IF EXISTS acuerdos_autorizacion_detalle,
    DROP COLUMN IF EXISTS sostenibilidad_detalle,
    DROP COLUMN IF EXISTS seguridad_detalle,
    DROP COLUMN IF EXISTS accesibilidad_detalle,
    DROP COLUMN IF EXISTS servicios_detalle,
    DROP COLUMN IF EXISTS operacion_detalle,
    DROP COLUMN IF EXISTS rnt_estado,
    DROP COLUMN IF EXISTS formalidad_estado,
    DROP COLUMN IF EXISTS responsable_correo,
    DROP COLUMN IF EXISTS responsable_telefono,
    DROP COLUMN IF EXISTS responsable_cargo;

ALTER TABLE establecimientos
    ALTER COLUMN rnt TYPE VARCHAR(64),
    ALTER COLUMN categoria TYPE VARCHAR(120);

COMMIT;
