DROP TABLE auditoria_usuarios;
DROP INDEX uq_usuarios_email_normalizado;
ALTER TABLE usuarios DROP COLUMN sesion_version;
