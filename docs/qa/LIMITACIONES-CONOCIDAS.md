# Limitaciones Conocidas y Requisitos Institucionales Pendientes

1. **Veredas en Santa Elena y otros corregimientos (Requisito institucional pendiente):**
   - En el catálogo oficial del Distrito Especial de Medellín (`Planeac_Barrio_Vereda_DM`), el Corregimiento 90 (Santa Elena) y los demás corregimientos no poseen barrios urbanos oficiales (`BARRIO`), sino subdivisiones rurales tipo `VEREDA` (p. ej., `9001` Las Palmas a `9011` Mazo).
   - Conforme a las instrucciones iniciales (*no incluir veredas como categoría funcional independiente ni inventar barrios*), el campo `barrio_codigo` admite `NULL` para corregimientos y muestra aviso explícito en interfaz. Se requiere definición institucional de la Alcaldía de Medellín para habilitar el selector de veredas en una fase posterior.

2. **Validez jurídica de la firma manuscrita y texto de derechos de autor:**
   - La firma capturada sobre HTML5 Canvas constituye evidencia gráfica manuscrita asociada al registro y consentimiento; **no** constituye por sí sola una firma digital certificada ni firma electrónica avanzada bajo la Ley 527 de 1999.
   - El texto de autorización vigente (`v1.0-provisional`) es un texto provisional de desarrollo y debe ser reemplazado por el texto aprobado jurídicamente por la entidad antes de operación en campo con ciudadanos reales.

3. **Integración real con ArcGIS Online (Etapa 2 pendiente de credenciales):**
   - Los adaptadores de exportación GeoJSON, serialización Esri JSON (`esriGeometryPoint`, `wkid: 4326`), dominios codificados y cliente REST (`addFeatures`, `applyEdits`, `addAttachment`) han sido implementados y probados contra servidores HTTP simulados (`httptest`).
   - La sincronización contra la organización ArcGIS Online institucional real no se ha ejecutado ni certificado por ausencia de credenciales y capa autorizada.

4. **Restricciones de PWA offline en iOS / Safari:**
   - Safari en iOS no soporta `Background Sync API`, por lo que los envíos pendientes requieren abrir la aplicación o volver a primer plano con conexión activa; adicionalmente, iOS puede depurar IndexedDB tras 7 días sin uso si la PWA no fue instalada mediante *"Agregar a pantalla de inicio"*.
   - La cartografía base de OpenStreetMap depende de la disponibilidad de mosaicos previamente visitados en caché (`StaleWhileRevalidate`) cuando el dispositivo está completamente desconectado.

5. **Entorno de base de datos durante la ejecución local actual:**
   - En la estación Windows donde se ejecutó esta entrega, el demonio de Docker Desktop (`dockerDesktopLinuxEngine`) permaneció detenido en sesión no interactiva y `psql` no estaba instalado nativamente en `PATH`. Por ello, los contratos SQL (`database/migrations/`, `database/seeds/`) y el repositorio PostGIS (`internal/infrastructure/postgres/repo.go` + `postgres_integration_test.go`) se verificaron por compilación (`go build`) y las pruebas HTTP/E2E corrieron contra el repositorio ACID en memoria (`internal/infrastructure/memory/repo.go`). Al iniciar Docker Desktop (`docker compose up -d db`), debe ejecutarse `TEST_DATABASE_URL=... go test -tags=integration ./internal/infrastructure/postgres/...` para validar el contenedor PostGIS vivo.
