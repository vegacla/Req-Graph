# Req-Graph — Conocimiento del proyecto

Aquí se guardan las **reglas de negocio** de la aplicación y las **decisiones de diseño** con su porqué, para no tener que redescubrirlas. No repite el brief ni el código: registra lo que no se ve leyéndolos.

## Cómo se usa

Cada entrada lleva la fecha, la regla o decisión, y el motivo. Si una entrada deja de ser cierta, no se borra: se marca como **reemplazada** y se enlaza a la que la sustituye.

Entrada nueva:

```
### Título corto (fecha)
Qué se decidió o qué regla rige.
**Por qué:** el motivo.
**Alcance:** a qué afecta, si no es obvio.
```

---

## Reglas de negocio

### El historial es inmutable
Nada se borra ni se modifica: crear, editar, mover, eliminar y restaurar son eventos nuevos. Eliminar un nodo conserva su historia y se puede restaurar. Lo garantizan triggers de la base, no solo convenciones.
**Por qué:** el valor del producto es no perder nunca el porqué de un requerimiento.

### La identidad de un nodo no cambia
El ID de un nodo es estable. Título, descripción, padre, tipo y estado son versiones que se acumulan. Mover un nodo no lo recrea: un nodo que se elimina y se vuelve a crear pierde su historia.
**Por qué:** la trazabilidad depende de que el ID siga al requerimiento.

### Todo cambio lleva motivo y origen
Un changeset exige un `motivo` (el porqué, en una frase) y un `origen` (la reunión, el correo o el documento). No hay cambios sin explicación.

### Solo las decisiones llegan al grafo
Los comentarios aclaran y las respuestas del cliente informan, pero únicamente la **decisión del admin** se incorpora al grafo, en la siguiente pasada del agente. Una respuesta del cliente nunca es una decisión: el admin debe confirmarla.
**Por qué:** el cliente puede equivocarse o estar fuera de contexto comercial, y el alcance es responsabilidad del admin.

### Roles y qué ve cada uno
- `admin`: revisa propuestas, decide, dirige preguntas al cliente, aprueba y gestiona usuarios.
- `cliente`: ve solo los proyectos que se le asignen y, dentro de ellos, únicamente las preguntas que el admin le dirija. No ve las propuestas completas ni los comentarios internos.
- La CLI es acceso local de confianza y actúa como admin.
- El visor solo escribe respuestas, decisiones y comentarios; el grafo cambia únicamente por la CLI.

### Ciclo de una propuesta
Estados guardados: `pendiente`, `aplicada`, `rechazada`, `reemplazada`. Mientras está pendiente tiene una **fase** que se calcula y no se guarda:
- `esperando-respuesta`: quedan preguntas sin decidir. Le toca a una persona.
- `revisar`: hay decisiones que el agente aún no incorporó. Le toca al agente.
- `lista`: sin preguntas pendientes. Le toca al admin aprobar o rechazar.

Una nueva pasada se crea con `--reemplaza`. El comando rechaza una propuesta nueva que omita preguntas abiertas o repita preguntas ya decididas. `aplicar` se bloquea si hay preguntas sin resolver o decisiones sin incorporar (solo `--forzar` lo salta, y solo a pedido expreso del usuario).
**Por qué:** así el agente no pierde preguntas ni vuelve a preguntar lo ya decidido.

### Avisos de parecido y triage
El detector de duplicados compara títulos, no significado, e incluye los nodos eliminados (el cliente a veces vuelve a pedir lo que ya se descartó). **El agente decide** cada aviso:
- `distintos`: no es un duplicado; se oculta de la vista (el admin puede verlo).
- `solape`: parece repetido de verdad; se muestra y normalmente lleva una pregunta. Mientras no se resuelva, los nodos quedan separados y el segundo con la etiqueta `pendiente-confirmar`.

Si quedan avisos sin clasificar, la propuesta no se guarda. Al reemplazar una propuesta se conserva el triage ya hecho.

### Qué va en `clienteSugerido`
Solo las preguntas de hechos o preferencias del negocio que el cliente conoce (cómo opera su proceso, qué significa un término, qué formato usan). Las decisiones técnicas, de alcance, de precio, de estimación o de estrategia no se sugieren al cliente. Es solo una sugerencia: el admin decide a quién dirigirla.

### Las descripciones conservan la cita textual
La `descripcion` de un nodo extraído de un documento incluye el texto original. El visor lo muestra al pasar el mouse sobre los ítems afectados de una pregunta, para que quien responde vea la fuente sin buscarla.

### Lo ambiguo no se resuelve en silencio
Cuando algo es ambiguo, el agente deja una pregunta; no lo esconde en una etiqueta ni elige por su cuenta. Si el material nuevo contradice un requerimiento existente, se edita explicando el cambio en el motivo, sin sobrescribir en silencio.

