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

## 2. Requisitos obligatorios en producción

- **HTTPS obligatorio:** tanto la API de Geolocalización (`navigator.geolocation`) como el Service Worker de la PWA requieren contexto seguro (`https://`). Terminar TLS en un reverse proxy (Nginx/Caddy/ALB) delante de `web` y `api`.
- **CORS estricto:** configurar `CORS_ALLOWED_ORIGINS` exclusivamente con los orígenes reales del dominio publicado.
- **Almacenamiento S3 / Supabase Storage:** configurar `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY` y `S3_SECRET_KEY`. Los archivos de firma permanecen privados (`es_privado = TRUE`) accesibles únicamente mediante URL firmada HMAC temporal o token de rol `administrador`.
- **ArcGIS Online (Etapa 2):** mantener `ARCGIS_MODE=disabled` hasta recibir credenciales oficiales y validar los contratos en ambiente de pruebas de la entidad.
