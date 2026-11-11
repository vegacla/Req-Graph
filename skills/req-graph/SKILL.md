---
name: req-graph
description: Mantener el grafo de requerimientos del proyecto (módulos → tareas) con la CLI `req`. Úsala cuando haya que convertir conversaciones, transcripciones, correos o notas con el cliente en requerimientos, actualizarlos, consultar su historial o comparar el alcance contra una baseline.
---

# Grafo de requerimientos con `req`

El proyecto guarda sus requerimientos en un grafo versionado (`req-graph.db`). Los **módulos** agrupan y las **tareas** son las hojas. Nada se borra: cada cambio queda en el historial del nodo, junto con su motivo y su origen.

Ejecuta `req help` y `req help apply` si necesitas la referencia completa.

## Proyectos

Los requerimientos viven en un workspace (la carpeta `workspace/` del repositorio de Req-Graph, o `$REQ_HOME`): `clientes/<cliente>/<proyecto>/`. Un cliente puede tener varios proyectos, y cada uno tiene su propia base, su carpeta `imports/` y su carpeta `exports/`.

- **Antes de cualquier cosa, confirma el proyecto**: `req proyecto` lista los proyectos y marca con `*` el activo. Si el usuario no dijo cuál es y hay duda, pregúntale.
- Elige el proyecto con `-p cliente/proyecto` en cada comando (o solo `-p proyecto` si el nombre es único). No cambies el proyecto activo con `req proyecto usar` salvo que el usuario lo pida.
- Si el proyecto no existe: `req proyecto crear cliente/proyecto --nombre "…" --cliente "…"` (en minúsculas y con guiones).
- Ejecutar `req` dentro de la carpeta de un proyecto lo selecciona automáticamente.

## Material de entrada (imports)

**Lee siempre el material normalizado, nunca el original.** Antes de extraer, normaliza el archivo: `req normalizar ruta/al/original -p cliente/proyecto` deja un Markdown determinista en `imports/normalizados/` (un bloque por línea; las tablas son tablas). Lee ese archivo y cita por número de línea; no abras el PDF ni el Word directamente.


Guarda el material de la fuente en el proyecto antes de armar el changeset, para que la `fuente` apunte a un archivo que siga existiendo (y quede registrado con su hash):

1. `req importar ruta/a/transcripcion.md -p cliente/proyecto` copia el archivo a `imports/transcripciones/` (o `correos/`, `documentos/`; usa `--tipo` si la extensión no basta) y muestra la ruta relativa. Con texto pegado en el chat: `req importar - --nombre reunion-6-nov.md` y el texto por stdin.
2. Usa esa ruta como `fuente` del changeset (p. ej. `imports/transcripciones/2026-11-06-reunion-6-nov.md`). En cada nodo que crees, di de qué parte salió con `fuentes: [{"ref": "10.9", "cita": "texto original"}]`. `origen` queda para una etiqueta libre (el asunto de un correo).
3. Las propuestas viven en la base del proyecto; el JSON que entregues queda archivado en `imports/propuestas/` como evidencia. No los guardes tú.

## Exports

Cuando el usuario pida un entregable, genéralo con `req exportar` (se guarda en `exports/` del proyecto y devuelve la ruta):

- `req exportar informe --desde alcance-v1` → cambios de alcance, con su origen y las decisiones incorporadas, para el cliente.
- `req exportar alcance alcance-v1` → el alcance firmado, lo que creció y los totales de atributos.
- `req exportar spec` → especificación completa con descripciones, criterios, atributos y fuentes.
- `req exportar trazabilidad` → de qué fuente salió cada requerimiento y cuáles no tienen.
- `req exportar propuesta P-0001` → una propuesta con sus preguntas y avisos.
- `req exportar csv` → nodos en CSV (`--deleted` incluye eliminados).
- Agrega `--pdf` para obtener además el HTML y el PDF.
- La forma de los informes la define una plantilla (`--plantilla`); no armes el informe a mano.

## Cómo escribir un changeset: cada texto en su lugar

Un texto largo mezcla cosas que el sistema ya guarda aparte. Cada campo lleva **una frase** y tiene un tope; si te pasas, `req` rechaza el changeset y dice dónde mover el resto.

