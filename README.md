# Req-Graph

Grafo de requerimientos versionado. Los **módulos** son nodos y las **tareas** son hojas.

- Lo construye un LLM a través de la CLI `req`.
- Las personas lo consultan en un visor web: solo lectura, salvo responder, decidir, comentar y redirigir las preguntas de las propuestas.
- Cada nodo tiene su propio historial, que se conserva incluso si el nodo se elimina.

```
conversación con el cliente ──► LLM ──► req apply (changeset) ──► req-graph.db (eventos append-only)
                                                                         │
                                         visor web (árbol / grafo / búsqueda / historial / diff)
```

## Instalación

Requiere [Bun](https://bun.sh) 1.1 o superior. No tiene dependencias en tiempo de ejecución.

```bash
git clone https://github.com/vegacla/req-graph && cd req-graph
bun install
bun link              # deja el comando `req` disponible globalmente
```

## Proyectos, imports y exports

Los proyectos viven en un **workspace** (la carpeta `workspace/` de este repositorio, o la ruta de `REQ_HOME`). Un cliente puede tener varios proyectos, y cada uno guarda su propia base, su material de entrada y sus entregables:

```
workspace/                           ← se versiona junto con el código
  clientes/<cliente>/<proyecto>/
    req-graph.db                     grafo con todo su historial
    proyecto.json                    nombre y descripción
    imports/{transcripciones,correos,documentos,changesets}/
    exports/{informes,specs,csv}/
```

```bash
req proyecto crear acme/tienda --nombre "Tienda online" --cliente "ACME SpA"
req proyecto crear acme/intranet            # otro proyecto del mismo cliente
req proyecto                                # lista proyectos (* = activo)
req proyecto usar acme/tienda               # fija el activo

req importar reunion.md -p acme/tienda      # → imports/transcripciones/2026-11-06-reunion.md
req apply cambios.json -p acme/tienda       # guarda el changeset en imports/changesets/
req exportar informe --desde alcance-v1 -p acme/tienda
req exportar spec | csv

req serve                                   # visor con selector de proyecto, http://localhost:3000
```

Para saber qué proyecto usa un comando, `req` mira en este orden: `--db`, `REQ_DB`, `-p`/`--proyecto`, `REQ_PROYECTO`, un `req-graph.db` en la carpeta actual o sus padres, y el proyecto activo. `-p` acepta `cliente/proyecto` o solo `proyecto` si el nombre es único.

Sin workspace también funciona: `req init` crea un `req-graph.db` suelto en la carpeta actual.

### Revisión de propuestas

El agente no aplica cambios por su cuenta: deja un changeset como **propuesta** y una persona lo aprueba.

```bash
req propuesta crear cambios.json -p acme/tienda   # valida (dry-run) y guarda P-0001 como pendiente
req propuesta -p acme/tienda                       # lista las pendientes (--todas incluye las resueltas)
req propuesta ver P-0001                           # revalida contra el grafo actual
req propuesta aplicar P-0001                       # aplica, archiva cs-NNNN.json y la mueve a procesadas/
req propuesta rechazar P-0001 --razon "El cliente se arrepintió"
```

Las propuestas están en `imports/propuestas/`, y las aplicadas o rechazadas se conservan en `imports/propuestas/procesadas/`, con quién las resolvió y por qué. Si el grafo cambió desde que se propuso, se avisa, y al aplicar siempre se revalida. El visor las muestra en el botón **Propuestas**, con los cambios, las preguntas (se responden, deciden, comentan y redirigen desde ahí) y el comando para aprobarlas; aprobar o rechazar sigue siendo cosa de la CLI. Mientras no haya sesiones (fase D), el rol admin/cliente que se elige en el panel es una declaración, no una credencial; por eso el servidor solo escucha en localhost y exige JSON del mismo origen.

### Preguntas, decisiones y estados

Cuando algo es ambiguo, el agente no lo adivina: deja **preguntas** dentro de la propuesta, con alternativas o texto libre. Las personas las resuelven y el agente continúa en otra pasada.

| Pieza | Quién | ¿Pasa al grafo? |
|---|---|---|
| **Pregunta** | El agente | No |
| **Decisión** (respuesta del admin) | Admin | Sí, cuando el agente la incorpora |
| **Respuesta del cliente** | Cliente, solo a preguntas que el admin le dirigió | No: el admin debe confirmarla con una decisión |
| **Comentario** | Cualquiera | No: orienta, no decide |

El agente clasifica cada pregunta con `clienteSugerido` (si cree que el cliente puede responderla), pero es el admin quien la **redirige** al cliente.

```bash
req pendiente -p acme/sgm                          # cola de trabajo por estado: qué le toca a quién
req propuesta ver P-0001                           # preguntas, respuestas, decisiones y comentarios
req propuesta redirigir P-0001 Q1                  # admin: dirigir la pregunta al cliente
req propuesta responder P-0001 Q1 --opcion b       # admin: DECISIÓN  (con --como cliente: respuesta)
req propuesta comentar P-0001 Q2 "Se refiere al puntaje de la página 8"
req propuesta revisar P-0001                       # paquete para la nueva pasada del agente
req propuesta crear nuevo.json --reemplaza P-0001  # incorpora decisiones, conserva las abiertas
```

Fases de una propuesta pendiente: **`esperando-respuesta`** (quedan preguntas sin decidir), **`revisar`** (hay decisiones que el agente aún no incorporó) y **`lista`** (se puede aprobar). `req propuesta aplicar` no aplica en las dos primeras, salvo con `--forzar`. Las decisiones incorporadas quedan escritas en el motivo del changeset y, por tanto, en el historial de los nodos. Las respuestas se guardan en la tabla `anotaciones` de la base del proyecto (append-only).

Por ahora la CLI actúa como admin (`--como cliente` simula al cliente). Los roles con usuarios y contraseñas, y la interfaz para responder desde el visor, vienen en las siguientes fases.

### Versionar el workspace en git

El workspace va dentro de este repositorio, así que código, proyectos, imports y exports se versionan juntos. Los `.db` también (el `.gitignore` los permite solo bajo `workspace/`), y `req` vuelca el WAL al `.db` al terminar cada comando, de modo que el archivo siempre está completo para el commit.

- Contiene información de clientes: el repositorio de GitHub **debe ser privado**.
- Los diffs de git sobre un `.db` son binarios. Para ver qué cambió usa `req diff` o `req log`.
- Si prefieres separar código y datos, apunta `REQ_HOME` a otra carpeta (con su propio repositorio).

### Probar con el ejemplo

```bash
req proyecto crear demo/autopartes --nombre "Tienda de autopartes"
req importar examples/01-kickoff.json -p demo/autopartes --tipo changeset
req apply workspace/clientes/demo/autopartes/imports/changesets/*-01-kickoff.json -p demo/autopartes
req baseline crear alcance-v1 --desc "Alcance firmado" -p demo/autopartes
req apply examples/02-reunion-seguimiento.json -p demo/autopartes
req tree --since alcance-v1 -p demo/autopartes
req exportar informe --desde alcance-v1 -p demo/autopartes
req serve
```

## Uso con un LLM

1. Copia la skill para que Claude Code la use en cualquier proyecto:
   ```bash
   mkdir -p ~/.claude/skills && cp -r skills/req-graph ~/.claude/skills/
   ```
   Si usas otro agente, pega el contenido de `skills/req-graph/SKILL.md` en sus instrucciones.
2. Pásale al agente la transcripción o las notas y pídele algo como "actualiza los requerimientos con esta reunión".
3. El agente sigue este flujo: `req tree` / `req search` → arma el changeset → `req apply --dry-run` → te muestra el resumen → `req apply`.

## Comandos

| Comando | Para qué |
|---|---|
| `req tree [--root ID] [--depth N] [--at M] [--since M] [--deleted]` | Árbol indentado. `--since` marca lo nuevo (+), modificado (~), movido (↷) y eliminado (✗). |
| `req show ID…` | Detalle: ruta, descripción, criterios e hijos. |
| `req history ID` | Todas las versiones del nodo, con motivo y origen. |
| `req search "texto" [--deleted]` | Búsqueda que ignora tildes y mayúsculas. |
| `req diff DESDE [HASTA]` | Diferencias entre dos momentos. |
| `req log` | Changesets recientes. |
| `req apply ARCHIVO\|-\|'{json}' [--dry-run]` | Aplica un changeset de forma atómica. Ver `req help apply`. |
| `req baseline crear NOMBRE` / `req baseline` | Crea o lista fotos con nombre del alcance. |
| `req proyecto [listar|crear|usar|info]` | Gestiona los proyectos del workspace. |
| `req propuesta [listar|crear|ver|aplicar|rechazar]` | Propuestas de changeset pendientes de revisión humana. |
| `req importar ARCHIVO [--tipo T]` | Copia material a `imports/` del proyecto y devuelve la ruta para usar de `origen`. |
| `req exportar informe|spec|csv` | Genera entregables en `exports/` del proyecto. |
| `req serve [--port N]` | Visor web de todos los proyectos. |

Un **momento** (`M`) puede ser el nombre de una baseline, `cs:N` (un changeset) o una fecha `YYYY-MM-DD`. Todos los comandos aceptan `--json`.

### Formato del changeset

```json
{
  "motivo": "Reunión 6-nov: cliente pidió exportar a Excel",
  "origen": "notas/2026-11-06.md",
  "ops": [
    {"op": "crear", "ref": "$rep", "tipo": "modulo", "titulo": "Reportes", "padre": null},
    {"op": "crear", "tipo": "tarea", "titulo": "Exportar reporte a Excel", "padre": "$rep",
     "criterios": ["Incluye filtros aplicados"]},
    {"op": "editar", "id": "T-0003", "estado": "aprobado"},
    {"op": "mover", "id": "T-0007", "padre": "M-0002"},
    {"op": "eliminar", "id": "T-0009", "razon": "Lo resuelve el ERP del cliente"},
    {"op": "restaurar", "id": "T-0004"}
  ]
}
```

## Diseño

- **Identidad separada del contenido.** Un nodo tiene un ID estable (`M-0001`, `T-0001` o uno explícito como `M-PAGOS`). Su contenido es la proyección de sus eventos.
- **Append-only.** Las tablas `eventos` y `changesets` tienen triggers que impiden `UPDATE` y `DELETE`. Eliminar un nodo es un evento más, y el nodo puede restaurarse.
- **Changesets.** Cada cambio pertenece a un lote con `motivo` (obligatorio) y `origen`. Así se puede responder "¿de dónde salió esto?".
- **Atómico y validado.** Un changeset se aplica completo o no se aplica. Los errores le dicen al LLM qué corregir: padre inexistente, tarea con hijos, ciclos, claves mal escritas. Las advertencias detectan posibles duplicados, incluso entre nodos eliminados.
- **Proyección en memoria.** El grafo se reconstruye reproduciendo los eventos. Con miles de nodos tarda milisegundos y permite viajar en el tiempo (`--at`) gratis.
- **Una tarea puede crecer.** Una tarea puede convertirse en módulo (`editar` con `"tipo":"modulo"`) sin cambiar de ID, y entonces se puede desglosar.

```
src/
  db.ts         SQLite (bun:sqlite), esquema y triggers append-only
  grafo.ts      proyección de eventos → grafo
  aplicar.ts    validación y escritura de changesets
  consultas.ts  momentos, historial, búsqueda, diff
  formato.ts    salida de texto compacta para LLMs
  workspace.ts  clientes, proyectos, imports y exports por proyecto
  exportar.ts   informe de cambios, especificación y CSV
  cli.ts        comando `req`
  servidor.ts   API (lectura, más las anotaciones de propuestas) + visor
web/index.html  visor (HTML + JS sin dependencias)
skills/         instrucciones para el agente
```

## Próximos pasos posibles

- Relaciones transversales entre tareas (`depende_de`, `derivado_de`).
- Estimaciones por tarea y totales por módulo y por baseline.
- Informe de cambios en PDF.

```bash
bun test
```
