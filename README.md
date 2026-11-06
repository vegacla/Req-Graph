# Req-Graph

Grafo de requerimientos versionado. Los **módulos** son nodos y las **tareas** son hojas.

- Lo construye un LLM a través de la CLI `req`.
- Las personas lo consultan en un visor web de solo lectura.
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

En tu proyecto:

```bash
req init              # crea ./req-graph.db
req serve             # visor en http://localhost:3000
```

`req` busca `req-graph.db` en el directorio actual y en sus padres, igual que git busca `.git`. También puedes indicar la base con `--db RUTA` o con la variable `REQ_DB`.

### Probar con el ejemplo

```bash
mkdir /tmp/demo && cd /tmp/demo && req init
req apply ~/req-graph/examples/01-kickoff.json
req baseline crear alcance-v1 --desc "Alcance firmado"
req apply ~/req-graph/examples/02-reunion-seguimiento.json
req tree --since alcance-v1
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
| `req serve [--port N]` | Visor web. |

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
  cli.ts        comando `req`
  servidor.ts   API de solo lectura + visor
web/index.html  visor (HTML + JS sin dependencias)
skills/         instrucciones para el agente
```

## Próximos pasos posibles

- Servidor MCP que exponga las mismas operaciones (`tree`, `search`, `show`, `history`, `apply`) para usarlas desde Claude Desktop.
- Relaciones transversales entre tareas (`depende_de`, `derivado_de`).
- Estimaciones por tarea y totales por módulo y por baseline.
- Exportar a Markdown o CSV.

```bash
bun test
```
