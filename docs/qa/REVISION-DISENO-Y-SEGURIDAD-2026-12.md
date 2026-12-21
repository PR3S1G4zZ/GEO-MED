# Revisión de diseño y seguridad — diciembre de 2026

Revisión hecha sobre el entorno `Develop` (rama `develop`) y el código de `apps/web` y `apps/api`.
Solo lectura: no se cambió ningún dato. Pendiente de implementar en la rama `staging`.

Estado de cada punto: `[ ]` pendiente · `[x]` hecho · `[~]` hecho en parte.

## 1. Diseño

Nota general: 7/10. Base coherente (paleta institucional, tarjetas, marcadores), con fallos de navegación y de pulido.

### 1.1 Cuenta y sesión (prioridad máxima)
- [x] El botón con el nombre del recolector abre otra vez el diálogo de acceso (`CartographicMap.tsx:646-663`, `MobileExplorerOverlay.tsx:343-366`). Solo el administrador tiene destino propio.
- [x] El recolector no puede cerrar sesión: `setAuthSession(null)` solo se llama desde `AdminDashboard.tsx`.
- [x] Reemplazar por un menú de cuenta (perfil, mis registros, cerrar sesión) con aspecto de botón e icono. El administrador conserva el acceso al panel.

### 1.2 Mapa
- [x] La barra superior mezcla «Demo», «Acceso» y «Registrar punto» con jerarquía parecida.
- [ ] «Inventario (N)» flota bajo la barra sin conexión visual.
- [ ] «Capas» solo enciende los límites territoriales; el nombre promete más.

### 1.3 Formulario de ficha
- [x] Las 9 pestañas desbordan; la última queda cortada y el scroll horizontal no se nota.
- [x] El aviso «Inicia sesión» se muestra en rojo como error antes de escribir nada.
- [ ] «Guardar ficha» y «Guardar borrador» deshabilitados sin explicar por qué.
- [ ] `InventoryFormDialog.tsx` tiene ~3.400 líneas; encarece cualquier ajuste.

### 1.4 Inventario y panel del recolector
- [x] En móvil, los seis filtros ocupan la primera pantalla: plegarlos tras un botón «Filtros».
- [ ] En escritorio, con el formulario abierto el panel de inventario se ve cortado al fondo.
- [ ] «Volver al mapa», «Mis registros» y «Registrar punto» tienen jerarquía débil entre sí.
- [ ] El aviso offline sobre iOS Safari y los 7 días es demasiado técnico.
- Bien resuelto: el panel «Mis registros» (pestañas Todos / Borradores / Por sincronizar).

### 1.5 Panel de administración
- [x] Estado: «inactivo» es texto plano en escritorio y insignia en móvil y detalle. Usar siempre insignia.
- [x] El indicador «Establecimientos activos: 0» domina la pantalla cuando los 4 registros están inactivos; mostrar total y activos.
- [x] La pestaña Usuarios usa ~1000 px de ancho; las otras usan todo el ancho.
- [x] «Reencolar» aparece en todas las filas de ArcGIS, también en las pendientes con 0 intentos. Condicionarlo y verificar que pida confirmación.
- [x] El título «Priorización técnica (Anexo C)» conserva «Anexo C», ya quitado de las insignias.
- [x] Móvil: la cabecera ocupa casi un cuarto de pantalla, las pestañas se cortan, los botones de exportar se reparten desigual y el selector «Todos» no tiene etiqueta.
- [x] En «Gestionar recolector», «Desactivar cuenta» pesa igual que el resto; diferenciar la acción destructiva y verificar la confirmación.

### 1.6 Detalle de ficha (caso DEP-002, «Unidad deportiva de Belén»)
Pestaña Datos:
- [x] Tres formas de mostrar etiqueta y valor en una misma pantalla (filas planas, filas en caja, etiqueta arriba). Unificar en un solo componente.
- [x] La descripción larga va alineada a la derecha; debe ir a la izquierda.
- [ ] La columna derecha queda vacía tras la tarjeta de priorización mientras la izquierda supera los 1.500 px.
- [x] «Texto legado» repite los datos estructurados en Operación, Servicios, Accesibilidad y Sostenibilidad; plegar u ocultar.
- [x] Seguridad muestra «Señalización de emergencia» sin valor; parece incompleto.
- [ ] «Turnos (Lunes a Domingo)» usa un estilo distinto del resto de filas.
- [x] «Editar información del registro» y «Visibilidad en el mapa» están en desplegables cerrados al final; subir la visibilidad junto al estado.
- [ ] «Inactivo» (estado) e «Incluida» (priorización) conviven sin explicación.

