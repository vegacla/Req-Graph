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
bun run web:install   # solo para el visor: sus herramientas de desarrollo (Vue, Vite+)
bun run web:build     # compila el visor en web/ui/dist (hay que repetirlo si cambia web/ui)
```

La CLI no necesita el visor. `req serve` sí necesita el build: si falta, el servidor avisa y las páginas responden con cómo compilarlo.

## Proyectos, imports y exports

Los proyectos viven en un **workspace** (la carpeta `workspace/` de este repositorio, o la ruta de `REQ_HOME`). Un cliente puede tener varios proyectos, y cada uno guarda su propia base, su material de entrada y sus entregables:

```
workspace/                           ← se versiona junto con el código
  clientes/<cliente>/<proyecto>/
    req-graph.db                     grafo con todo su historial
    proyecto.json                    nombre y descripción
    imports/{transcripciones,correos,documentos,propuestas}/   material de entrada (fuentes) y el JSON de cada propuesta
    exports/{informes,specs,csv}/
    plantillas/                      (opcional) plantillas propias de este proyecto
```

```bash
req proyecto crear acme/tienda --nombre "Tienda online" --cliente "ACME SpA"
req proyecto crear acme/intranet            # otro proyecto del mismo cliente
req proyecto                                # lista proyectos (* = activo)
req proyecto usar acme/tienda               # fija el activo

req importar reunion.md -p acme/tienda      # → imports/transcripciones/2026-11-06-reunion.md, registrada como fuente con su hash
req apply cambios.json -p acme/tienda
req exportar informe --desde alcance-v1 -p acme/tienda
req exportar spec | trazabilidad | alcance alcance-v1 | csv
req exportar alcance alcance-v1 --pdf       # además del Markdown, genera el HTML y el PDF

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
req propuesta aplicar P-0001                       # aplica, archiva cs-NNNN.json y la marca como aplicada
req propuesta rechazar P-0001 --razon "El cliente se arrepintió"
```

Las propuestas viven en la base del proyecto (preguntas, triage, decisiones y estado), y las aplicadas o rechazadas se conservan con quién las resolvió y por qué. El JSON que entregó el agente queda archivado tal cual en `imports/propuestas/`, con su hash, como evidencia. Si el grafo cambió desde que se propuso, se avisa, y al aplicar siempre se revalida. El visor las muestra en el botón **Propuestas**, con los cambios, las preguntas (se responden, deciden, comentan y redirigen desde ahí) y el comando para aprobarlas; aprobar o rechazar sigue siendo cosa de la CLI. Quién puede hacerlo lo define la sesión (ver "Usuarios y acceso").

### Avisos de parecido y triage

Al proponer, el detector compara los títulos nuevos con los existentes y marca los que se parecen. Solo compara texto, no entiende el significado ("preventivo" y "correctivo" casi no pesan), así que **propone candidatos y los decide el agente**: cada aviso necesita un veredicto en `triage` (`distintos` o `solape`, con una nota y, si hace falta, una pregunta). Sin eso la propuesta no se guarda. Por defecto se muestran solo los solapes; los que el agente descartó como distintos se ven con `--crudo` en la CLI o con el interruptor "Mostrar los avisos de parecido que el agente descartó" del panel de Propuestas.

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

La CLI actúa como admin (`--como cliente` simula al cliente): es acceso local de confianza y no usa los usuarios del visor.

## El visor

Es una aplicación Vue 3 en `web/ui/`, compilada con [Vite+](https://viteplus.dev) (`vp`). El servidor solo sirve el resultado (`web/ui/dist/`), así que en ejecución no hay dependencias.

```bash
bun run web:dev         # servidor de desarrollo (Vite+), con proxy a `req serve` en el puerto 3000
bun run web:test        # pruebas del visor (Vitest, dentro de Vite+)
bun run web:check       # lint y formato (Oxlint y Oxfmt)
bun run web:typecheck   # tipos de los .vue (vue-tsc)
bun run web:tokens      # regenera el CSS de los design tokens
bun run web:build       # compila a web/ui/dist
```

Cómo está armado (el plan completo, con lo que se decidió y por qué, está en `docs/Plan de migración del visor a Vue.md`):

- **Capas.** `api/` (HTTP), `domain/` (reglas puras), `viewmodels/` (de dominio a datos listos para pintar), `stores/` (estado, polling, preferencias), `containers/` (conectan stores con componentes) y `components/` (presentación pura: reciben props y emiten eventos). Un test revisa que los componentes no importen `api/`, `stores/` ni `domain/`.
- **Sin estilos en los componentes.** Ningún `.vue` tiene `<style>`, `style=` ni `:style`; todo el CSS está en `src/styles/` con clases `rg-*` (BEM). Los valores dinámicos (ancho del panel, escala de letra, posición de un tooltip) se escriben como variables CSS desde un único composable.
- **Design tokens y temas.** `web/ui/tokens/tokens.json` es la fuente única y genera el CSS del tema claro, el oscuro y el automático (según el sistema). Los tests exigen los mismos tokens en ambos temas y contraste WCAG AA en 28 pares de colores.
- **Diálogos y avisos propios.** Confirmaciones (`<dialog>` nativo), peticiones de texto y toasts reemplazan a `alert()`, `prompt()` y `confirm()`, que un test prohíbe.
- **Galería.** Con `bun run web:dev`, `/gallery.html` muestra cada componente en claro y oscuro a la vez.
- **Prueba de humo.** `REQ_SMOKE_URL=http://127.0.0.1:3000 bun run web:test` (con `req serve` en marcha) monta la aplicación contra el servidor real.

