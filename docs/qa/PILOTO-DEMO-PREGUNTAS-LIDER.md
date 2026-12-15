# Demo del recorrido piloto: preguntas pendientes para líder

La pantalla `Evaluación del recorrido piloto` es una demostración sintética. Sus respuestas solo viven en memoria y se descartan al salir. No está conectada a API, IndexedDB, la cola offline ni al formulario de caracterización. No se debe usar con participantes reales hasta resolver estas preguntas.

## Decisiones requeridas

1. **Líneas del recorrido:** ¿Las opciones son cuatro categorías independientes (`Deporte`, `Santa Elena · Cultura`, `Santa Elena · Social`, `Santa Elena · Deporte`), o deben representarse como territorio y actividad en dos campos separados?
2. **Dimensiones:** ¿Cuáles son los nombres y definiciones oficiales de las ocho dimensiones? ¿Aplican igual a todas las líneas del recorrido?
3. **Escala:** ¿Qué significan 1, 2, 3, 4 y 5? ¿Se permite “no aplica” o una respuesta sin calificación? ¿El promedio excluye respuestas omitidas o exige las ocho?
4. **Revisión:** La demo marca revisión cuando el promedio completo es estrictamente menor que 4. ¿Ese umbral y el paso de revisión son los acordados? ¿Quién revisa y cómo se resuelve el resultado?
5. **Actor y nombre:** ¿Qué opciones oficiales integran “tipo de actor”? La demo usa categorías provisionales. Como el alcance excluye identificación real, ¿se debe omitir el nombre o aceptar únicamente un alias? No se deben capturar documento, teléfono, correo ni otro identificador.
6. **Comentarios y sugerencias:** ¿Qué límites de longitud y contenido se requieren? ¿Deben ser opcionales? ¿Qué regla evita incluir nombres u otros datos personales en texto libre?
7. **Participación:** ¿Cuáles son las reglas, criterios de inclusión, forma de invitar, retiro voluntario y tratamiento de respuestas? La etiqueta visible advierte que estas reglas siguen por confirmar.
8. **Operación fuera de línea y almacenamiento:** La demo descarta todo al salir. ¿La versión de campo deberá guardar borradores localmente? Si sí, ¿por cuánto tiempo, con qué controles y cómo se sincronizan o eliminan?
9. **Fotos, firma y consentimiento:** Están intencionalmente fuera de esta demo. ¿Se necesitarán en una fase operativa? Si se aprueban, ¿qué base, aviso, acceso, retención y proceso jurídico los rige?

## Supuestos visibles de la demo

- Los nombres de las dimensiones y las categorías de actor son marcadores provisionales, no un instrumento aprobado.
- Se pueden escribir comentarios y sugerencias ficticios; no se transmiten ni quedan guardados.
- El promedio parcial es informativo; el botón de revisión solo se habilita al responder las ocho dimensiones y completar línea, alias y tipo de actor.
- La revisión se señala únicamente cuando el promedio de las ocho respuestas es `< 4`.
