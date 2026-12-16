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

### Todo cambio lleva motivo y fuente
Un changeset exige un `motivo` (el porqué, en una frase) y, cuando sale de un documento, su `fuente`: el archivo importado, registrado con su hash. El `origen` es una etiqueta libre (el asunto de un correo, un ticket). No hay cambios sin explicación.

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

### Las descripciones y las fuentes conservan el texto original
La `descripcion` de un nodo extraído de un documento conserva el texto original, y `fuentes` dice de qué parte salió (`ref`) y con qué cita. El visor muestra la descripción al pasar el mouse sobre los ítems afectados de una pregunta, para que quien responde vea la fuente sin buscarla. Cuando dos ítems del documento son el mismo requerimiento, queda un solo nodo con una referencia por cada ítem.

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
Propuestas, preguntas, triage y decisiones se guardan en filas append-only, no en JSON. El JSON que entrega el agente se ingiere y se archiva como evidencia, registrado en `fuentes` con su hash. El diff entre versiones de una propuesta se hace en la base.
**Por qué:** lo que hay que consultar, cruzar o auditar debe estar en filas. Mantener la deliberación en archivos obligaba a parsear texto (por ejemplo, las decisiones pegadas al motivo del changeset).
**Alcance:** ver `Modelo de datos.md` y `Plan de refactor del backend.md`.

### Las decisiones se enlazan, no se copian (10-nov-2026)
Al aplicar una propuesta, las decisiones del admin que incorpora quedan en `decisiones_incorporadas`, que apunta a su anotación. El `motivo` del changeset es solo la frase humana. El historial, la CLI y los informes leen esas filas; nada reconstruye datos desde un texto.
**Por qué:** el visor tenía un parser para volver a separar lo que se había pegado al motivo; era frágil y era justo el código que la regla 1 prohíbe.

### Regla de dónde va cada dato (10-nov-2026)
Base: lo que se consulta o audita. JSON: formato de intercambio. Archivos: evidencia (`imports/`) o resultado (`exports/`).

### Atributos por proyecto (10-nov-2026)
Los datos propios de un proyecto (la clasificación y el puntaje de un ítem del anexo, por ejemplo) son atributos de clave y valor en el nodo, versionados, y no columnas fijas ni texto en etiquetas.
**Por qué:** cada proyecto tiene los suyos, y las plantillas necesitan filtrarlos y sumarlos.

### No se escribe código para sostener legacy (10-nov-2026)
Regla 1 de `AGENTS.md`: nada de migraciones, compatibilidad con formatos viejos, alias ni parsers de formatos abandonados. Lo que cambia se cambia por completo y los datos viejos se regeneran desde su fuente.
**Por qué:** el proyecto es joven, con pocos datos reales; el código de compatibilidad cuesta más de lo que protege y nunca se borra.

### Los datos viejos se regeneran, no se convierten (10-nov-2026)
Al cambiar el esquema se rehízo SGM repitiendo sus dos pasadas con las mismas decisiones del admin, y las demos repitiendo sus changesets. Se hizo con un script de un solo uso que no se versiona.
**Por qué:** regla 1 de `AGENTS.md`. El script fue la forma de regenerar; el código de la aplicación no sabe nada de los formatos anteriores.

### El material se normaliza a Markdown y el agente solo lee eso (11-nov-2026)
`req normalizar` pasa el original (PDF, Word, Markdown, texto, subtítulos, correo, HTML) a Markdown con una herramienta **determinista**: el mismo archivo con la misma versión da el mismo Markdown, byte a byte. No cambia el contenido: solo agrega estructura (títulos, listas, tablas) y quita lo que el propio formato declara como no-contenido (los pies de página que un PDF marca como artefactos). El original no se toca y el normalizado queda en `imports/normalizados/`, registrado en `fuentes` con su hash, la versión de la herramienta y el original del que sale.
- **Un bloque por línea**, separados por una línea en blanco: una línea es la unidad que se puede citar por su número. Las filas de una tabla van seguidas.
- **PDF:** un lector propio sin dependencias (objetos, fuentes con su tabla de caracteres, posiciones). Las tablas salen de los bordes dibujados (columnas y filas); sin líneas entre filas, una fila empieza donde la primera columna tiene texto; sin bordes, por alineación. Una tabla que sigue en otra página es una sola. Un PDF escaneado o cifrado se rechaza: el OCR no es determinista.
- **Comprobado con el anexo de SGM:** 8 páginas, 124 requerimientos (110 indispensables y 14 deseables de 10 puntos), el total 140 y las filas del pie, tal como están en el documento.
**Por qué:** así toda cita se puede verificar contra un texto estable, para cualquier formato, y el agente no trabaja sobre binarios ni transcribe: señala líneas y el sistema copia el texto literal.

### Los textos largos son una ficha de campos fijos (10-nov-2026)
Un changeset (y una propuesta) lleva un `motivo` de una línea (hasta 140 caracteres) y una `nota` con `resumen` (hasta 400), `criterios` y `pendientes` (una frase de hasta 300 por elemento). El `contexto` de una pregunta, la `razon` al eliminar y la nota de un triage son una frase de hasta 200. Si se pasan, el changeset se rechaza con un mensaje que dice dónde mover el resto. Los límites están en `src/dominio/limites.ts`.
**Por qué:** un motivo de varios cientos de caracteres mezclaba el titular, decisiones de criterio, un dato calculable («140 puntos») y un resumen del trabajo. Cada cosa tiene ahora su lugar, y las cifras que el sistema calcula no se escriben a mano.

