-- Usuarios de demostración SOLO para desarrollo y pruebas locales (SEED_DEV_DATA=true).
-- NO utilizar estas credenciales ni ejecutar esta semilla en producción.

BEGIN;

INSERT INTO usuarios (id, email, nombre, password_hash, rol_codigo, activo)
VALUES
    (
        '00000000-0000-4000-8000-000000000001',
        'recolector.demo@medellin.local',
        'Recolector Piloto',
        crypt('Recolector2026!', gen_salt('bf', 10)),
        'recolector',
        TRUE
    ),
    (
        '00000000-0000-4000-8000-000000000002',
        'admin.demo@medellin.local',
        'Administrador Piloto',
        crypt('AdminGeo2026!', gen_salt('bf', 10)),
        'administrador',
        TRUE
    )
ON CONFLICT (email) DO NOTHING;

COMMIT;
