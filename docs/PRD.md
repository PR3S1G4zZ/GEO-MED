# PRD — Plataforma de Caracterización Georreferenciada de Establecimientos (Medellín y Santa Elena)

> **Aviso de alcance institucional:** Plataforma diseñada para un proyecto institucional con la Alcaldía de Medellín. Durante esta fase piloto no utiliza logotipos oficiales ni se presenta como producto oficial publicado por la entidad sin autorización expresa.

## 1. Propósito y Visión

Construir una **Aplicación Web Progresiva (PWA) cartográfica** donde el mapa es el núcleo de la experiencia, inspirada en la claridad de exploración geográfica contemporánea pero con identidad visual propia, diseñada para operar en campo (celular/tablet en exteriores) y en escritorio (gestión y auditoría administrativa).

La plataforma funciona en **Etapa 1** con tecnologías gratuitas y de código abierto (Leaflet + OpenStreetMap + Go + PostgreSQL/PostGIS + almacenamiento abstraído local/S3), manteniendo contratos y adaptadores desacoplados para migrar en **Etapa 2** hacia **ArcGIS Online** (Hosted Feature Layers y Feature Service Attachments) una vez se dispongan las credenciales institucionales.

## 2. Usuarios y Roles

| Rol | Contexto de uso | Capacidades permitidas |
|---|---|---|
| **Público / Explorador** (sin sesión) | Consulta cartográfica básica | Ver mapa, buscar establecimientos activos, filtrar por territorio, ver miniatura, fotografía exterior, código, nombre, comuna/corregimiento, barrio (si aplica), coordenadas y fecha de captura. **Sin acceso** a responsable, consentimientos ni firma. |
| **Recolector** (`recolector`) | Levantamiento en campo (móvil/tablet PWA, con o sin conexión) | Todo lo del explorador + diligenciar formulario de caracterización, capturar fotografía y firma, guardar borradores/pendientes en IndexedDB, sincronizar con el servidor y consultar sus propios registros pendientes/sincronizados. |
| **Administrador** (`administrador`) | Gestión institucional en panel separado | Todo lo anterior + consultar todos los establecimientos, consultar `responsable`, `consentimientos` y `firma`, editar metadatos con auditoría, desactivar registros, revisar historial de cambios, exportar GeoJSON / Esri JSON y gestionar cola de integración ArcGIS. |

## 3. Alcance Territorial y Regla de Oro de Datos Reales

Según las capas oficiales del Distrito Especial de Medellín (*Distrito Especial de Medellín — Servicios de Planeación*: `COMUNAS_CORREGIMIENTOS` y `Planeac_Barrio_Vereda_DM`):

- **16 Comunas urbanas (`01`–`16`)** con **249 barrios urbanos oficiales** (`BARR_DIST = 'BARRIO'`, `subtipo_ba = 1`).
- **5 Corregimientos rurales (`50`, `60`, `70`, `80`, `90`)**, incluyendo el **Corregimiento 90 — Santa Elena**.
- **Regla de Santa Elena y corregimientos:** en el catálogo oficial de Planeación de Medellín, las subdivisiones de Santa Elena (`9001` a `9011`) y de los demás corregimientos corresponden a **veredas** (`BARR_DIST = 'VEREDA'`, `subtipo_ba = 2`), **no a barrios urbanos**. Dado que el alcance inicial ordena *"inicialmente no incluir veredas como categoría funcional independiente"* y *"no inventar barrios ni asignaciones territoriales"*:
  - No se crean barrios ficticios para Santa Elena ni para ningún corregimiento.
  - `establecimientos.barrio_codigo` admite valor nulo (`NULL`) cuando la comuna/corregimiento seleccionada carece de barrios oficiales en el catálogo.
  - La interfaz informa explícitamente al recolector que la zona corregimental no tiene barrio urbano oficial asignado en catálogo y documenta la habilitación futura de **veredas / sectores rurales** como **requisito pendiente de definición institucional**.

## 4. Requisitos Funcionales Clave

### RF-01 Mapa interactivo y marcadores personalizados
- Mapa a pantalla completa con controles de zoom, ubicación actual (`Web Geolocation API`), indicador de conectividad y acceso directo a captura.
- Marcadores geográficos personalizados con miniatura optimizada (`<= 128/256 px` diferida), nombre, estado de selección y fallback visual cuando no hay imagen.
- Agrupamiento (*clustering*) al alejar el zoom, detalle progresivo y supresión de colisiones al acercar, y sincronización bidireccional mapa ↔ listado ↔ detalle.