## Preferencias del visor

El visor recuerda en el navegador (localStorage) cómo lo dejaste: el proyecto, la vista (árbol o grafo), "eliminados", el ancho y el tamaño de letra de cada panel, y, por proyecto, el momento que miras, la comparación, el nodo seleccionado, las ramas cerradas y si el panel de Propuestas estaba abierto. Lo que venga en la URL manda sobre lo guardado, para que un enlace compartido se vea igual. Una pregunta decidida muestra la decisión y un botón **Editar**; editarla registra una decisión nueva, y el historial conserva la anterior.

## Usuarios y acceso al visor

Sin usuarios el visor funciona como siempre: abierto, pero solo desde la propia máquina (rechaza otro `Host` y las peticiones de un proxy). Al crear el primer usuario pasa a exigir inicio de sesión.

```bash
req usuario crear claudio --rol admin                                  # sin --clave genera una y la muestra una vez
req usuario crear ana --rol cliente --proyectos acme/tienda            # el cliente solo ve esos proyectos
req usuario permitir ana acme/intranet      # | revocar | clave | desactivar | activar
req usuario                                                            # lista
```

- **Admin:** ve todos los proyectos, decide, comenta y dirige preguntas al cliente.
- **Cliente:** ve el grafo de sus proyectos y, de las propuestas, solo las preguntas que el admin le dirigió. Su respuesta no es una decisión, y no ve las decisiones ni los comentarios internos.
- **Credenciales:** contraseñas con argon2id (mínimo 10 caracteres) y sesiones en `workspace/.req/auth.db`, que git ignora. De cada sesión solo se guarda el hash del token, que va en una cookie `HttpOnly` y `SameSite=Strict` y dura 12 horas.
- **Escritura:** los POST exigen token CSRF y origen propio, y el autor sale de la sesión. Tras 5 intentos fallidos seguidos se bloquea el acceso 10 minutos.
- **Red:** el servidor escucha solo en `127.0.0.1`. Para abrirlo a otras personas ponlo detrás de un proxy con HTTPS; con `X-Forwarded-Proto: https` la cookie sale `Secure` y se envía HSTS. Con Caddy basta `visor.midominio.cl { reverse_proxy 127.0.0.1:3000 }`; con cloudflared, `cloudflared tunnel --url http://127.0.0.1:3000`. Crea los usuarios antes de exponerlo.

### Versionar el workspace en git

