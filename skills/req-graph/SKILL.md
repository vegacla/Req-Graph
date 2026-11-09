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

Guarda el material de la fuente en el proyecto antes de armar el changeset, para que el `origen` apunte a un archivo que siga existiendo:

1. `req importar ruta/a/transcripcion.md -p cliente/proyecto` copia el archivo a `imports/transcripciones/` (o `correos/`, `documentos/`; usa `--tipo` si la extensión no basta) y muestra la ruta relativa. Con texto pegado en el chat: `req importar - --nombre reunion-6-nov.md` y el texto por stdin.
2. Usa esa ruta como `origen` del changeset (p. ej. `imports/transcripciones/2026-11-06-reunion-6-nov.md`).
3. `req apply` y `req propuesta aplicar` guardan solos cada changeset aplicado en `imports/changesets/cs-NNNN.json`, y las propuestas viven en `imports/propuestas/`. No los guardes tú.

## Exports

Cuando el usuario pida un entregable, genéralo con `req exportar` (se guarda en `exports/` del proyecto y devuelve la ruta):

- `req exportar informe --desde alcance-v1` → cambios de alcance en Markdown, para el cliente.
- `req exportar spec` → especificación completa con descripciones y criterios.
- `req exportar csv` → nodos en CSV (`--deleted` incluye eliminados).

## Flujo obligatorio para cambiar requerimientos

1. **Lee antes de escribir.**
   - `req tree` muestra la estructura actual. Usa `--depth 2` si es grande y `--root ID` para un subárbol.
   - `req search "término" --deleted` busca cada requerimiento del material antes de crearlo. Incluye eliminados porque el cliente a veces vuelve a pedir algo que ya se descartó.
   - `req show ID` muestra el detalle de un nodo que vayas a modificar.
2. **Arma un solo changeset** por fuente: una reunión, un correo o un documento.
   - `motivo`: qué pasó y qué decidió el cliente, en una frase. Por ejemplo: "Reunión 6-nov: cliente agrega retiro en tienda".
   - `origen`: de dónde viene. Puede ser una ruta de archivo, el asunto de un correo o un enlace.
3. **Deja el changeset como propuesta** para que una persona lo revise: `req propuesta crear cambios.json` (o por stdin con `-`). Valida con dry-run y, si no hay errores, lo guarda como pendiente (`P-0001`…) sin tocar el grafo. Si hay errores no se guarda: corrígelos (los mensajes indican la op, con índice desde 0).
   - Revisa cada **advertencia de posible duplicado**. Si el nodo ya existe, edítalo en vez de crear otro. Si estaba eliminado, usa `restaurar` y menciónalo al usuario.
4. **Muestra el resumen al usuario** (lo imprime `req propuesta crear`) y espera su aprobación. No apliques tú mismo una propuesta salvo que el usuario lo pida o lo apruebe.
5. **Aplica** con `req propuesta aplicar P-0001` (revalida contra el grafo actual) o descarta con `req propuesta rechazar P-0001 --razon "…"`. Informa el número de changeset y los IDs creados.
   - `req propuesta` lista las pendientes y `req propuesta ver P-0001` las revalida. Las personas también las ven en el visor, en el botón "Propuestas".
   - Si el usuario te pide expresamente aplicar sin revisión, usa `req apply` (con `--dry-run` antes).

## Convenciones de modelado

- **Módulo**: un área funcional o un grupo de tareas relacionadas, como "Pagos", "Catálogo" o "Carrito y checkout". Puede anidarse.
- **Tarea**: una unidad de trabajo concreta y verificable que una persona puede estimar, idealmente de entre medio día y unos pocos días. Si es más grande, conviértela en módulo (`editar` con `"tipo":"modulo"`) y desglósala.
- **Títulos**: frases cortas que digan qué hace el sistema, como "Exportar reporte a Excel", y no "Excel".
- **`criterios`**: condiciones verificables que salgan de la conversación, como cifras, reglas o casos borde. No inventes criterios que el cliente no dijo.
- **`descripcion`**: contexto útil, por ejemplo por qué lo pidió el cliente o qué restricciones hay.
- **`estado`**: es texto libre. Usa `propuesto` (por defecto), `aprobado`, `en-curso`, `hecho` o `descartado-temporal`, salvo que el proyecto use otros.
- **`etiquetas`**: para cortes transversales como `fase-2`, `cliente-pidio`, `riesgo` o `pendiente-confirmar`.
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