### RF-02 Formulario de caracterización (8 campos funcionales + captura automática)
1. **Código automático del formulario:** texto de 4 dígitos (`"1001"` a `"9999"`), asignado transaccionalmente por el servidor al sincronizar. En modo offline se muestra `"Pendiente de asignación"`.
2. **Nombre del establecimiento:** texto obligatorio (`2–255` caracteres).
3. **Nombre de la persona responsable:** texto obligatorio (`2–255` caracteres).
4. **Fotografía del establecimiento:** cámara (`capture="environment"`) o galería, vista previa, reemplazo previo al guardado, validación de MIME/tamaño, compresión razonable y generación automática de miniatura.
5. **Comuna o corregimiento:** selector basado exclusivamente en el catálogo oficial (`01`–`16`, `50`, `60`, `70`, `80`, `90`).
6. **Barrio:** selector dependiente del territorio seleccionado; obligatorio cuando la comuna tiene barrios oficiales; deshabilitado/no aplicable con aviso explícito cuando el corregimiento no posee barrios oficiales.
7. **Aceptación de derechos de autor:** casilla obligatoria vinculada a texto configurable y versionado (identificado como provisional en desarrollo).
8. **Firma manuscrita electrónica:** canvas táctil/mouse/lápiz (`PointerEvents`), acciones de limpiar/repetir/previsualizar, obligatoria. Se deja constancia explícita de que es evidencia gráfica asociada al consentimiento y no constituye firma digital certificada.

**Metadatos automáticos:** `longitud` (X), `latitud` (Y), `precision_gps` (metros), `fecha_captura`, `id` (UUID v4 generado en dispositivo) y `estado_sincronizacion`.

### RF-03 Georreferenciación (EPSG:4326 — WGS84)
- Convención estricta: `X = longitud`, `Y = latitud`, `GeoJSON = [longitud, latitud]`.
- Validación de rango y detección de coordenadas inválidas (`0,0`, `NaN`, fuera de rango).
- Umbral mínimo de precisión configurable (`MIN_GPS_ACCURACY_METERS`, p. ej. advertencia/política configurable con el cliente) y visualización clara de la precisión estimada al recolector.

### RF-04 Local-First y Sincronización Resiliente
- Estados locales: `draft`, `pending`, `syncing`, `synced`, `failed`.
- Persistencia en IndexedDB (Dexie.js) para metadatos, fotografías (Blob), miniaturas (Blob), firmas (Blob) y cola de trabajos.
- Disparadores: automático al recuperar conexión (`online`), al volver a la app (`visibilitychange`), al iniciar y mediante botón manual, con backoff exponencial (sin depender de Background Sync de Safari/iOS).
- Idempotencia por UUID de establecimiento + recuperación ante subidas parciales mediante carga por etapas verificada por SHA-256 y commit atómico.
- Prohibido eliminar registros locales antes de confirmación completa del servidor. Prohibido almacenar credenciales ArcGIS en IndexedDB.

### RF-05 Módulo Administrativo
- Separado de la vista de recolección y protegido por autenticación + rol `administrador`.
- Indicadores operativos: total activos, distribución por territorio, registros recientes, pendientes de integración ArcGIS y errores de sincronización.
- Vista dual tabla + mapa, búsqueda por código/nombre, filtros territoriales, edición auditada, desactivación lógica, consulta de evidencias/firmas/consentimientos, historial de auditoría y exportación GeoJSON / Esri JSON.

## 5. Requisitos No Funcionales y Criterios de Calidad

- **Accesibilidad:** base Radix UI, navegación por teclado, contraste AA/AAA legible en exteriores, áreas táctiles >= `44×44 px`.
- **Rendimiento:** miniaturas livianas, carga diferida de imágenes y clustering espacial para cientos/miles de puntos.
- **Seguridad:** bcrypt/argon2 para contraseñas, JWT firmado, RBAC estricto, consultas SQL parametrizadas (`pgx`), headers de seguridad, validación de archivos por magic bytes, CORS restringido, rate limiting y auditoría completa.
- **Mantenibilidad:** monolito modular Go (`domain`, `application`, `infrastructure`, `transport/http`) + Frontend modular con contratos compartidos.
