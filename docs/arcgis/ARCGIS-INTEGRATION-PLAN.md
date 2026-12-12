# Plan de Integración y Migración a ArcGIS Online

## 1. Arquitectura Desacoplada por Adaptadores

El dominio no depende de Leaflet, OpenStreetMap, Supabase ni ArcGIS. La compatibilidad se garantiza mediante interfaces explícitas:

- `GeospatialRepository` (`PostGIS` en Etapa 1; sincronización/espejo o destino `ArcGIS` en Etapa 2).
- `FileStorage` (`LocalStorage` / `S3CompatibleStorage` en Etapa 1).
- `FeatureExporter` (`GeoJSONExporter` RFC 7946 + `EsriJSONSerializer`).
- `ArcGISClient` (`MockArcGISClient` en pruebas / `RESTArcGISClient` con OAuth2/Token institucional en Etapa 2).

## 2. Mapeo de Entidades y Geometría

- **Sistema de referencia:** `EPSG:4326` (`spatialReference: { wkid: 4326, latestWkid: 4326 }`).
- **Tipo de geometría:** `esriGeometryPoint` (`{ "x": longitud, "y": latitud }`).
- **Identificadores de reconciliación:**
  - `ESTABLECIMIENTO_UUID` (`esriFieldTypeGUID` / `GlobalID`): nuestro `establecimientos.id` (UUID v4) garantiza idempotencia y prevención de duplicados al migrar o reintentar `addFeatures` / `applyEdits`.
  - `CODIGO_FORMULARIO` (`esriFieldTypeString`, longitud 4): `"1001"`–`"9999"`.
  - `OBJECTID` y `GlobalID` asignados por ArcGIS Online se almacenan de vuelta en `establecimientos.arcgis_object_id` y `establecimientos.arcgis_global_id`.

## 3. Dominios de Valores Codificados (*Coded Value Domains*)

- `ESTADO`: `activo` (`"Activo"`), `inactivo` (`"Inactivo"`).
- `COMUNA_CODIGO`: catálogo oficial `01`–`16`, `50`, `60`, `70`, `80`, `90` (alineado con `COMUNAS_CORREGIMIENTOS` del Distrito Especial de Medellín).
- `BARRIO_CODIGO`: código oficial de `Planeac_Barrio_Vereda_DM` (`BARRIO`), `NULL` cuando no aplica en corregimiento.

## 4. Seguridad de Datos Personales y Adjuntos

- La capa pública o compartida en ArcGIS Online debe contener únicamente atributos operativos del establecimiento y sus fotografías (`fotografia` / `miniatura` vía `addAttachment`).
- Los campos de **persona responsable**, **consentimiento** (`nombre_firmante`, `version_terminos`, `hash_contenido`, `fecha_aceptacion`) y el archivo de **firma manuscrita** deberán permanecer en una tabla relacionada o capa privada restringida con permisos institucionales estrictos (nunca en servicios públicos abiertos).

## 5. Procedimiento de Migración (Etapa 2 — Pendiente de Credenciales)

> **Regla estricta:** No ejecutar migraciones reales ni publicar capas institucionales sin autorización y credenciales oficiales.

1. Inspeccionar la organización ArcGIS Online (`sharing/rest/portals/self`), permisos de usuario y cuotas de almacenamiento.
2. Verificar o crear el Hosted Feature Service autorizado (capa de puntos `Establecimientos` + tabla privada relacionada `Consentimientos`, con *Attachments* habilitados).
3. Validar coincidencia de nombres de campos, tipos Esri y dominios codificados (`COMUNA_CODIGO`, `BARRIO_CODIGO`, `ESTADO`).
4. Ejecutar migración por lotes con `applyEdits` / `addFeatures` consultando previamente por `ESTABLECIMIENTO_UUID` para evitar duplicados.
5. Adjuntar fotografía y firma (solo en tabla privada) mediante `{layerUrl}/{objectId}/addAttachment`, verificando `addAttachmentResult.success` y tamaño/checksum.
6. Conciliar conteos totales PostgreSQL vs. Feature Layer, validar geometrías en visor privado y documentar acta de verificación.
