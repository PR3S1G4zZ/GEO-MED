# Roles y evidencia de campo

| Acción | Recolector | Administrador |
| --- | --- | --- |
| Crear fichas y guardar fotos/GPS | Sí, con su sesión | Puede hacerlo con su propia identidad; no suplanta al recolector |
| Borradores y fichas del equipo | Retoma sus borradores y edita sus propios registros conforme a permisos | Revisa fichas del equipo y corrige datos con trazabilidad |
| Clasificar estado, auditar y exportar | No | Sí, dentro de su función institucional |
| Firma del encuestado | Captura la del actor únicamente con autorización; no firma por él | Revisa evidencia autorizada; no la reemplaza ni firma por el actor |
| Crear o revocar usuarios desde el panel | No | Recomendado: alta institucional de recolectores, revocación y registro de cada cambio. No está implementado en este cambio |

El total de **Anexo C (0–100)** pertenece a la ficha de inventario. **Encuesta del actor (1–5)** es una evaluación distinta, y su evidencia no se expone en listados ni en exportaciones generales. Las firmas históricas ya disponibles requieren un clic en el detalle autenticado del Admin. No confundir «Sin evaluación» con 0 en el Anexo C.

«Diligenciado por» se toma de la sesión en fichas nuevas y conserva el autor original al editar las existentes. No es el nombre del actor que responde y no es un campo editable.

La plantilla del paso 10 es un ejemplo no vigente. El modo sintético en Develop requiere la aceptación de prueba antes de habilitar el recuadro de firma; retirarla borra el trazo. En Producción el ejemplo no se puede aceptar ni firmar hasta disponer de autorización institucional y habilitación real. La ficha de inventario se mantiene disponible.


## Reglas confirmadas para el piloto (17 de diciembre de 2026; pendientes de implementación)

- **Recolector:** crea fichas y puede retomar un borrador que aún no se ha guardado como definitivo. Después del guardado definitivo solo tiene lectura de la ficha y de la encuesta que esté autorizado a consultar. Verificar la regla de solo lectura tanto en la interfaz como en la API y en las operaciones de fotos.
- **Administrador:** corrige fichas guardadas y conserva el autor original y la trazabilidad. No se debe cambiar una firma ni reescribir una respuesta firmada silenciosamente.
- **Encuesta del actor:** se requiere conservar el número completo separado del tipo de documento. Se mantiene privado y fuera del mapa y de las exportaciones generales. Los documentos y firmas reales siguen deshabilitados por ahora.
- **ArcGIS:** no bloquea el inicio de la recolección. Importar posteriormente a la cuenta institucional en una fase separada, conservando los identificadores y las coordenadas originales.

### Pendientes antes de habilitar datos reales

- Confirmar los textos institucionales de autorización, incluidos los derechos de imagen; definir qué debe pasar cuando la persona no autoriza.
- Confirmar el punto 3 de la consulta con el equipo, el acceso al documento y la firma, y las reglas de conservación.
- **Propuesta de gestión de usuarios:** desde el panel, un administrador puede crear, editar y desactivar cuentas de recolector y solicitar restablecimiento de acceso. Conservar la autoría histórica, auditar los cambios y reservar el alta de otros administradores hasta confirmar esa regla. No implementado ni activado.