| Campo | Qué va | Tope |
|---|---|---|
| `motivo` | el titular, en una sola línea | 140 caracteres |
| `nota.resumen` | qué hiciste, en una o dos frases | 400 |
| `nota.criterios` | cómo resolviste lo ambiguo; una frase por elemento | 300 cada uno |
| `nota.pendientes` | lo que queda sin resolver; una frase por elemento | 300 cada uno |
| `contexto` de una pregunta | una frase; los ítems a los que se refiere van en `refs` | 200 |
| `razon` al eliminar | una frase | 200 |
| `nota` de un triage | una frase | 200 |

- **No escribas cifras que el sistema calcula** (cuántos nodos se crearon, puntajes totales): salen de los datos y de los informes.
- **Nombra las partes de un documento por su referencia** («13.20», «10.9»): el visor y los informes las muestran como enlaces con el texto original al pasar el mouse.
- Lo que el documento dice va en `fuentes` (referencia y cita) y en `descripcion`, no en el motivo.

Mal (todo en el motivo):
```json
{"motivo": "Extracción del anexo. La clasificación de los ítems 13.32 a 13.38 se resolvió releyendo el PDF y cuadra con 14 deseables × 10 puntos = 140; los avisos de parecido se clasificaron uno a uno…"}
```
Bien:
```json
{
  "motivo": "Extracción del Anexo Técnico N° 1 (licitación 2048-86-LP26)",
  "nota": {
    "resumen": "Se extrajeron los requerimientos del anexo técnico de calidad.",
    "criterios": ["Clasificación de 13.32 a 13.38 resuelta releyendo el PDF."],
    "pendientes": ["Confirmar con el cliente el alcance del ítem 13.38."]
  }
}
```

## Flujo obligatorio para cambiar requerimientos

1. **Lee antes de escribir.**
   - `req tree` muestra la estructura actual. Usa `--depth 2` si es grande y `--root ID` para un subárbol.
   - `req search "término" --deleted` busca cada requerimiento del material antes de crearlo. Incluye eliminados porque el cliente a veces vuelve a pedir algo que ya se descartó.
   - `req show ID` muestra el detalle de un nodo que vayas a modificar.
2. **Arma un solo changeset** por fuente: una reunión, un correo o un documento.
   - `motivo`: el titular, en una línea de hasta 140 caracteres (el detalle va en `nota`). Por ejemplo: "Reunión 6-nov: cliente agrega retiro en tienda".
   - `fuente`: el archivo del que sale (ruta relativa al proyecto, p. ej. `imports/documentos/anexo.pdf`).
   - `origen`: opcional, una etiqueta libre (el asunto de un correo, un ticket).
3. **Deja el changeset como propuesta** para que una persona lo revise: `req propuesta crear cambios.json` (o por stdin con `-`). Valida con dry-run y, si no hay errores, lo guarda como pendiente (`P-0001`…) sin tocar el grafo. Si hay errores no se guarda: corrígelos (los mensajes indican la op, con índice desde 0).
   - Revisa cada **advertencia de posible duplicado**. Si el nodo ya existe, edítalo en vez de crear otro. Si estaba eliminado, usa `restaurar` y menciónalo al usuario.
   - **Triage obligatorio de los avisos de parecido.** El detector solo compara títulos y no entiende el significado: propone candidatos y **tú decides**. Si quedan avisos sin clasificar, `req propuesta crear` no guarda la propuesta y te lista los pendientes. Para cada aviso agrega a `triage` una entrada `{"nodo":"ID que se crea","otro":"ID al que se parece","veredicto":"distintos|solape","nota":"por qué, en una frase","pregunta":"Q1"}`:
     - `distintos`: no es un duplicado (preventivo frente a correctivo, otro perfil, una vista frente a un reporte, un nombre de módulo que pusiste tú…). Se oculta de la vista; el admin puede verlo con el interruptor del visor o con `--crudo`. La nota debe poder convencer a quien la lea.
     - `solape`: parece el mismo requisito repetido. Se muestra, con tu nota, y normalmente va con una **pregunta** (`"pregunta": "Q1"`) que aclare si se mantiene separado o se fusiona. Mientras no se resuelva, déjalos separados y etiqueta el segundo con `pendiente-confirmar`.
     - No inventes parecidos: no conviertas en pregunta algo que se distingue leyendo el texto del anexo. Al reemplazar una propuesta se conserva el triage ya hecho; solo clasifica lo nuevo.
