-- Evidence from the A+C closing section, never part of public records or migration exports.
CREATE TABLE cierres_inventario_privados (
    establecimiento_id UUID PRIMARY KEY REFERENCES establecimientos(id) ON DELETE RESTRICT,
    autoriza_datos BOOLEAN NOT NULL CHECK (autoriza_datos),
    autoriza_imagen BOOLEAN NOT NULL CHECK (autoriza_imagen),
    version_terminos VARCHAR(64) NOT NULL CHECK (length(version_terminos) > 0),
    firma_png BYTEA NOT NULL CHECK (octet_length(firma_png) BETWEEN 1 AND 65536),
    capturado_por UUID NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
