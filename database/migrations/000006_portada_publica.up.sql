-- La portada (foto activa con orden 1) es pública; el resto de la galería y las fotos eliminadas siguen privadas.
ALTER TABLE establecimiento_fotografias
    DROP CONSTRAINT establecimiento_fotografias_es_privado_check;

CREATE FUNCTION marcar_portada_publica()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.es_privado := NOT (NEW.orden = 1 AND NEW.eliminada_en IS NULL);
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_marcar_portada_publica
BEFORE INSERT OR UPDATE ON establecimiento_fotografias
FOR EACH ROW EXECUTE FUNCTION marcar_portada_publica();

UPDATE establecimiento_fotografias
   SET es_privado = FALSE
 WHERE orden = 1 AND eliminada_en IS NULL;
