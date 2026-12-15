BEGIN;

-- Refuse a rollback that would discard inventory or historical evidence.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM establecimientos WHERE sector_codigo IS NOT NULL)
       OR EXISTS (SELECT 1 FROM priorizaciones_establecimiento)
       OR EXISTS (SELECT 1 FROM establecimiento_fotografias)
       OR EXISTS (SELECT 1 FROM establecimientos WHERE responsable IS NULL) THEN
        RAISE EXCEPTION 'rollback blocked: inventory rows, scoring history, or photos exist';
    END IF;
END $$;

DROP TABLE IF EXISTS establecimiento_fotografias;
DROP FUNCTION IF EXISTS validar_orden_fotografias_inventario();
DROP TABLE IF EXISTS priorizaciones_establecimiento;
DROP TABLE IF EXISTS secuencia_codigos_sector;

ALTER TABLE establecimientos
    DROP COLUMN IF EXISTS gps_fecha_captura,
    DROP COLUMN IF EXISTS gps_metodo,
    DROP COLUMN IF EXISTS acuerdos,
    DROP COLUMN IF EXISTS sostenibilidad,
    DROP COLUMN IF EXISTS seguridad,
    DROP COLUMN IF EXISTS accesibilidad,
    DROP COLUMN IF EXISTS servicios,
    DROP COLUMN IF EXISTS operacion,
    DROP COLUMN IF EXISTS rnt,
    DROP COLUMN IF EXISTS contacto_privado,
    DROP COLUMN IF EXISTS barrio_vereda_texto,
    DROP COLUMN IF EXISTS direccion,
    DROP COLUMN IF EXISTS categoria,
    DROP COLUMN IF EXISTS descripcion,
    DROP COLUMN IF EXISTS tipo,
    DROP COLUMN IF EXISTS subruta,
    DROP COLUMN IF EXISTS ruta,
    DROP COLUMN IF EXISTS sector_codigo;
ALTER TABLE establecimientos ALTER COLUMN responsable SET NOT NULL;
ALTER TABLE establecimientos DROP CONSTRAINT IF EXISTS establecimientos_responsable_check;
ALTER TABLE establecimientos ADD CONSTRAINT establecimientos_responsable_check
    CHECK (char_length(trim(responsable)) >= 2);
ALTER TABLE establecimientos DROP CONSTRAINT IF EXISTS establecimientos_codigo_check;
ALTER TABLE establecimientos ALTER COLUMN codigo TYPE VARCHAR(4);
ALTER TABLE establecimientos ADD CONSTRAINT establecimientos_codigo_check
    CHECK (codigo ~ '^[1-9][0-9]{3}$' AND codigo::INTEGER BETWEEN 1001 AND 9999);

COMMIT;
