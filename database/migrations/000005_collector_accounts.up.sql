ALTER TABLE usuarios ADD COLUMN sesion_version BIGINT NOT NULL DEFAULT 0;

-- Logins are case-insensitive already; enforce the same rule on managed accounts.
CREATE UNIQUE INDEX uq_usuarios_email_normalizado ON usuarios (lower(email));

CREATE TABLE auditoria_usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    administrador_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    accion VARCHAR(32) NOT NULL CHECK (accion IN ('crear', 'editar', 'desactivar', 'activar', 'restablecer_acceso')),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_auditoria_usuarios_objetivo ON auditoria_usuarios (usuario_id, creado_en DESC);
