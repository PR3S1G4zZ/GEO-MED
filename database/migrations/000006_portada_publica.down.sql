BEGIN;
DROP TRIGGER trg_marcar_portada_publica ON establecimiento_fotografias;
DROP FUNCTION marcar_portada_publica();

UPDATE establecimiento_fotografias SET es_privado = TRUE WHERE NOT es_privado;
-- Sin esto, ALTER TABLE falla por eventos de disparador diferido pendientes.
SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE establecimiento_fotografias
    ADD CONSTRAINT establecimiento_fotografias_es_privado_check CHECK (es_privado = TRUE);
COMMIT;
