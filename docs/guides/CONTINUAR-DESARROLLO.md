# Instrucciones para Continuar el Desarrollo

## 1. Verificación inmediata con PostgreSQL + PostGIS vivo

Cuando Docker Desktop esté activo en la estación de trabajo o servidor:

```bash
docker compose up -d db
cd apps/api
$env:TEST_DATABASE_URL="postgres://geo_app:geo_local_dev_password@localhost:5432/establecimientos_medellin?sslmode=disable"
go test -tags=integration -v ./internal/infrastructure/postgres/...
```

## 2. Activar almacenamiento S3 / Supabase Storage

1. Definir `STORAGE_DRIVER=s3` en `.env`.
2. Configurar `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY` y `S3_SECRET_KEY`.
3. Verificar que el bucket sea **privado** (la API media las lecturas públicas solo para `fotografia`/`miniatura` activas y firma URLs temporales para `firma`).

## 3. Habilitar Etapa 2: Integración ArcGIS Online

1. Obtener credenciales institucionales (OAuth2 / Portal URL) y URL del Hosted Feature Service autorizado.
2. Verificar en la entidad el esquema de la capa pública vs. la tabla relacionada privada para datos personales y firma manuscrita (`ReconcileAndMigrate` ya separa `IsPrivate: true` para nunca subir firmas a la capa pública).
3. Ejecutar prueba piloto controlada con 1–5 registros de prueba usando `RESTClient` (`apps/api/internal/infrastructure/arcgis/client.go`) y conciliar `OBJECTID` / `GlobalID`.

## 4. Definiciones institucionales pendientes con la Alcaldía

- Aprobación jurídica del texto oficial y versión de autorización de derechos de autor.
- Definición de umbral mínimo estricto de precisión GPS (`STRICT_GPS_ACCURACY=true` / `MIN_GPS_ACCURACY_METERS`).
- Decisión sobre habilitación de veredas oficiales para Corregimiento 90 (Santa Elena) y demás corregimientos.
