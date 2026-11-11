# Req-Graph — Modelo de datos

Nov 10, 2026

Qué información produce una extracción, cómo se organiza, dónde se guarda y en qué formato. Está implementado: el esquema está en `src/datos/esquema.ts`, el formato de entrada del agente en `req help apply` y los informes en `src/servicios/informes.ts`. Las decisiones y su porqué están en `knowledge.md`.

**Regla de dónde va cada dato:** lo que hay que consultar, cruzar o auditar va a la base; el JSON es solo formato de intercambio; los archivos son evidencia o resultado.

## 1. Las cuatro capas

| Capa | Qué contiene | Dónde | Formato | Se modifica |
|---|---|---|---|---|
| 1. Grafo | nodos, versiones, baselines | base del proyecto | filas (`eventos` con `datos` en JSON) | nunca |
| 2. Deliberación | propuestas, preguntas, triage, anotaciones, decisiones | base del proyecto | filas | nunca |
| 3. Fuentes | originales, su versión normalizada a Markdown y el JSON de cada propuesta | `imports/` y la tabla `fuentes` | archivos, con hash SHA-256 | nunca |
| 4. Derivados | informes, especificaciones, CSV, PDF | `exports/` | generados desde plantillas | se regeneran |

Fuera de las capas: los usuarios y sesiones están en `workspace/.req/` (base propia, fuera de git) y la configuración del proyecto en `proyecto.json` (nombre, descripción y, opcionalmente, la declaración de atributos).

## 2. Conceptos

### Fuente

Un archivo de entrada registrado: ruta relativa al proyecto, tipo (`transcripcion`, `correo`, `documento` o `propuesta`), hash SHA-256 y tamaño. `req importar` la registra. Un changeset puede indicar su `fuente` con una ruta; si el archivo existe en el proyecto pero no estaba registrado, se registra al aplicar (no en un dry-run). Una ruta fuera de la carpeta del proyecto se rechaza.

### Normalizado

Cada original se pasa, con `req normalizar`, a un Markdown de **una unidad por línea** (`imports/normalizados/`). Es otra fuente, registrada con el hash del original (`normalizada_de`) y la versión de la herramienta que lo produjo. El agente lee solo el normalizado y cita por número de línea; el original se conserva intacto. La herramienta es determinista y no cambia el contenido.

### Referencia a la fuente de un nodo

Cada nodo tiene una lista `fuentes`: de qué documento salió, en qué parte (`ref`, por ejemplo «10.9») y con qué cita. Se guarda como un campo versionado más. En la entrada, la fuente se toma del changeset salvo que la referencia indique otra (`"fuente": "imports/correos/…"`).

```json
"fuentes": [{ "ref": "10.9", "cita": "Informe configurable de gastos." }, { "ref": "13.20", "cita": "Reporte del gasto…" }]
```

Cuando dos ítems del documento son el mismo requerimiento, queda un solo nodo con una referencia por ítem.

### Atributos

Campos propios del proyecto, de clave y valor, guardados en el nodo y versionados como cualquier otro campo.

| | Qué es | Ejemplo | Sirve para |
|---|---|---|---|
| Campos fijos | los de todos los nodos | `titulo`, `estado`, `criterios` | estructura común |
| Etiquetas | marcas sueltas, sin valor | `pendiente-confirmar`, `fase-2` | cortes transversales |
| **Atributos** | clave y valor, por proyecto | `clasificacion: indispensable`, `puntaje: 10` | filtrar y **sumar** en un informe |

- Claves en minúsculas, números y guiones. Valores: texto no vacío, número o booleano.
- Editar atributos reemplaza el mapa completo y las claves se ordenan al guardar.
- Un proyecto puede declararlos en `proyecto.json`; si lo hace, se validan al aplicar (clave declarada, tipo y valores permitidos):

```json
"atributos": {
  "clasificacion": { "tipo": "opcion", "valores": ["indispensable", "deseable"] },
  "puntaje": { "tipo": "numero" }
}
```

