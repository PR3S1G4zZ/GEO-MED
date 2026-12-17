DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM encuestas_actor_privadas) THEN
        RAISE EXCEPTION 'la reversión eliminaría evidencias de actores';
    END IF;
END $$;
DROP TABLE encuestas_actor_privadas;
