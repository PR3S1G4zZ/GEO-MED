# Encuesta del actor del punto

1. Quitar la entrada independiente del mapa. En la ficha nueva, después de inventario, priorización y fotos, incluir la encuesta de la persona que atendió al recolector. Mantener la captura anterior intacta para esta primera revisión.
2. Probar el paso integrado con datos y firma ficticios: tipo de actor, identificación, nombre, ocho escalas, valoración, recomendación, autorización, firma y resultado. No persistir ni transmitir este contenido en la vista previa.
3. Antes de activar captura real: confirmar el texto de autorización y acceso; añadir persistencia privada vinculada al ID de la ficha, con migración aditiva y lectura autenticada; validar en el servidor el cierre de fichas nuevas y mantener borradores retomables. No bloquear ni modificar los registros históricos. No exponer identificación, firma ni respuestas en el mapa público o exportaciones públicas.
4. Validar entrada desde el mapa, recorrido móvil, firma, cálculo, conservación de la ficha y ausencia de datos de la encuesta en solicitudes o almacenamiento de la vista previa.

## Prueba integral en Develop
- Activar solo para pruebas: `VITE_ACTOR_SURVEY_TEST=true` durante la compilación web y `ACTOR_SURVEY_TEST=true` en la API. Ambos quedan apagados por defecto. Habilitar primero la API, verificar la migración aditiva y después publicar la web.
- Tipo de actor y tipo de documento son distintos. El número es texto para conservar ceros iniciales y admitir documentos alfanuméricos; la captura de prueba acepta únicamente identificaciones QA, como `QA-001`. Usar nombre y firma inventados.
- Los nuevos puntos capturados desde esta web de pruebas no pueden terminar sin encuesta. Los borradores y la cola de las versiones anteriores siguen siendo compatibles. La encuesta completada en un borrador se conserva; tras la sincronización, la copia local de ese contenido se limpia.
- El servidor calcula el promedio y guarda la encuesta y firma como evidencia separada, no en vistas o exportaciones del punto. No activar para personas reales hasta validar autorización institucional, acceso a evidencia, retención y uso en dispositivos de campo.