### Motivo y nota

Los textos largos tienen campos fijos, cada uno con una frase y un tope (`src/dominio/limites.ts`). Un texto que se pasa se rechaza con un mensaje que dice dónde ponerlo.

| Campo | Qué va | Tope |
|---|---|---|
| `motivo` | el titular, una línea | 140 |
| `nota.resumen` | qué se hizo, en una o dos frases | 400 |
| `nota.criterios[]` | cómo se resolvió lo ambiguo | 300 cada uno |
| `nota.pendientes[]` | lo que queda sin resolver | 300 cada uno |
| `contexto` de una pregunta, `razon` al eliminar, `nota` de un triage | una frase | 200 |

Las cifras que el sistema calcula (conteos, totales) no se escriben en estos campos.

### Referencias como enlaces

Cuando un texto nombra una parte de un archivo («13.20»), se muestra como un enlace con el texto original al pasar el mouse. El índice sale de las `fuentes` de los nodos vivos (`ref` y `cita`).

### Decisión incorporada

Una decisión del admin (una anotación) que un changeset incorpora. Se enlaza en `decisiones_incorporadas`, no se copia al motivo, que queda con la frase humana. Es lo único de la deliberación que llega al grafo.

### Hilo

Una cadena de propuestas que se reemplazan entre sí. Las respuestas y comentarios de una pregunta que sigue abierta se copian a la propuesta siguiente, con el mismo `hilo`.

## 3. Esquema de la base

Uno solo, sin migraciones: una base con otro esquema se rechaza y se regenera. `PRAGMA user_version` guarda la versión. Todas las tablas salvo `baselines` son append-only (triggers que abortan `UPDATE` y `DELETE`).

| Tabla | Capa | Contenido |
|---|---|---|
| `changesets` | 1 | motivo (el titular), `nota`, origen, `fuente`, `propuesta`, autor, fecha |
| `eventos` | 1 | un evento por cambio de un nodo (`crear`, `editar`, `mover`, `eliminar`, `restaurar`) |
| `baselines` | 1 | nombre, changeset, descripción |
| `propuestas` | 2 | id, `hilo`, `reemplaza`, base, motivo, `nota`, origen, `fuente`, `entrada` (el JSON entregado), autor |
| `propuesta_ops` | 2 | una fila por operación propuesta, para comparar versiones |
| `propuesta_estados` | 2 | el estado actual es la última fila (`pendiente`, `aplicada`, `rechazada`, `reemplazada`) |
| `preguntas`, `pregunta_opciones`, `pregunta_refs` | 2 | las preguntas del agente |
| `triage` | 2 | veredicto del agente sobre cada aviso de parecido |
| `anotaciones` | 2 | respuestas, decisiones, comentarios y redirecciones de personas |
| `decisiones_incorporadas` | 2 | changeset ↔ anotación |
| `fuentes` | 3 | ruta, tipo (incluye `normalizado`), hash, tamaño, `normalizada_de` (el original) y `herramienta` |

La fase de una propuesta (`revisar`, `esperando-respuesta`, `lista`) se calcula a partir de las anotaciones y no se guarda.

### Diferencias entre propuestas, en la base

Como las operaciones son filas, comparar dos versiones es una consulta (hay una prueba en `test/propuestas-datos.test.ts`):

```sql
SELECT COALESCE(a.nodo, b.nodo) AS nodo,
       CASE WHEN a.nodo IS NULL THEN 'nuevo' WHEN b.nodo IS NULL THEN 'quitado' ELSE 'cambiado' END AS cambio
FROM      (SELECT * FROM propuesta_ops WHERE propuesta = 'P-0001') a
FULL JOIN (SELECT * FROM propuesta_ops WHERE propuesta = 'P-0002') b ON a.nodo = b.nodo
WHERE a.nodo IS NULL OR b.nodo IS NULL OR a.datos <> b.datos;
```

La diferencia entre dos momentos del **grafo** se calcula proyectando los eventos.