4. **Muestra el resumen al usuario** (lo imprime `req propuesta crear`) y espera su aprobación. No apliques tú mismo una propuesta salvo que el usuario lo pida o lo apruebe.
5. **Aplica** con `req propuesta aplicar P-0001` (revalida contra el grafo actual) o descarta con `req propuesta rechazar P-0001 --razon "…"`. Informa el número de changeset y los IDs creados.
   - `req propuesta` lista las pendientes y `req propuesta ver P-0001` las revalida. Las personas también las ven en el visor, en el botón "Propuestas".
   - Si el usuario te pide expresamente aplicar sin revisión, usa `req apply` (con `--dry-run` antes).

## Preguntas, estados y nuevas pasadas

Cuando algo sea ambiguo o haya alternativas reales, **no lo resuelvas tú ni lo escondas en una etiqueta**: deja una pregunta en la propuesta. Las personas la resuelven y tú continúas en otra pasada, retomando desde el estado en que quedó.

**1. Al empezar cualquier sesión, mira el estado:** `req pendiente -p cliente/proyecto`. Cada propuesta pendiente está en una fase:
- `revisar`: hay decisiones que aún no incorporaste. **Te toca a ti**: ve al paso 4.
- `esperando-respuesta`: quedan preguntas sin decidir. Le toca a una persona: no hagas nada salvo avisar.
- `lista`: sin preguntas pendientes. Le toca al admin aprobar.

**2. Cómo preguntar.** Agrega `preguntas` al JSON de `req propuesta crear`:
```json
"preguntas": [
  {"texto": "¿El informe 10.1 y el reporte 13.11 son el mismo?",
   "contexto": "Ítems 10.1 y 13.11 del anexo",
   "opciones": [{"texto": "Mantener separados"}, {"texto": "Fusionar"}],
   "refs": ["R-10-1", "R-13-11"],
   "clienteSugerido": true, "motivoCliente": "Es una duda sobre cómo opera el hospital"}
]
```
- Con `opciones` (mínimo 2, ids a, b, c…) la persona elige una. Agrega `"libre": true` si además puede escribir otra cosa. Sin `opciones`, responde con texto.
- **Pon siempre en `refs` los IDs de los ítems afectados** (los de la propuesta o los que ya existen). El visor los nombra bajo la pregunta y, al pasar el mouse, muestra su descripción original, así quien responde ve el texto de la fuente sin buscarlo. Por eso la `descripcion` de cada nodo debe conservar la cita textual.
- Las preguntas se numeran Q1, Q2… Escribe preguntas concretas y que se puedan contestar, no "¿está bien?".
- La propuesta debe ser aplicable aunque las preguntas sigan abiertas: pon en las ops tu mejor interpretación, y márcala con `pendiente-confirmar` si corresponde.

**3. Clasifica quién puede responder (`clienteSugerido`).** Pon `true` solo en preguntas de **hechos o preferencias del negocio** que el cliente conoce: cómo opera su proceso, a qué se refiere un término, qué formato o prioridad usan, si una funcionalidad sigue vigente. Pon `false` (o nada) en decisiones **técnicas, de alcance, de precio, de estimación o de estrategia** y en todo lo que afecte la posición comercial. Explica el porqué en `motivoCliente`. Es solo una sugerencia: el admin decide a quién dirigirla. **Una respuesta del cliente nunca es una decisión**: el admin debe confirmarla.

