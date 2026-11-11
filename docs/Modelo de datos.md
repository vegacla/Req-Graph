# Req-Graph — Modelo de datos

Nov 10, 2026

Este documento define **qué información produce una extracción, cómo se organiza, dónde se guarda y en qué formato**. Es la base para construir después las plantillas de informes. Es una propuesta: nada de esto está implementado todavía. El plan para llevarlo al código está en `Plan de refactor del backend.md`.

## 1. Por qué cambiar

Hoy la información de una extracción queda repartida y parte de ella como texto:

- Las propuestas (cambios, preguntas, triage) viven en archivos JSON que se reescriben, mientras que las respuestas y decisiones viven en la base. Una vez aplicada la propuesta, preguntas como «por qué no se creó R-13-20» solo se contestan leyendo un archivo.
- Las decisiones incorporadas se pegan al final del `motivo` del changeset, y el visor tiene que volver a separarlas con un parser.
- Datos que una plantilla necesita como columnas (el ítem del anexo, la clasificación «Indispensable», el puntaje, la cita textual) hoy van dentro de `descripcion` y de las etiquetas.
- El origen de un changeset es una ruta suelta: no dice qué parte del documento ni si el archivo cambió después.

La regla que se propone: **lo que hay que consultar, cruzar o auditar va a la base; el JSON es solo formato de intercambio; los archivos son evidencia o resultado.**

## 2. Las cuatro capas

| Capa | Qué contiene | Dónde | Formato | Se modifica |
|---|---|---|---|---|
| 1. Grafo | nodos, versiones, baselines | base del proyecto | filas (`eventos` con `datos` en JSON) | nunca (append-only) |
| 2. Deliberación | propuestas, preguntas, triage, respuestas, decisiones | base del proyecto | filas | nunca (append-only) |
| 3. Fuentes | documentos, transcripciones y correos | `imports/` y la tabla `fuentes` | archivos, con hash SHA-256 | nunca |
| 4. Derivados | informes, especificaciones, CSV, PDF | `exports/` | generados desde plantillas | se regeneran; no son fuente de verdad |

Fuera de las capas: los usuarios y sesiones siguen en `workspace/.req/` (base propia, fuera de git), y la configuración del proyecto en `proyecto.json`.

**El JSON que entrega el agente** se ingiere a la base y se archiva tal cual llegó en `imports/propuestas/` como evidencia, referenciado desde la tabla `fuentes`. Deja de ser la fuente de verdad: la base lo es.

## 3. Conceptos nuevos

### Fuente

Un archivo de entrada registrado: ruta relativa al proyecto, tipo, hash SHA-256 y tamaño. Si el archivo cambia después, el hash lo delata. `req importar` la crea.

### Referencia a la fuente de un nodo

Cada nodo puede tener una lista de referencias: de qué documento salió, en qué parte y con qué cita.

```json
"fuentes": [
  { "fuente": 1, "ref": "10.9", "cita": "Informe configurable de gastos en mantenimiento preventivo." }
]
```

Es un campo versionado del nodo, como `titulo` o `criterios`. Sirve para responder «¿de dónde salió esto?» sin leer la descripción, y para la matriz de trazabilidad. La `descripcion` pasa a ser solo contexto en lenguaje natural.

### Atributos

Son **campos propios de cada proyecto, en forma de clave y valor**, guardados en el nodo y versionados como cualquier otro campo. Resuelven lo que hoy se mete en etiquetas o en el texto de la descripción.

| | Qué es | Ejemplo | Sirve para |
|---|---|---|---|
| Campos fijos | los que tienen todos los nodos | `titulo`, `estado`, `criterios` | estructura común |
| Etiquetas | marcas sueltas, sin valor | `pendiente-confirmar`, `fase-2` | cortes transversales |
| **Atributos** | clave y valor, definidos por proyecto | `clasificacion: indispensable`, `puntaje: 10` | filtrar, ordenar y **sumar** en una plantilla |

Con atributos, una plantilla puede mostrar «Total de puntaje de los ítems deseables» sin parsear texto. En el proyecto SGM, la clasificación y el puntaje de cada ítem del anexo serían atributos.

- Claves en minúsculas y con guiones. Valores: texto, número o booleano.
- Editar atributos reemplaza el mapa completo, igual que `criterios` y `etiquetas`.
- Cada proyecto puede declarar sus atributos en `proyecto.json` (nombre, tipo y valores permitidos). Es opcional; si se declaran, se validan al aplicar.

```json
"atributos": {
  "clasificacion": { "tipo": "opcion", "valores": ["indispensable", "deseable"] },
  "puntaje": { "tipo": "numero" }
}
```