### Un workspace por equipo; una base por proyecto
`workspace/clientes/<cliente>/<proyecto>/` con su `req-graph.db`, `imports/` y `exports/`. El workspace se versiona en git, así que **el repositorio debe ser privado**. Las credenciales nunca van en el workspace: viven en `workspace/.req/`, ignorada por git.

---

## Decisiones de diseño

### Uso local y solo CLI para escribir (7-nov-2026)
El agente escribe únicamente por la CLI `req`. El servidor MCP queda descartado, y tampoco habrá API de escritura del grafo.
**Por qué:** una sola vía de escritura con dry-run y errores accionables es más segura y simple.

### Preparado para abrirse (9-nov-2026)
Se abre el visor a otras personas, con roles `admin` y `cliente`, usuarios con hash argon2id, sesiones y CSRF. El servidor escucha solo en `127.0.0.1`; para exponerlo se exige HTTPS mediante un proxy (Caddy o cloudflared).

### Visor en Vue 3 con Vite+ (fusionado el 10-nov-2026)
- Los componentes no llevan estilos (`<style>`, `style=` ni `:style`); todo el aspecto sale de design tokens con tema claro, oscuro y automático.
- Sin Pinia: composables con `reactive`. Sin Playwright: el recorrido completo se cubre con la lista de paridad revisada a mano.
- CSP estricta, sin `'unsafe-inline'`: por eso el script de tema y el de la raíz son archivos externos.
- Un `<dialog>` nativo para confirmaciones, y toasts propios en lugar de `alert()`.
- Todo es `devDependency`: el servidor solo sirve `web/ui/dist/` y en ejecución no hay dependencias.
- `typescript` se mantiene en 5.9 porque `vue-tsc` no funciona con TypeScript 7.
**Por qué:** ver `Plan de migración del visor a Vue.md`.

### Distribución de la cabecera y los paneles (10-nov-2026)
La barra del panel principal lleva el selector Árbol/Grafo en el lugar del título, el resumen y el indicador en vivo a su derecha, y el tamaño de letra al final. La sesión y el tema están en el menú del engranaje de la cabecera.

### La deliberación pasa a la base (10-nov-2026)
Propuestas, preguntas, triage y decisiones se guardan en filas append-only, no en JSON. El JSON que entrega el agente se ingiere y se archiva como evidencia. El diff entre versiones de una propuesta se hace en la base.
**Por qué:** lo que hay que consultar, cruzar o auditar debe estar en filas. Mantener la deliberación en archivos obligaba a parsear texto (por ejemplo, las decisiones pegadas al motivo del changeset).
**Alcance:** ver `Modelo de datos.md` y `Plan de refactor del backend.md`.

### Regla de dónde va cada dato (10-nov-2026)
Base: lo que se consulta o audita. JSON: formato de intercambio. Archivos: evidencia (`imports/`) o resultado (`exports/`).

### Atributos por proyecto (10-nov-2026)
Los datos propios de un proyecto (la clasificación y el puntaje de un ítem del anexo, por ejemplo) son atributos de clave y valor en el nodo, versionados, y no columnas fijas ni texto en etiquetas.
**Por qué:** cada proyecto tiene los suyos, y las plantillas necesitan filtrarlos y sumarlos.

### Sin conversión de datos al modelo nuevo (10-nov-2026)
La base v1 se actualiza sola al abrirla (la v2 solo agrega tablas y columnas opcionales), pero no se convierten sus datos al modelo nuevo; se rehace la extracción de SGM y se recrean las demos.
**Por qué:** solo hay un changeset real; escribir una conversión no compensa. Actualizar el esquema, en cambio, no cuesta nada y no rompe lo existente.

### Los informes incluyen PDF (10-nov-2026)
Se generan desde plantillas sobre un modelo de datos estable. Cómo se produce el PDF sin agregar dependencias en ejecución está abierto en `Modelo de datos.md`.

---

## Conocimiento del proyecto SGM (Hospital Ancud)

- La licitación es la ID N° 2048-86-LP26 (software de gestión de mantenimiento). El anexo técnico está en `imports/documentos/2026-11-07-anexo-tecnico.pdf`.
- La clasificación de los ítems 13.32 a 13.37 (Indispensables) y 13.38 (Deseable) se resolvió releyendo el PDF y cuadra con 14 deseables × 10 puntos = 140 puntos del total.
- Segunda pasada (10-nov-2026): el admin decidió que 11.3 y 13.19 son el mismo requisito (se deja 13.19), que 13.20 y 13.21 se funden con 10.9 y 10.10, que 13.23 y 12.10 son el mismo indicador (uno solo, configurable), y que 13.4 y 13.32 son dos entregables distintos (capacitación a usuarios y transferencia al equipo TICS).
- En Q2 el comentario del admin no decía cuál de los dos ítems se mantenía; se interpretó que se mantienen 10.9 y 10.10.
- Esa propuesta se aplicó como el changeset 1 con 140 nodos. Va a repetirse con el formato versión 2.