## 4. Formato de entrada del agente

Lo que se pasa a `req apply` (o a `req propuesta crear`, con `preguntas` y `triage`):

```json
{
  "motivo": "Extracción del Anexo Técnico N° 1",
  "nota": { "resumen": "Se extrajeron los requerimientos del anexo.", "criterios": ["Clasificación de 13.32 a 13.38 releyendo el PDF."], "pendientes": [] },
  "fuente": "imports/documentos/2026-11-07-anexo-tecnico.pdf",
  "autor": "agente",
  "ops": [
    {
      "op": "crear", "id": "R-10-9", "tipo": "tarea", "padre": "M-INFORMES",
      "titulo": "Informe configurable de gastos en mantenimiento preventivo",
      "descripcion": "Informe configurable de gastos en mantenimiento preventivo.",
      "atributos": { "clasificacion": "indispensable" },
      "fuentes": [{ "ref": "10.9", "cita": "Informe configurable de gastos en mantenimiento preventivo." }]
    }
  ],
  "preguntas": [
    { "id": "Q2", "texto": "¿Los reportes 13.20 y 13.21 son los mismos informes del 10.9 y 10.10?",
      "opciones": [{ "texto": "Mantener separados" }, { "texto": "Es lo mismo: dejar un solo requerimiento" }],
      "refs": ["R-10-9", "R-13-20"], "clienteSugerido": false }
  ],
  "triage": [{ "nodo": "R-10-10", "otro": "R-10-9", "veredicto": "distintos", "nota": "Correctivo frente a preventivo." }]
}
```

El JSON se archiva tal cual en `imports/propuestas/` y queda registrado en `fuentes`.

## 5. Informes

Cada informe se arma como un modelo JSON desde la base y una plantilla Markdown lo presenta:

```
consulta a la base  →  modelo JSON  →  plantilla  →  Markdown  →  HTML  →  PDF
```

| Informe | Responde | Modelo |
|---|---|---|
| `informe` | qué cambió entre dos momentos y por qué | cambios por tipo, y cada changeset con su fuente y las decisiones que incorporó |
| `alcance` | el alcance firmado y lo que creció | baseline, conteo de módulos y tareas, totales de atributos, cambios y origen |
| `spec` | el alcance completo | nodos con descripción, criterios, atributos y fuentes, más totales |
| `trazabilidad` | de qué fuente salió cada nodo | nodos agrupados por fuente (con su hash) y los que no tienen |
| `propuesta` | qué propone una extracción y qué falta decidir | operaciones, preguntas, decisiones, avisos |
| `csv` | los nodos en una planilla | (no usa plantilla) |

Los totales de atributos suman los numéricos y cuentan los valores de los demás, solo de nodos vivos. En SGM dan 140 puntos (14 deseables × 10) y 106 indispensables.

Las plantillas se buscan en `<proyecto>/plantillas/`, luego en `<workspace>/plantillas/` y, si no están, la incluida (`src/plantillas/defecto/`). El motor es propio y sin lógica: `{{campo}}`, `{{#lista}}…{{/lista}}`, `{{^vacío}}…{{/vacío}}`. El PDF usa el Edge o el Chrome del computador en modo sin interfaz.

## 6. Reglas que el modelo garantiza

1. **Nada se modifica ni se borra** en las capas 1 y 2: lo impiden triggers.
2. **Todo changeset aplicado se rastrea hasta su fuente**: lleva su motivo, su fuente con hash y, si salió de una propuesta, la propuesta y las decisiones que incorporó.
3. **Solo las decisiones llegan al grafo**, por referencia a la anotación del admin. Las respuestas del cliente y los comentarios no tienen fila en `decisiones_incorporadas`.
4. **La base es suficiente**: si se pierden los JSON archivados, no se pierde información; son evidencia.
5. **El visor y la CLI leen lo mismo**: ninguno interpreta texto para reconstruir datos.
6. **El esquema es uno solo**: cambiarlo implica regenerar las bases desde sus fuentes.