**4. Nueva pasada (fase `revisar`).**
1. `req propuesta revisar P-0001` (con `--json` trae también el changeset original). Muestra: las **decisiones** a incorporar, los **comentarios** (orientan cómo redactar, no son decisiones), las **respuestas del cliente** (informativas, aún sin decisión) y las preguntas **abiertas**.
2. Arma el changeset corregido. **Solo las decisiones cambian el grafo**: incorpóralas en las ops (descripción, criterios, etiquetas, estado, estructura) y quita `pendiente-confirmar` de lo que ya se resolvió. No conviertas comentarios ni respuestas del cliente en cambios.
3. Incluye en `preguntas` **todas las que siguen abiertas, con el mismo id** (se conservan sus respuestas, comentarios y a quién están dirigidas). **No repitas** las ya decididas: el comando lo rechaza.
4. `req propuesta crear nuevo.json --reemplaza P-0001`. La anterior queda como `reemplazada` y las decisiones incorporadas viajan en el motivo del changeset, así aparecen en el historial de los nodos.

**5. Reglas.**
- Nunca respondas ni decidas una pregunta por tu cuenta (`req propuesta responder` es de las personas).
- `req propuesta aplicar` rechaza propuestas con preguntas abiertas o decisiones sin incorporar. No uses `--forzar` salvo que el usuario lo pida expresamente.
- Si el usuario te dice que ya respondió, vuelve a mirar `req pendiente`.
- Con `--como cliente` los comandos se ejecutan con el rol cliente (para pruebas); en uso normal el cliente responde desde el visor.

## Convenciones de modelado

- **Módulo**: un área funcional o un grupo de tareas relacionadas, como "Pagos", "Catálogo" o "Carrito y checkout". Puede anidarse.
- **Tarea**: una unidad de trabajo concreta y verificable que una persona puede estimar, idealmente de entre medio día y unos pocos días. Si es más grande, conviértela en módulo (`editar` con `"tipo":"modulo"`) y desglósala.
- **Títulos**: frases cortas que digan qué hace el sistema, como "Exportar reporte a Excel", y no "Excel".
- **`criterios`**: condiciones verificables que salgan de la conversación, como cifras, reglas o casos borde. No inventes criterios que el cliente no dijo.
- **`descripcion`**: contexto útil, por ejemplo por qué lo pidió el cliente o qué restricciones hay.
- **`estado`**: es texto libre. Usa `propuesto` (por defecto), `aprobado`, `en-curso`, `hecho` o `descartado-temporal`, salvo que el proyecto use otros.
- **`etiquetas`**: para cortes transversales como `fase-2`, `cliente-pidio`, `riesgo` o `pendiente-confirmar`.
- **`atributos`**: los datos propios del proyecto, con clave y valor (`{"clasificacion": "indispensable", "puntaje": 10}`), en lugar de etiquetas o texto en la descripción. Si el proyecto los declara en `proyecto.json` (`atributos`), usa solo esos y sus valores. Sirven para sumar y filtrar en los informes.
- **`fuentes`**: de dónde salió el nodo (`ref`: el ítem o la parte del documento; `cita`: el texto original). Cuando dos ítems del documento resultan ser el mismo requerimiento, deja un solo nodo con **una referencia por cada ítem**, no una nota en la descripción.
- **Contradicciones**: si el material nuevo contradice un requerimiento existente, no lo sobrescribas en silencio. Edita el nodo, explica el cambio en el `motivo` y avísale al usuario.
- **Dudas**: si algo es ambiguo, créalo con la etiqueta `pendiente-confirmar` y anota la pregunta en la `descripcion`.
- **Eliminar**: siempre con `razon`. Un módulo con hijos necesita `"cascada": true`, o mover antes sus hijos.
- **Mover vs. recrear**: si una tarea cambia de módulo, usa `mover`. Eliminarla y crearla de nuevo rompe su historial.

## Consultas frecuentes

- "¿Qué cambió desde que firmamos?" → `req diff NOMBRE_BASELINE`, o `req tree --since NOMBRE_BASELINE` para verlo en contexto.
- "¿De dónde salió esta tarea?" → `req history ID`.
- "¿Cómo estaba el alcance el 1 de octubre?" → `req tree --at 2026-10-01`.
- Fijar un hito, como la firma de alcance o el cierre de un sprint → `req baseline crear NOMBRE --desc "..."`.
- Usa `--json` si necesitas procesar la salida con un programa.
