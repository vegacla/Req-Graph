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

Proyectos (workspace en la carpeta workspace/ del repositorio, o $REQ_HOME: clientes/<cliente>/<proyecto>/)
  req proyecto [listar]                  Lista proyectos (* = activo) con sus totales.
  req proyecto crear cliente/proyecto [--nombre "…"] [--cliente "…"] [--desc "…"]
  req proyecto usar cliente/proyecto     Fija el proyecto activo.
  req proyecto info [cliente/proyecto]

Propuestas (revisión humana antes de aplicar)
  req propuesta crear ARCHIVO|-          Valida con dry-run y deja el changeset pendiente (P-0001…). Sin errores no se guarda.
  req propuesta [listar] [--todas]       Pendientes (y con --todas, también aplicadas y rechazadas).
  req propuesta ver ID                   Revalida contra el grafo actual y muestra los cambios.
  req propuesta aplicar ID               Aplica (revalida) y la marca como aplicada.
  req propuesta rechazar ID --razon "…"  Descarta sin borrar.
  Preguntas del agente (las resuelven personas; solo las decisiones del admin pasan al grafo):
  req propuesta responder ID Q1 [--opcion b] [--texto "…"] [--como admin|cliente]
                                         admin → DECISIÓN; cliente → respuesta (el admin debe confirmarla).
  req propuesta comentar ID [Q1] "texto" Aclara la idea; no es una decisión.
  req propuesta redirigir ID Q1 [--a cliente|admin]   Dirige la pregunta al cliente (solo admin).
  req propuesta revisar ID               Paquete para la nueva pasada del agente: decisiones, comentarios, abiertas.
  req propuesta crear ARCHIVO --reemplaza ID   Continúa una propuesta: incorpora las decisiones y conserva las abiertas.
  req pendiente                          Cola de trabajo por estado: qué le toca al agente, al admin o al cliente.

Imports y exports (dentro de la carpeta del proyecto)
  req importar ARCHIVO|- [--tipo transcripcion|correo|documento] [--nombre N]
                                         Copia el material a imports/<tipo>/, lo registra como fuente (con su hash)
                                         y muestra la ruta, para usarla como "fuente" del changeset.
  req normalizar ARCHIVO [--stdout]      Pasa el original (pdf, docx, md, txt, vtt, srt, eml, html) a Markdown, de forma
                                         determinista y sin cambiar el contenido: imports/normalizados/. Un bloque por línea,
                                         para citar por número de línea. El agente trabaja solo sobre el normalizado.
  req exportar informe --desde M [--hasta M]   Cambios de alcance, con su origen y las decisiones (exports/informes/).
  req exportar alcance BASELINE          El alcance firmado, lo que creció desde entonces y los totales de atributos.
  req exportar spec [--at M]             Especificación completa con atributos y fuentes (exports/specs/).
  req exportar trazabilidad [--at M]     De qué fuente salió cada requerimiento y cuáles no tienen.
  req exportar propuesta ID              Una propuesta: cambios, preguntas, decisiones y avisos.
  req exportar csv [--at M] [--deleted]  Nodos en CSV (exports/csv/).
      Opciones de exportar: --html (agrega el HTML), --pdf (HTML y PDF; usa Edge o Chrome, o $REQ_NAVEGADOR),
      --plantilla NOMBRE|archivo.md (la del proyecto en plantillas/, la del workspace, o la incluida), --stdout.

Propuestas: los avisos de parecido necesitan "triage" (distintos|solape) del agente; --crudo muestra los descartados.

Usuarios del visor (admin ve todo; cliente solo los proyectos asignados y las preguntas que se le dirijan)
  req usuario [listar]                   Sin usuarios el visor es local y abierto; con usuarios exige inicio de sesión.
  req usuario crear NOMBRE --rol admin|cliente [--proyectos a/b,c/d] [--clave X]
                                         Sin --clave genera una y la muestra una sola vez (también vale $REQ_CLAVE).
  req usuario permitir|revocar NOMBRE cliente/proyecto
  req usuario clave NOMBRE [--clave X]   Cambia la contraseña y cierra sus sesiones.
  req usuario desactivar|activar NOMBRE

