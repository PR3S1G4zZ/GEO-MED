# ADR-001: Decisiones Arquitectónicas Base y Manejo del Catálogo Territorial

- **Estado:** Aceptada
- **Fecha:** 2026-12-12

## 1. Monolito modular Go vs. Microservicios
- **Decisión:** Backend único en Go (`apps/api`) estructurado en capas limpias (`domain`, `application`, `infrastructure`, `transport/http`) con PostgreSQL + PostGIS como único motor transaccional/espacial y almacenamiento de archivos desacoplado.
- **Justificación:** El dominio requiere transacciones ACID entre el registro espacial, el consecutivo `1001..9999`, el consentimiento y los metadatos de archivos. Evitar Redis/RabbitMQ/Kubernetes elimina complejidad operativa innecesaria en Etapa 1.

## 2. Sincronización por Etapas + Commit Atómico vs. POST único
- **Decisión:** Protocolo de 3 pasos idempotentes (`PUT /staging`, `PUT /files/{tipo}` con SHA-256, `POST /commit` atómico).
- **Justificación:** En zonas rurales como Santa Elena la conectividad móvil es intermitente. Si falla la subida de la firma tras subir la fotografía, el reintento reanuda solo los archivos faltantes sin perder datos ni consumir consecutivos `1001..9999` fallidos.

## 3. Catálogo Territorial Oficial y Caso Santa Elena (`90`)
- **Decisión:** Se importa el catálogo real de los servicios oficiales del Distrito Especial de Medellín (`COMUNAS_CORREGIMIENTOS`: 16 comunas + 5 corregimientos; `Planeac_Barrio_Vereda_DM`: 249 barrios urbanos oficiales `BARR_DIST = 'BARRIO'`). Se excluyen las veredas del selector funcional inicial y `establecimientos.barrio_codigo` permanece `NULL` cuando se selecciona un corregimiento sin barrios oficiales en catálogo.
- **Justificación:** Cumple la regla explícita de no inventar barrios ni clasificaciones territoriales falsas, dejando documentado como requisito pendiente con la entidad el eventual soporte de veredas para zonas rurales de Santa Elena (`9001`–`9011`).

## 4. Disparadores de Sincronización PWA Compatibles con Safari / iOS
- **Decisión:** No depender de la API `Background Sync` (no soportada en Safari/iOS). Se utilizan eventos `online`, `visibilitychange`, inicialización de la app, temporizador con backoff exponencial mientras la PWA esté activa y disparo manual visible.
- **Justificación:** Garantiza comportamiento consistente en iOS Safari, Android Chrome y escritorio.