El workspace va dentro de este repositorio, así que código, proyectos, imports y exports se versionan juntos. Los `.db` también (el `.gitignore` los permite solo bajo `workspace/`), y `req` vuelca el WAL al `.db` al terminar cada comando, de modo que el archivo siempre está completo para el commit.

- Contiene información de clientes: el repositorio de GitHub **debe ser privado**.
- Los diffs de git sobre un `.db` son binarios. Para ver qué cambió usa `req diff` o `req log`.
- Si prefieres separar código y datos, apunta `REQ_HOME` a otra carpeta (con su propio repositorio).

### Probar con el ejemplo

```bash
req proyecto crear demo/autopartes --nombre "Tienda de autopartes"
req apply examples/01-kickoff.json -p demo/autopartes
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
| `req importar ARCHIVO [--tipo T]` | Copia material a `imports/` del proyecto, lo registra como fuente (con su hash) y devuelve la ruta para usar de `fuente`. |
| `req exportar informe\|alcance\|spec\|trazabilidad\|propuesta\|csv` | Genera entregables en `exports/` desde plantillas, en Markdown (`--html`, `--pdf`). Ver «Informes y plantillas». |
| `req serve [--port N]` | Visor web de todos los proyectos. |

Un **momento** (`M`) puede ser el nombre de una baseline, `cs:N` (un changeset) o una fecha `YYYY-MM-DD`. Todos los comandos aceptan `--json`.

### Formato del changeset

```json
{
  "motivo": "Reunión 6-nov: cliente pidió exportar a Excel",
  "nota": {"resumen": "Qué se hizo, en 1-2 frases.", "criterios": ["Cómo se resolvió lo ambiguo."], "pendientes": ["Lo que queda sin resolver."]},
  "fuente": "imports/transcripciones/2026-11-06-reunion.md",
  "ops": [
    {"op": "crear", "ref": "$rep", "tipo": "modulo", "titulo": "Reportes", "padre": null},
    {"op": "crear", "tipo": "tarea", "titulo": "Exportar reporte a Excel", "padre": "$rep",
     "criterios": ["Incluye filtros aplicados"],
     "atributos": {"clasificacion": "indispensable", "puntaje": 10},
     "fuentes": [{"ref": "10.9", "cita": "Exportar el reporte a Excel."}]},
    {"op": "editar", "id": "T-0003", "estado": "aprobado"},
    {"op": "mover", "id": "T-0007", "padre": "M-0002"},
    {"op": "eliminar", "id": "T-0009", "razon": "Lo resuelve el ERP del cliente"},
    {"op": "restaurar", "id": "T-0004"}
  ]
}
```

### Normalizar el material

`req normalizar ARCHIVO -p cliente/proyecto` pasa un original (PDF, Word, Markdown, texto, `.vtt`, `.srt`, correo `.eml` o HTML) a Markdown con una herramienta **determinista**: el mismo archivo da siempre el mismo resultado, y no cambia el contenido. El original se conserva en `imports/` y el Markdown queda en `imports/normalizados/`, con un bloque por línea para poder citar por número de línea. Ambos se registran con su hash y la versión de la herramienta. El agente trabaja solo sobre el normalizado. Con `--stdout` imprime el resultado sin tocar el proyecto.

Un PDF necesita capa de texto (los que genera un procesador de texto); uno escaneado se rechaza, porque el OCR no es determinista. Las tablas se reconstruyen desde sus bordes.

### Motivo y nota

El `motivo` es el titular, una línea de hasta 140 caracteres. El detalle va en `nota`: `resumen` (hasta 400), `criterios` y `pendientes` (una frase de hasta 300 por elemento). Si un texto se pasa, el changeset se rechaza y el mensaje dice dónde ponerlo. Lo mismo vale, con tope de 200, para el `contexto` de una pregunta, la `razon` de un `eliminar` y la nota de un triage. Las partes de un archivo que se nombran (`13.20`) se muestran en el visor como enlaces con el texto original al pasar el mouse.

### Atributos y fuentes

- **`atributos`** son campos propios del proyecto, de clave y valor (texto, número o booleano), versionados como cualquier otro campo. Sirven para filtrar y sumar en los informes (por ejemplo, el puntaje total de los ítems deseables). Un proyecto puede declararlos en su `proyecto.json` para que se validen:
  ```json
  "atributos": { "clasificacion": { "tipo": "opcion", "valores": ["indispensable", "deseable"] }, "puntaje": { "tipo": "numero" } }
  ```
- **`fuente`** (en el changeset) es el archivo del que se extrajo, y **`fuentes`** (en un nodo) dicen de qué parte y con qué cita. Un archivo importado queda registrado con su hash, así se detecta si cambió. Con `req exportar trazabilidad` se ve de qué fuente salió cada requerimiento y cuáles no tienen.

### Informes y plantillas

Cada informe se arma como un modelo de datos desde la base y una plantilla lo presenta. Hay cinco: `informe` (cambios entre dos momentos, con su origen y las decisiones incorporadas), `alcance` (el alcance firmado, lo que creció y los totales de atributos), `spec` (la especificación completa), `trazabilidad` y `propuesta`. Las plantillas son Markdown con `{{campo}}`, `{{#lista}}…{{/lista}}` y `{{^vacío}}…{{/vacío}}`; se buscan en `<proyecto>/plantillas/`, luego en `<workspace>/plantillas/` y, si no están, se usa la incluida (`src/plantillas/defecto/`). `--plantilla NOMBRE|archivo.md` elige otra.

`--html` agrega el HTML con estilos de impresión y `--pdf` lo convierte con el Edge o el Chrome del computador (o el que indique `REQ_NAVEGADOR`); sin navegador se avisa y el HTML se puede imprimir como PDF desde cualquiera.

## Diseño

- **Identidad separada del contenido.** Un nodo tiene un ID estable (`M-0001`, `T-0001` o uno explícito como `M-PAGOS`). Su contenido es la proyección de sus eventos.
- **Append-only.** Las tablas `eventos` y `changesets` tienen triggers que impiden `UPDATE` y `DELETE`. Eliminar un nodo es un evento más, y el nodo puede restaurarse.
- **Changesets.** Cada cambio pertenece a un lote con `motivo` (obligatorio), su `fuente` y, si salió de una propuesta, las decisiones del admin que incorporó (enlazadas, no copiadas). Así se puede responder "¿de dónde salió esto?".
- **Atómico y validado.** Un changeset se aplica completo o no se aplica. Los errores le dicen al LLM qué corregir: padre inexistente, tarea con hijos, ciclos, claves mal escritas. Las advertencias detectan posibles duplicados, incluso entre nodos eliminados.
- **Proyección en memoria.** El grafo se reconstruye reproduciendo los eventos. Con miles de nodos tarda milisegundos y permite viajar en el tiempo (`--at`) gratis.
- **Una tarea puede crecer.** Una tarea puede convertirse en módulo (`editar` con `"tipo":"modulo"`) sin cambiar de ID, y entonces se puede desglosar.

```
src/
  dominio/      reglas puras, sin base ni archivos: modelo, grafo, validación de changesets, propuestas, consultas
  datos/        SQLite (bun:sqlite): esquema único, store y repositorios (propuestas, fuentes)
  servicios/    casos de uso y la fachada Proyecto: aplicar, propuestas, consultas, informes
  plantillas/   motor de plantillas, Markdown a HTML, PDF y las plantillas incluidas
  workspace/    clientes, proyectos, imports y exports; usuarios y sesiones (base propia, fuera de git)
  contrato/     los tipos de la API que comparten el servidor y el visor
  interfaces/   cli/ (un módulo por comando) y http/ (rutas, vistas por rol, sesión y estáticos)
  cli.ts        punto de entrada del comando `req`
web/ui/         visor: Vue 3 + Vite+ (api, domain, viewmodels, stores, containers, components, styles, tokens)
skills/         instrucciones para el agente
```

## Próximos pasos posibles

- Relaciones transversales entre tareas (`depende_de`, `derivado_de`).
- Estimaciones por tarea y totales por módulo y por baseline.

```bash
bun test
```