Otros
  req init [--db RUTA]                   Crea req-graph.db suelta (sin workspace) en el directorio actual.
  req serve [--port 8020]                Visor web (todos los proyectos del workspace).

MOMENTO: nombre de baseline, cs:N (changeset), o fecha YYYY-MM-DD.
Globales: --json (salida estructurada), -p cliente/proyecto (o REQ_PROYECTO; también vale solo el
nombre si es único), --db RUTA (o REQ_DB), --autor (o REQ_AUTOR). Sin nada de eso busca
req-graph.db hacia arriba desde el directorio actual y, si no, usa el proyecto activo.
`;

export const AYUDA_APPLY = `req apply — aplica un changeset (lote atómico de operaciones)

Entrada JSON:
{
  "motivo": "obligatorio: el titular, UNA línea de hasta 140 caracteres (p. ej. 'Reunión 6-nov: cliente pidió exportar a Excel')",
  "nota":   {"resumen": "qué se hizo, 1-2 frases (hasta 400)", "criterios": ["cómo resolviste lo ambiguo, una frase cada uno"], "pendientes": ["lo que queda sin resolver"]},
  "origen": "opcional: etiqueta libre de dónde viene (asunto de un correo, ticket)",
  "fuente": "opcional: ruta (relativa al proyecto) del archivo del que se extrajo, p. ej. imports/documentos/anexo.pdf",
  "autor":  "opcional",
  "ops": [ ... ]
}

Operaciones:
  {"op":"crear", "tipo":"modulo"|"tarea", "titulo":"...", "padre":"M-0001"|"$ref"|null,
   "ref":"$nombre", "id":"M-PAGOS", "descripcion":"...", "estado":"propuesto",
   "criterios":["..."], "etiquetas":["..."],
   "atributos":{"clasificacion":"indispensable","puntaje":10},
   "fuentes":["10.9"]}
      · "atributos": campos propios del proyecto (clave en minúsculas; valor texto, número o booleano). Si el proyecto los
        declara en proyecto.json, se validan contra esa declaración.
      · "fuentes": alias de "referencias" (arriba del changeset): {"referencias":{"10.9":{"lineas":[42]}}}. Las líneas son
        las del archivo normalizado ("fuente": imports/normalizados/….md, de req normalizar); el sistema copia el texto.
        Los textos pueden nombrar una referencia con tramos: ["igual que el ", {"ref":"10.9"}]. Ver req formato.
      · "padre" es obligatorio para tareas; solo los módulos pueden ir en la raíz.
      · "ref" permite usar el nodo nuevo como padre en ops posteriores del mismo lote.
      · "id" es opcional; si se omite se genera M-0001 / T-0001.
  {"op":"editar", "id":"T-0003", <cualquiera de: titulo, descripcion, tipo, estado, criterios, etiquetas, atributos, fuentes>}
      · criterios/etiquetas/atributos/fuentes reemplazan el valor completo.
      · Cambiar tipo tarea→modulo permite desglosarla en subtareas.
  {"op":"mover", "id":"T-0003", "padre":"M-0002"|null}
  {"op":"eliminar", "id":"T-0003", "razon":"...", "cascada":false}
      · Un módulo con hijos vivos requiere "cascada": true o mover antes los hijos.
      · Nada se borra: el nodo queda con historial y puede restaurarse.
  {"op":"restaurar", "id":"T-0003", "padre":"M-0002", "cascada":false}

Reglas:
  · El detalle del motivo va en "nota", no en el motivo. No escribas cifras que el sistema calcula (totales, conteos).
  · "razon" (eliminar) es una frase de hasta 200 caracteres.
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