### Decisión

Es una anotación del admin sobre una pregunta. En lugar de copiar su texto al motivo, el changeset que la incorpora **apunta a la anotación** (`decisiones_incorporadas`). El `motivo` vuelve a ser solo la frase humana.

### Hilo

Una cadena de propuestas que se reemplazan entre sí (`P-0003` → `P-0004`). La identidad de una pregunta es `(hilo, id)`. Hoy las respuestas y comentarios de una pregunta que sigue abierta se **copian** a la propuesta siguiente (con el mismo `hilo`), de modo que cada propuesta ve sus propias anotaciones; leer directamente por `(hilo, pregunta)`, sin copiar, queda para más adelante.

## 4. Esquema de la base (versión 2)

Se agrega a lo que ya existe. Todo es append-only, con los mismos triggers que hoy.

```sql
-- Capa 3: fuentes
CREATE TABLE fuentes (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ruta    TEXT NOT NULL UNIQUE,           -- relativa a la carpeta del proyecto
  tipo    TEXT NOT NULL CHECK (tipo IN ('transcripcion','correo','documento','propuesta')),
  sha256  TEXT NOT NULL,
  bytes   INTEGER NOT NULL,
  fecha   TEXT NOT NULL
);

-- Capa 1: cambia changesets (se agregan fuente y propuesta); eventos y baselines quedan igual
CREATE TABLE changesets (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  motivo    TEXT NOT NULL CHECK (length(trim(motivo)) > 0),   -- solo la frase humana
  origen    TEXT,                                              -- etiqueta libre (p. ej. asunto de un correo)
  fuente    INTEGER REFERENCES fuentes(id),
  propuesta TEXT REFERENCES propuestas(id),                    -- la propuesta que lo originó, si hubo
  autor     TEXT,
  fecha     TEXT NOT NULL
);

-- Capa 2: deliberación
CREATE TABLE propuestas (
  id              TEXT PRIMARY KEY,                -- P-0001
  hilo            TEXT NOT NULL,                   -- id de la primera propuesta de la cadena
  reemplaza       TEXT REFERENCES propuestas(id),
  base_changeset  INTEGER NOT NULL,                -- último changeset del grafo cuando se propuso
  motivo          TEXT NOT NULL,
  origen          TEXT,
  fuente          INTEGER REFERENCES fuentes(id),  -- el documento del que se extrajo
  entrada         INTEGER REFERENCES fuentes(id),  -- el JSON tal como lo entregó el agente
  autor           TEXT,
  creada          TEXT NOT NULL
);

CREATE TABLE propuesta_ops (                        -- los cambios propuestos, una fila por operación
  propuesta  TEXT NOT NULL REFERENCES propuestas(id),
  idx        INTEGER NOT NULL,
  op         TEXT NOT NULL,
  nodo       TEXT,                                  -- ID del nodo afectado
  datos      TEXT NOT NULL,                         -- JSON de la operación
  PRIMARY KEY (propuesta, idx)
);

CREATE TABLE propuesta_estados (                    -- estado actual = la última fila de la propuesta
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  propuesta       TEXT NOT NULL REFERENCES propuestas(id),
  estado          TEXT NOT NULL CHECK (estado IN ('pendiente','aplicada','rechazada','reemplazada')),
  fecha           TEXT NOT NULL,
  por             TEXT,
  razon           TEXT,
  changeset       INTEGER REFERENCES changesets(id),
  reemplazada_por TEXT REFERENCES propuestas(id)
);

CREATE TABLE preguntas (
  propuesta        TEXT NOT NULL REFERENCES propuestas(id),
  id               TEXT NOT NULL,                   -- Q1
  texto            TEXT NOT NULL,
  contexto         TEXT,
  libre            INTEGER NOT NULL DEFAULT 0,
  cliente_sugerido INTEGER NOT NULL DEFAULT 0,
  motivo_cliente   TEXT,
  PRIMARY KEY (propuesta, id)
);
CREATE TABLE pregunta_opciones (propuesta TEXT, pregunta TEXT, id TEXT, texto TEXT NOT NULL,
  PRIMARY KEY (propuesta, pregunta, id));
CREATE TABLE pregunta_refs (propuesta TEXT, pregunta TEXT, nodo TEXT NOT NULL);

CREATE TABLE triage (
  propuesta  TEXT NOT NULL REFERENCES propuestas(id),
  nodo       TEXT NOT NULL,                         -- el que se crea
  otro       TEXT NOT NULL,                         -- al que se parece
  veredicto  TEXT NOT NULL CHECK (veredicto IN ('distintos','solape')),
  nota       TEXT NOT NULL,
  pregunta   TEXT
);

-- anotaciones (ya existe): se agrega `hilo`, y se lee por (hilo, pregunta)
-- decisiones incorporadas por referencia, no por copia de texto
CREATE TABLE decisiones_incorporadas (
  changeset  INTEGER NOT NULL REFERENCES changesets(id),
  anotacion  INTEGER NOT NULL REFERENCES anotaciones(id),
  PRIMARY KEY (changeset, anotacion)
);
```