### Las partes de un archivo que se nombran son enlaces (10-nov-2026)
Cuando un texto nombra una parte de un documento por su referencia («13.20», «10.9»), el visor la muestra como un enlace que, al pasar el mouse o enfocarlo, enseña el texto original (la cita de `fuentes`) y el archivo, y al hacer clic lleva al requerimiento que la cita. Los informes en Markdown y HTML la llevan como `[13.20](#ref-13.20 "texto original")`. Solo se enlazan las referencias que algún nodo vivo cita; un número con puntos que no lo es queda como texto.
**Por qué:** quien lee una pregunta o una decisión no debe tener que abrir el PDF para saber qué dice «13.20».

### Una sola versión del esquema (10-nov-2026)
La base se crea con un único esquema (`src/datos/esquema.ts`, `PRAGMA user_version`). Una base con otro esquema se rechaza con el mensaje de regenerarla desde sus fuentes; no hay migraciones.
**Por qué:** regla 1 de `AGENTS.md`. Al cambiar el modelo se regeneraron SGM y las demos pasando por el flujo nuevo.

### Los informes salen de plantillas sobre un modelo de datos (10-nov-2026)
Cada informe se arma como un modelo JSON desde la base (`src/servicios/informes.ts`) y una plantilla Markdown lo presenta. Hay cinco: cambios, alcance firmado, especificación, trazabilidad y propuesta. El CSV es un volcado y no pasa por plantilla. Las plantillas se buscan en `<proyecto>/plantillas/`, luego en `<workspace>/plantillas/` y, si no están, la incluida.
- **Motor propio y mínimo** (variables, listas y condicionales, sin lógica), sin dependencias en ejecución. Las decisiones se toman al armar el modelo, no en la plantilla.
- **PDF con el Edge o el Chrome del computador**, en modo sin interfaz (`--headless --print-to-pdf`, con un perfil temporal). Se puede elegir otro con `REQ_NAVEGADOR`. Sin navegador se avisa y el HTML, con estilos de impresión, se imprime desde cualquiera.
**Por qué:** cambiar el aspecto de un informe no debe tocar el núcleo, y el mismo modelo sirve para Markdown, HTML y PDF.

### Capas del backend (10-nov-2026)
`dominio` (puro) ← `datos` ← `servicios` ← `interfaces`, con `workspace`, `plantillas` y `contrato` al lado. Un test comprueba qué capa puede importar a cuál. Las interfaces (CLI y HTTP) usan solo la fachada `Proyecto` y no tocan la base. El visor importa los tipos del servidor solo desde `src/contrato`.

---

## Conocimiento del proyecto SGM (Hospital Ancud)

- La licitación es la ID N° 2048-86-LP26 (software de gestión de mantenimiento). El anexo técnico está en `imports/documentos/2026-11-07-anexo-tecnico.pdf`.
- La clasificación de los ítems 13.32 a 13.37 (Indispensables) y 13.38 (Deseable) se resolvió releyendo el PDF y cuadra con 14 deseables × 10 puntos = 140 puntos del total.
- Segunda pasada (10-nov-2026): el admin decidió que 11.3 y 13.19 son el mismo requisito (se deja 13.19), que 13.20 y 13.21 se funden con 10.9 y 10.10, que 13.23 y 12.10 son el mismo indicador (uno solo, configurable), y que 13.4 y 13.32 son dos entregables distintos (capacitación a usuarios y transferencia al equipo TICS).
- En Q2 el comentario del admin no decía cuál de los dos ítems se mantenía; se interpretó que se mantienen 10.9 y 10.10.
- SGM se regeneró con el esquema nuevo (10-nov-2026): un changeset con 140 nodos, cada uno con `clasificacion` y, en los 14 deseables, `puntaje` 10. Los totales salen de los datos: 106 indispensables y 14 deseables, 140 puntos. El proyecto declara esos dos atributos en su `proyecto.json`.
- Los nodos fusionados por decisión del admin (10.9 con 13.20, 10.10 con 13.21, 12.10 con 13.23, 13.19 con 11.3) llevan una referencia por cada ítem del anexo en `fuentes`.
- SGM y las demos se regeneraron con el esquema 4 (16-dic-2026). En SGM, cada ítem es una referencia a su fila del anexo normalizado (celda 2, la descripción) y la cita es el texto literal, no la transcripción anterior. Las preguntas y la nota nombran los ítems como referencias. Se repitieron las mismas decisiones del admin.

## El JSON define las referencias; el sistema copia el texto (2026-11-10)

- El agente trabaja solo sobre el Markdown normalizado y cita por número de línea: `referencias: {alias: {lineas:[desde,hasta], celda?, ref?, cita?}}`. El sistema copia el texto literal; si el agente da `cita` y no coincide, es un error. Tope de cita: 1200 caracteres.
- Los nodos citan por alias (`fuentes: ["10.9"]`) y los textos aceptan tramos `["…", {"ref": alias}]`. Por dentro se guardan con la marca `⟦id⟧`; la API entrega esas marcas y la lista `referencias`, así que el visor no reconoce referencias con regex.
- Esquema 4: tablas `referencias` y `propuesta_referencias` (append-only). `req formato` imprime el contrato vivo (JSON Schema y ejemplo) generado desde las constantes del validador.
- **Por qué:** una sola regla en vez de dos regex duplicadas, y la cita siempre es el texto real del documento, no lo que el LLM recuerda.
