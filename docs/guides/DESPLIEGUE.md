# Guía de Despliegue

## 1. Despliegue con Docker Compose (Etapa 1)

1. Copia `.env.example` a `.env` y asigna secretos fuertes únicos para `POSTGRES_PASSWORD`, `JWT_SECRET` y `FILE_SIGNING_SECRET`.
2. Asegura `API_ENV=production` y `SEED_DEV_DATA=false` (el binario `apps/api/cmd/server` rechaza iniciar en producción con secretos débiles o por defecto).
3. Construye y levanta los servicios:

```bash
docker compose up -d --build
```

Servicios incluidos en `docker-compose.yml`:
- `db` (`postgis/postgis:16-3.4-alpine`): persistencia espacial y relacional en volumen `pgdata`.
- `api`: monolito modular Go compilado en binario estático (`CGO_ENABLED=0`), almacenamiento persistido en volumen `api_storage` o S3/Supabase Storage si `STORAGE_DRIVER=s3`.
- `web`: Nginx sirviendo el bundle Vite + Workbox (`dist/`) con cabeceras de seguridad y `Cache-Control: no-cache` para `sw.js`.

## 2. Railway

Conecta `web` y `api` a la rama `main` del repositorio y usa la raíz del monorepo como contexto de compilación en ambos servicios.

| Servicio | Configuración | Red y persistencia |
| --- | --- | --- |
| `Postgres` | PostgreSQL con PostGIS. Habilita la extensión desde Railway si el servicio la ofrece. | Red privada y volumen de PostgreSQL. |
| `api` | Dockerfile `infrastructure/api/Dockerfile`. Configura `/bin/sh /app/migrate.sh` como comando previo al despliegue para aplicar el esquema y el catálogo. | Red privada, puerto 8080 y volumen en `/app/storage` si se usa almacenamiento local. |
| `web` | Dockerfile `infrastructure/web/Dockerfile`. Nginx sirve la PWA y reenvía `/api/` a la API. | Dominio HTTPS público apuntando al puerto 80. |

Configura la comprobación de salud de ambos servicios en `/api/v1/readyz`, con 120 segundos de espera. Selecciona cada Dockerfile en el servicio o mediante `RAILWAY_DOCKERFILE_PATH`.

En `api`, define `PORT=8080`, `API_PORT=8080`, `API_ENV=production`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `JWT_SECRET` y `FILE_SIGNING_SECRET` independientes, `CORS_ALLOWED_ORIGINS` con la URL HTTPS de `web`, `STORAGE_DRIVER=local`, `LOCAL_STORAGE_PATH=/app/storage` y `ARCGIS_MODE=disabled`. Ajusta el nombre de servicio en la referencia si el servicio de PostgreSQL tiene otro nombre.

En `web`, define `PORT=80`, `API_UPSTREAM=http://${{api.RAILWAY_PRIVATE_DOMAIN}}:8080` y deja `VITE_API_BASE_URL` en `/api/v1`. Publica únicamente el dominio de `web`. Verifica `/api/v1/readyz` y `/api/v1/catalogs/territories` desde ese dominio. El despliegue carga el catálogo territorial y deja la creación de usuarios institucionales fuera de las semillas de demostración.

## 3. Requisitos obligatorios en producción

- **HTTPS obligatorio:** tanto la API de Geolocalización (`navigator.geolocation`) como el Service Worker de la PWA requieren contexto seguro (`https://`). Terminar TLS en un reverse proxy (Nginx/Caddy/ALB) delante de `web` y `api`.
- **CORS estricto:** configurar `CORS_ALLOWED_ORIGINS` exclusivamente con los orígenes reales del dominio publicado.
- **Almacenamiento S3 / Supabase Storage:** configurar `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY` y `S3_SECRET_KEY`. Los archivos de firma permanecen privados (`es_privado = TRUE`) accesibles únicamente mediante URL firmada HMAC temporal o token de rol `administrador`.
- **ArcGIS Online (Etapa 2):** mantener `ARCGIS_MODE=disabled` hasta recibir credenciales oficiales y validar los contratos en ambiente de pruebas de la entidad.
