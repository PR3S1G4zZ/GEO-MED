# Demo del recorrido piloto (Anexo B): preguntas abiertas para validar con el líder

La pantalla `Evaluación del recorrido piloto` es una **demostración interactiva del Anexo B** (`Demo: usa solo datos y firmas ficticios`). Todas sus respuestas, casillas y firma simulada viven únicamente en memoria de React y se descartan al salir o al pulsar `Restablecer demo`. No está conectada a API, `IndexedDB`, `localStorage` ni a la cola offline, **no aplica a cada punto del inventario** y **no bloquea el guardado ni la sincronización de la ficha única A + C**.

No debe utilizarse para recolectar información ni firmas de participantes reales hasta validar con el líder las decisiones jurídicas y operativas siguientes.

## Decisiones clave para validar con el líder

1. **Quién responde la encuesta (cada participante vs. representante de grupo):**
   - La demo no fuerza todavía elegir entre respuesta individual o grupal y deja el alias ficticio como opcional.
   - **Por definir:** En campo real, ¿responde una encuesta cada participante individual del recorrido piloto, un representante por grupo/organización, o coexistirán ambas modalidades?

2. **Quién firma y con qué texto y alcance jurídico (tratamiento de datos e imagen):**
   - La demo incluye dos casillas sin premarcar (`Autorización de tratamiento de datos de prueba (demo)` y `Autorización simulada de uso de imagen (solo prueba, opcional)`) más un panel de firma interactiva solo en memoria.
   - **Por definir:** ¿Quién debe firmar en la operación real (participante, acudiente/representante, facilitador)? ¿Cuál es el texto jurídico aprobado de autorización de tratamiento de datos personales (Ley 1581) y de uso de imagen, su versión, vigencia, alcance y mecanismo de revocación o archivo?

3. **Opción por grupo o por participante individual:**
   - **Por definir:** Si se habilita la evaluación por grupo, ¿el formulario deberá pedir nombre/tipo de grupo, tamaño del grupo o rol del representante, y cómo se contabilizará cada respuesta en los reportes del piloto frente a respuestas individuales?

4. **Cómo se utiliza el promedio de las ocho dimensiones frente a la valoración global y recomendación:**
   - La demo separa explícitamente el **Promedio de las ocho dimensiones** (`Organización`, `Guianza y narrativa`, `Itinerario y tiempos`, `Experiencias`, `Accesibilidad e inclusión`, `Seguridad`, `Sostenibilidad` y `Servicios`, con alerta de ajuste cuando el promedio completo es `< 4,0`) de las escalas independientes **Valoración global del recorrido (1 a 5)** y **Probabilidad de recomendar la ruta (1 a 5)**.
   - **Por definir:** ¿Cómo se ponderan o interpretan ambos indicadores en la toma de decisiones del piloto? ¿Una valoración global `< 4,0` o una recomendación baja disparan plan de ajuste aunque el promedio de las 8 dimensiones sea `>= 4,0` (y viceversa)?

## Otras definiciones operativas pendientes

5. **Contexto y catálogos (`Recorrido piloto`, `Tipo de actor` y `Procedencia`):**
   - La demo usa las líneas `Ruta Deporte`, `Santa Elena · Cultura`, `Santa Elena · Social` y `Santa Elena · Deporte`, y los tipos de actor del Anexo B (`Operador`, `Prestador`, `Institución`, `Medio`, `Comunidad`, `Otro`).
   - **Por definir:** ¿Qué nivel de detalle tendrá `Procedencia` en campo (comuna/corregimiento, ciudad/país, entidad) sin capturar datos sensibles innecesarios?

6. **Preguntas abiertas y protección de datos personales:**
   - Se incluyen `¿Qué fue lo mejor del recorrido?`, `¿Qué mejoraría?` y `Sugerencias` (opcionales, hasta 1000 caracteres en la demo).
   - **Por definir:** ¿Qué lineamiento evita registrar nombres propios, teléfonos o identificadores en texto libre cuando la evaluación sea anónima?

7. **Persistencia offline y sincronización futura:**
   - La demo descarta todo al salir y realiza cero peticiones HTTP o escrituras locales.
   - **Por definir:** Cuando el Anexo B pase a fase operativa, ¿requerirá almacenamiento temporal offline cifrado o en `IndexedDB`, flujo propio de sincronización independiente de A + C y ventana de retención?

## Alcance visible en la demo actual

- Etiqueta visible permanente: **`Demo: usa solo datos y firmas ficticios`**.
- Contexto con `Recorrido piloto`, `Tipo de actor`, `Procedencia ficticia` y `Nombre o alias ficticio` (opcional).
- Ocho dimensiones reales del Anexo B (escala 1–5) con descripción oficial y promedio separado del umbral `< 4,0`.
- Escalas separadas 1–5 para **Valoración global del recorrido** y **Probabilidad de recomendar la ruta**, más tres preguntas abiertas.
- Casillas sin premarcar de datos e imagen simuladas y firma manuscrita interactiva en memoria con botón **`Borrar firma`**.
