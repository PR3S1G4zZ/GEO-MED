# Salida a producción: encuesta del actor del punto

La encuesta es el paso 10 de una ficha nueva o de un borrador, no parte de «Fotos y cierre». Una ficha histórica sigue editable con sus nueve bloques, sin exigir una nueva encuesta. La etiqueta de campo será «Número de documento», sin ejemplo ni valor prellenado. El tipo y el número de documento son campos distintos; el número es texto para conservar ceros iniciales y admitir pasaportes alfanuméricos.

## Separación de entornos

- Sin modo de pruebas, el paso 10 explica que la encuesta no está habilitada. No muestra campos de identificación, consentimiento ni firma, y no impide guardar la ficha.
- En Develop, `VITE_ACTOR_SURVEY_TEST=true` y `ACTOR_SURVEY_TEST=true` habilitan solo el flujo sintético. No reutilizar esas variables como activación real. La previsualización sin persistencia para pruebas locales se puede compilar con `VITE_ACTOR_SURVEY_PREVIEW=true npm run build` desde `apps/web`.
- No apuntar Producción a la rama de pruebas. Verificar que el código en ejecución, la rama y la migración sean compatibles. Confirmar respaldos recuperables de Postgres y del volumen de evidencias antes de ejecutar migraciones; no cambiar el origen de datos.

## Antes de recoger identificaciones y firmas reales

- Aprobación institucional: texto y versión del aviso/autorización, responsable del tratamiento, finalidad, canal de derechos, necesidad del documento y reglas para quien no autoriza. Confirmar si se admiten menores antes de habilitar estos tipos de documento.
- Privacidad: acceder solo según rol autorizado; excluir identificación y firma de mapa, exportaciones generales y registros técnicos. Definir conservación, acceso y eliminación antes de permitir el almacenamiento de evidencia real; no almacenar identificaciones y firmas reales en borradores locales hasta revisar dispositivos compartidos y el flujo sin conexión.
- Implementar un modo real independiente: validación de tipo y número en cliente y servidor, versión de autorización registrada por el servidor, firma solo dentro de la encuesta, sin frases de prueba. Verificar en PostGIS y en móvil real con datos sintéticos antes de activarlo.