La fase de una propuesta (`revisar`, `esperando-respuesta`, `lista`) sigue calculándose a partir de las anotaciones y no se guarda. Los estados que sí se guardan son los cuatro del ciclo de vida.

El campo de nodo se amplía en `eventos.datos`: se suman `atributos` y `fuentes` a los campos editables (`titulo`, `descripcion`, `tipo`, `estado`, `criterios`, `etiquetas`).

### Diferencias entre propuestas, en la base

Al estar las operaciones como filas, comparar dos versiones de una propuesta es una consulta. SQLite admite `FULL OUTER JOIN` desde la 3.39.

```sql
SELECT COALESCE(a.nodo, b.nodo) AS nodo,
       CASE WHEN a.nodo IS NULL THEN 'nuevo'
            WHEN b.nodo IS NULL THEN 'quitado'
            ELSE 'cambiado' END AS cambio
FROM      (SELECT * FROM propuesta_ops WHERE propuesta = 'P-0003') a
FULL JOIN (SELECT * FROM propuesta_ops WHERE propuesta = 'P-0004') b ON a.nodo = b.nodo
WHERE a.nodo IS NULL OR b.nodo IS NULL OR a.datos <> b.datos;
```

Esto da, por ejemplo, el resumen de qué cambió en la segunda pasada de SGM (se quitaron R-11-3, R-13-20, R-13-21 y R-13-23; cambiaron 6 descripciones: R-10-9, R-10-10, R-12-10, R-13-4, R-13-19 y R-13-32). La diferencia entre dos momentos del **grafo** sigue calculándose proyectando los eventos, como hoy.

## 5. Formato de entrada del agente (versión 2)

Es lo que el agente escribe y entrega a `req propuesta crear`. Cambia respecto de hoy en que declara versión, enlaza cada nodo con su fuente, y usa atributos en lugar de texto.

```json
{
  "version": 2,
  "motivo": "Extracción del Anexo Técnico N° 1 (licitación 2048-86-LP26)",
  "fuente": "imports/documentos/2026-11-07-anexo-tecnico.pdf",
  "autor": "agente",
  "ops": [
    {
      "op": "crear", "id": "R-10-9", "tipo": "tarea", "padre": "M-INFORMES",
      "titulo": "Informe configurable de gastos en mantenimiento preventivo",
      "descripcion": "Gasto del mantenimiento preventivo, configurable por el usuario.",
      "atributos": { "clasificacion": "indispensable" },
      "fuentes": [{ "ref": "10.9", "cita": "Informe configurable de gastos en mantenimiento preventivo." }]
    }
  ],
  "preguntas": [
    {
      "id": "Q2",
      "texto": "¿Los reportes 13.20 y 13.21 son los mismos informes configurables del 10.9 y 10.10?",
      "contexto": "Ítems 10.9, 10.10, 13.20 y 13.21 del anexo",
      "opciones": [{ "texto": "Mantener separados" }, { "texto": "Es lo mismo: dejar un solo requerimiento" }],
      "refs": ["R-10-9", "R-10-10", "R-13-20", "R-13-21"],
      "clienteSugerido": false
    }
  ],
  "triage": [
    { "nodo": "R-10-10", "otro": "R-10-9", "veredicto": "distintos", "nota": "Correctivo frente a preventivo." }
  ]
}
```

La `fuente` se resuelve contra `fuentes` (el archivo ya importado) y cada `fuentes[].ref` apunta a ella. Lo demás (ids, preguntas, triage) se mantiene como hoy.

## 6. Modelo de datos para las plantillas

Cada informe se define como un **modelo de datos** estable: el resultado de una o más consultas a la base, entregado como JSON. La plantilla solo presenta ese modelo. Así se puede cambiar el aspecto de un informe sin tocar el núcleo, y el mismo modelo sirve para Markdown, HTML, CSV y PDF.

```
consulta a la base  →  modelo JSON  →  plantilla  →  Markdown / HTML  →  PDF
```

Modelos previstos:

| Modelo | Responde | Consulta principal |
|---|---|---|
| `informe-cambios` | qué cambió entre dos momentos, y por qué | changesets, eventos, decisiones incorporadas |
| `especificacion` | el alcance completo con descripciones y criterios | grafo en un momento, con atributos y fuentes |
| `trazabilidad` | de qué fuente salió cada nodo | nodos, `fuentes`, referencias |
| `propuesta` | qué propone una extracción y qué falta decidir | propuesta, operaciones, preguntas, triage |
| `alcance-baseline` | foto firmada y su comparación con el estado actual | baselines, diferencias |

Ejemplo del modelo `informe-cambios`:

```json
{
  "proyecto": { "cliente": "hospital-ancud", "nombre": "SGM" },
  "desde": { "tipo": "baseline", "nombre": "alcance-v1" },
  "hasta": { "tipo": "actual" },
  "resumen": { "creados": 120, "modificados": 3, "movidos": 0, "eliminados": 0 },
  "changesets": [
    {
      "id": 1,
      "fecha": "2026-11-10",
      "motivo": "Extracción del Anexo Técnico N° 1",
      "fuente": { "ruta": "imports/documentos/2026-11-07-anexo-tecnico.pdf", "sha256": "…" },
      "decisiones": [
        {
          "pregunta": "Q1",
          "texto": "¿Registrar el gasto del convenio (11.3) y registrar el gasto con los datos de la factura (13.19) son el mismo registro?",
          "opcion": "Es lo mismo: dejar un solo requerimiento",
          "comentario": "Dejar 13.19 que es más detallado",
          "autor": "claudio"
        }
      ],
      "nodos": { "creados": [], "modificados": [], "movidos": [], "eliminados": [] }
    }
  ]
}
```

Dónde viven las plantillas, el motor y la salida a PDF: ver el plan de refactor (fase de plantillas) y las decisiones abiertas más abajo.

## 7. Reglas que el modelo garantiza

1. **Nada se modifica ni se borra.** Cada tabla de las capas 1 y 2 tiene triggers que lo impiden.
2. **Todo changeset aplicado puede rastrearse hasta su fuente.** Lleva el motivo, su fuente con hash, y la propuesta y las decisiones que lo originaron.
3. **Solo las decisiones llegan al grafo.** Se incorporan por referencia a la anotación del admin. Las respuestas del cliente y los comentarios no tienen fila en `decisiones_incorporadas`.
4. **Una pregunta tiene identidad estable en toda la cadena de propuestas** (`hilo` e `id`), con sus respuestas.
5. **La base es suficiente.** Si se pierden los JSON archivados, no se pierde información: todo lo que importa está en filas. Los JSON y los archivos de `imports/` son evidencia.
6. **El visor y la CLI leen lo mismo.** Ninguno interpreta texto para reconstruir datos.

## 8. Versión de la base y migración

- La base declara su versión con `PRAGMA user_version = 2`. La v2 solo **agrega** (tablas nuevas y columnas opcionales), así que una base de la v1 se actualiza sola al abrirla, sin tocar ni perder datos. Una base más nueva que el programa se rechaza.
- **No se convierten los datos existentes al modelo nuevo.** Lo ya aplicado conserva su forma (por ejemplo, las decisiones pegadas al motivo de cs-0001). Se decidió rehacer el proceso con SGM desde el documento de origen, y recrear las demos desde `examples/`, en lugar de escribir una conversión. Hay un solo changeset real hoy (cs-0001 de SGM), así que mantener el formato viejo no compensa.
- El archivo `imports/changesets/cs-NNNN.json` deja de generarse: `eventos` ya contiene esa información.

## 9. Decisiones tomadas y pendientes

**Tomadas (10-nov-2026)**

- Las propuestas pasan a la base. El diff de propuestas se hace en la base.
- Los informes incluyen PDF.
- No se migra lo que existe: se repite la extracción de SGM.
- Atributos como campos de clave y valor por proyecto, y no como columnas fijas.

**Pendientes**

- **Salida a PDF.** Para no agregar dependencias en ejecución, la propuesta es generar HTML con estilos de impresión y, con `--pdf`, convertirlo con Edge o Chrome sin interfaz si están instalados (`--headless --print-to-pdf`). Si no, el usuario imprime desde el navegador. La alternativa es una librería de PDF como dependencia.
- **Motor de plantillas.** La propuesta es un motor mínimo, propio y sin lógica (`{{campo}}`, `{{#lista}}…{{/lista}}`), con un conversor de Markdown a HTML para los elementos que usan los informes. La alternativa es una dependencia (Mustache o similar).
- **Dónde viven las plantillas.** Propuesta: `workspace/plantillas/` para las generales y `<proyecto>/plantillas/` para sobrescribirlas por proyecto.
- **Si los atributos se declaran o son libres.** Propuesta: declaración opcional en `proyecto.json`, con validación si existe.
