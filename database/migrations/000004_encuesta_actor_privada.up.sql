-- Private point evidence, deliberately excluded from establishment projections and exports.
CREATE TABLE encuestas_actor_privadas (
    establecimiento_id UUID PRIMARY KEY REFERENCES establecimientos(id) ON DELETE RESTRICT,
    datos JSONB NOT NULL CHECK (jsonb_typeof(datos) = 'object' AND NOT (datos ? 'firma_data_url')),
    promedio NUMERIC(4,3) NOT NULL CHECK (promedio BETWEEN 1 AND 5),
    firma_png BYTEA NOT NULL CHECK (octet_length(firma_png) BETWEEN 1 AND 65536),
    capturado_por UUID NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
