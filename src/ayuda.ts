export const AYUDA = `req — grafo de requerimientos versionado (módulos → tareas)

Lectura
  req tree [--root ID] [--depth N] [--at MOMENTO] [--since MOMENTO] [--deleted]
      Árbol indentado. --since marca + nuevo, ~ modificado, ↷ movido, ✗ eliminado.
  req show ID [ID...] [--at MOMENTO]     Detalle: ruta, descripción, criterios, hijos.
  req history ID                         Todas las versiones del nodo (también si está eliminado).
  req search "texto" [--deleted] [--tipo modulo|tarea] [--limit N]
  req diff DESDE [HASTA]                 Qué cambió entre dos momentos (HASTA = actual).
  req log [--limit N]                    Changesets recientes con su motivo.
  req baseline [listar]                  Baselines (fotos con nombre del alcance).

Escritura (siempre en lote, todo o nada)
  req apply ARCHIVO.json|-|'{json}' [--dry-run]
      Ver formato con: req help apply
  req baseline crear NOMBRE [--desc "texto"]

Otros
  req init [--db RUTA]                   Crea req-graph.db en el directorio actual.
  req serve [--port 3000]                Visor web de solo lectura.

MOMENTO: nombre de baseline, cs:N (changeset), o fecha YYYY-MM-DD.
Globales: --json (salida estructurada), --db RUTA (o REQ_DB; por defecto busca
req-graph.db hacia arriba desde el directorio actual), --autor (o REQ_AUTOR).
`;

export const AYUDA_APPLY = `req apply — aplica un changeset (lote atómico de operaciones)

Entrada JSON:
{
  "motivo": "obligatorio: por qué (p. ej. 'Reunión 6-nov: cliente pidió exportar a Excel')",
  "origen": "opcional: fuente (archivo de transcripción, correo, ticket)",
  "autor":  "opcional",
  "ops": [ ... ]
}

Operaciones:
  {"op":"crear", "tipo":"modulo"|"tarea", "titulo":"...", "padre":"M-0001"|"$ref"|null,
   "ref":"$nombre", "id":"M-PAGOS", "descripcion":"...", "estado":"propuesto",
   "criterios":["..."], "etiquetas":["..."]}
      · "padre" es obligatorio para tareas; solo los módulos pueden ir en la raíz.
      · "ref" permite usar el nodo nuevo como padre en ops posteriores del mismo lote.
      · "id" es opcional; si se omite se genera M-0001 / T-0001.
  {"op":"editar", "id":"T-0003", <cualquiera de: titulo, descripcion, tipo, estado, criterios, etiquetas>}
      · criterios/etiquetas reemplazan la lista completa.
      · Cambiar tipo tarea→modulo permite desglosarla en subtareas.
  {"op":"mover", "id":"T-0003", "padre":"M-0002"|null}
  {"op":"eliminar", "id":"T-0003", "razon":"...", "cascada":false}
      · Un módulo con hijos vivos requiere "cascada": true o mover antes los hijos.
      · Nada se borra: el nodo queda con historial y puede restaurarse.
  {"op":"restaurar", "id":"T-0003", "padre":"M-0002", "cascada":false}

Reglas:
  · Las ops se aplican en orden; cada una ve el resultado de las anteriores.
  · Si una op falla, no se escribe nada. Los mensajes indican la op (índice 0-based).
  · Advertencias (p. ej. posibles duplicados, incluso de nodos eliminados) no bloquean,
    pero revísalas: suelen indicar algo que ya existe o que se descartó antes.
  · Usa --dry-run para validar y ver el resumen sin escribir.

Ejemplo:
  req apply - --dry-run <<'EOF'
  {"motivo":"Reunión kickoff","origen":"notas/kickoff.md","ops":[
    {"op":"crear","ref":"$rep","tipo":"modulo","titulo":"Reportes","padre":null},
    {"op":"crear","tipo":"tarea","titulo":"Exportar reporte a Excel","padre":"$rep",
     "criterios":["Incluye filtros aplicados","Máx. 50.000 filas"]}
  ]}
  EOF
`;