Pestaña Evidencias:
- [x] La foto 1 se ajusta completa con barras laterales y las fotos 2 y 3 se recortan; unificar el tratamiento.
- [ ] Tamaños desbalanceados y hueco bajo las fotos 2 y 3.

Pestaña Historial:
- [x] Se muestran códigos internos (`DESACTIVACION_ADMIN`, `CREACION_SINCRONIZACION`); usar texto legible.
- [ ] Sin motivo ni detalle del cambio: no se sabe por qué un registro está inactivo.

### 1.7 No cubierto
- Datos reales del recolector de `Develop` (no tiene fichas), captura móvil con sesión, formulario completo con sesión.
- No se abrieron: «Editar fotos», «Ver firma de la encuesta», «Ver encuesta guardada», «Visibilidad en el mapa».

## 2. Seguridad — acceso y autenticación

### 2.1 Lo comprobado y correcto
- Inyección SQL en el acceso: no posible. Cadenas como `' OR 1=1--` y `'; DROP TABLE usuarios;--` dieron 401 (no 500). Todas las consultas usan valores enlazados (`$1`, `$2`…).
- Contraseñas con bcrypt; claves generadas con 24 bytes aleatorios.
- JWT: valida algoritmo y expiración; cada petición consulta la cuenta y compara `session_version`, así que desactivar o resetear invalida la sesión.
- Permisos por rol en cada ruta; `/admin` exige administrador.
- Topes de tamaño de cuerpo y rechazo de campos desconocidos en cuentas.
- En producción el API no arranca con secretos débiles; el flag de encuesta de pruebas solo funciona en `Develop`.
- Archivos privados con URL firmadas (HMAC) y vencimiento.
- Sin XSS evidente en el mapa: los marcadores se construyen con nodos DOM.
- Secretos de producción distintos de los de `Develop`.

### 2.2 Hallazgos
Alta:
- [~] Sin cierre de sesión para el recolector y token en `localStorage` (12 h). Ver 1.1.
- [x] Límite de intentos de acceso permisivo: por IP, 25/s con ráfaga de 60 (~1.500/min), sin bloqueo por cuenta. Además `middleware.RealIP` toma la IP de cabeceras que el cliente puede enviar y nginx reenvía `X-Forwarded-For` tal cual: posible evasión. **No verificado**: la prueba solo alcanzó 21 peticiones/s, por debajo del límite.

Media:
- [~] No hay cambio de contraseña del propio usuario ni cambio obligatorio al primer ingreso; el administrador ve la clave inicial.
- [x] Faltan `Strict-Transport-Security` y `Content-Security-Policy`; `X-Frame-Options` llega duplicado con valores distintos (`DENY` del API, `SAMEORIGIN` de nginx).
- [x] Posible enumeración de correos por tiempo de respuesta (no se calcula bcrypt si el correo no existe). No verificado.

Baja:
- [x] El login no valida formato ni longitud de entrada (el backend ya lo hace en cuentas de recolector).
- [ ] Sin revisar a fondo: límites y validación del texto libre de las fichas.

## 3. Infraestructura (Railway)

- Entornos: `production` (rama `main`), `Develop` (rama `develop`), `staging` (rama `staging`, base de datos y volúmenes propios).
- [ ] Producción no tiene backups de Postgres: el plan es Hobby y los backups programados son de Pro. Hacer un `pg_dump` manual antes de los cambios (pendiente; la base solo es accesible por la red interna de Railway).
- [x] Producción no tiene la rama fijada de forma explícita; sigue la rama por defecto del repositorio (`main`). Fijarla en el dashboard.
- [ ] `staging`: la web copiada tiene `VITE_ACTOR_SURVEY_TEST=true`, pero el API solo acepta el modo de pruebas si el entorno se llama `develop`, `development` o `test`. Decidir: añadir `staging` a la lista o quitar la variable.
- Hecho en `staging`: secretos propios (`JWT_SECRET`, `FILE_SIGNING_SECRET`) y `CORS_ALLOWED_ORIGINS` con su propio dominio.

## 4. Orden sugerido
1. Menú de cuenta con cierre de sesión (1.1 y 2.2 alta).
2. Límite de intentos serio: por cuenta y por IP, con la IP leída solo de la cabecera confiable de Railway.
3. Cambio de contraseña del propio usuario.
4. Cabeceras de seguridad.
5. Validación de entrada en el login y revisión del texto libre.
6. Decisión sobre `staging` y el modo de pruebas.
7. Detalle de ficha (1.6) y resto de ajustes visuales.
8. `pg_dump` manual de producción antes de empezar a cambiar código.
