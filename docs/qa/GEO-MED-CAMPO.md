# Verificación de campo de GEO-MED

Usar solo datos ficticios y una instancia de pruebas. No cargar documentos, fotos personales ni firmas reales. Instalar la PWA desde el navegador de un teléfono y abrirla como recolector con conexión.

1. Buscar un establecimiento y seleccionarlo. A 390 px el pin y la ficha deben corresponder; el botón Registrar no debe tapar la ficha. Revisar el mismo establecimiento en escritorio y abrir Capas y Leyenda.
2. Abrir un registro nuevo. Verificar que los bloques sean Establecimiento, Foto y ubicación, y Autorización y firma; comprobar permiso GPS denegado y recuperación.
3. Desconectar la red. En el escenario Santa Elena, completar con una foto y una firma de muestra. El mapa base puede estar parcial o ausente; eso no debe bloquear la captura. Sin barrio urbano oficial, no inventar uno.
4. Guardar. Debe distinguirse un borrador de un registro pendiente de sincronizar. Cerrar la PWA, reabrirla sin red y encontrar el registro en Mis registros.
5. Restaurar la conexión y abrir la PWA con sesión activa. Verificar estado Sincronizado, un solo código asignado y una sola fila aunque se reintente.
6. Comprobar que no se exponen responsable, consentimiento ni firma en la vista pública. Entrar como Admin y verificar la evidencia en el detalle correspondiente. No asumir que una captura implica aprobación.

La prueba en Chromium con API de memoria no certifica el comportamiento en iOS/Android ni contra PostGIS.
