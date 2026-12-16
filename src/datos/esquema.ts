// Esquema de la base de cada proyecto (docs/Modelo de datos.md). Es uno solo: no hay migraciones. Una base creada
// con otro esquema se rechaza y se regenera desde sus fuentes. Todo es append-only, salvo las baselines.

import type { Database } from "bun:sqlite";

/** Versión del esquema, guardada en `PRAGMA user_version`. Si cambia el esquema, sube y se regeneran las bases. */
export const VERSION_ESQUEMA = 4;

const ESQUEMA = `
-- Capa 3: archivos de entrada registrados, con su hash
CREATE TABLE fuentes (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ruta    TEXT NOT NULL UNIQUE,                 -- relativa a la carpeta del proyecto
  tipo    TEXT NOT NULL CHECK (tipo IN ('transcripcion','correo','documento','propuesta','normalizado')),
  sha256  TEXT NOT NULL,
  bytes   INTEGER NOT NULL,
  fecha   TEXT NOT NULL,
  normalizada_de  INTEGER REFERENCES fuentes(id),  -- si es un normalizado: el original del que sale
  herramienta     TEXT                             -- con qué versión de la herramienta se normalizó
);

-- Capa 2: deliberación
CREATE TABLE propuestas (
  id              TEXT PRIMARY KEY,             -- P-0001
  hilo            TEXT NOT NULL,                -- id de la primera propuesta de la cadena
  reemplaza       TEXT REFERENCES propuestas(id),
  base_changeset  INTEGER NOT NULL,             -- último changeset del grafo cuando se propuso
  motivo          TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  nota            TEXT,                         -- JSON {resumen, criterios, pendientes}
  origen          TEXT,
  fuente          INTEGER REFERENCES fuentes(id),  -- el documento del que se extrajo
  entrada         INTEGER REFERENCES fuentes(id),  -- el JSON tal como lo entregó el agente
  autor           TEXT,
  creada          TEXT NOT NULL
);
CREATE INDEX propuestas_hilo ON propuestas(hilo);

CREATE TABLE propuesta_ops (                    -- los cambios propuestos, una fila por operación
  propuesta  TEXT NOT NULL REFERENCES propuestas(id),
  idx        INTEGER NOT NULL,
  op         TEXT NOT NULL,
  nodo       TEXT,                              -- ID del nodo afectado, si se conoce
  datos      TEXT NOT NULL,                     -- JSON de la operación
  PRIMARY KEY (propuesta, idx)
);
CREATE INDEX propuesta_ops_nodo ON propuesta_ops(propuesta, nodo);

-- El estado actual de una propuesta es su última fila.
CREATE TABLE propuesta_estados (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  propuesta        TEXT NOT NULL REFERENCES propuestas(id),
  estado           TEXT NOT NULL CHECK (estado IN ('pendiente','aplicada','rechazada','reemplazada')),
  fecha            TEXT NOT NULL,
  por              TEXT,
  razon            TEXT,
  changeset        INTEGER REFERENCES changesets(id),
  reemplazada_por  TEXT REFERENCES propuestas(id)
);
CREATE INDEX propuesta_estados_prop ON propuesta_estados(propuesta, id);

CREATE TABLE preguntas (
  propuesta         TEXT NOT NULL REFERENCES propuestas(id),
  id                TEXT NOT NULL,              -- Q1
  texto             TEXT NOT NULL,
  contexto          TEXT,
  libre             INTEGER NOT NULL DEFAULT 0,
  cliente_sugerido  INTEGER NOT NULL DEFAULT 0,
  motivo_cliente    TEXT,
  PRIMARY KEY (propuesta, id)
);

CREATE TABLE pregunta_opciones (
  propuesta  TEXT NOT NULL,
  pregunta   TEXT NOT NULL,
  id         TEXT NOT NULL,
  texto      TEXT NOT NULL,
  PRIMARY KEY (propuesta, pregunta, id),
  FOREIGN KEY (propuesta, pregunta) REFERENCES preguntas(propuesta, id)
);

CREATE TABLE pregunta_refs (
  propuesta  TEXT NOT NULL,
  pregunta   TEXT NOT NULL,
  nodo       TEXT NOT NULL,
  PRIMARY KEY (propuesta, pregunta, nodo),
  FOREIGN KEY (propuesta, pregunta) REFERENCES preguntas(propuesta, id)
);

CREATE TABLE triage (
  propuesta  TEXT NOT NULL REFERENCES propuestas(id),
  nodo       TEXT NOT NULL,                     -- el que se crea
  otro       TEXT NOT NULL,                     -- al que se parece
  veredicto  TEXT NOT NULL CHECK (veredicto IN ('distintos','solape')),
  nota       TEXT NOT NULL,
  pregunta   TEXT,
  PRIMARY KEY (propuesta, nodo, otro)
);

-- Respuestas, decisiones y comentarios de personas. Solo las decisiones (rol admin) pueden llegar al grafo.
CREATE TABLE anotaciones (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  propuesta  TEXT NOT NULL,
  hilo       TEXT,
  pregunta   TEXT,                              -- Q1; null = comentario general de la propuesta
  tipo       TEXT NOT NULL CHECK (tipo IN ('comentario','respuesta','decision','redirigir')),
  opcion     TEXT,
  texto      TEXT,
  autor      TEXT,
  rol        TEXT NOT NULL CHECK (rol IN ('admin','cliente')),
  fecha      TEXT NOT NULL
);
CREATE INDEX anotaciones_prop ON anotaciones(propuesta, id);
CREATE INDEX anotaciones_hilo ON anotaciones(hilo, pregunta);

-- Capa 1: grafo
CREATE TABLE changesets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  motivo     TEXT NOT NULL CHECK (length(trim(motivo)) > 0),  -- el titular, una línea
  nota       TEXT,                                            -- JSON {resumen, criterios, pendientes}
  origen     TEXT,                                            -- etiqueta libre (p. ej. el asunto de un correo)
  fuente     INTEGER REFERENCES fuentes(id),
  propuesta  TEXT REFERENCES propuestas(id),                  -- la propuesta que lo originó, si la hubo
  autor      TEXT,
  fecha      TEXT NOT NULL
);

CREATE TABLE eventos (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  changeset  INTEGER NOT NULL REFERENCES changesets(id),
  nodo       TEXT NOT NULL,
  op         TEXT NOT NULL CHECK (op IN ('crear','editar','mover','eliminar','restaurar')),
  datos      TEXT NOT NULL DEFAULT '{}',
  fecha      TEXT NOT NULL
);
CREATE INDEX eventos_nodo ON eventos(nodo, seq);
CREATE INDEX eventos_cs ON eventos(changeset);

CREATE TABLE baselines (
  nombre       TEXT PRIMARY KEY,
  changeset    INTEGER NOT NULL,
  descripcion  TEXT,
  fecha        TEXT NOT NULL
);

-- Partes citadas de un archivo normalizado: sus líneas y el texto original, copiado por el sistema. Se definen una vez;
-- los nodos y los textos las nombran por su id.
CREATE TABLE referencias (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  fuente  INTEGER NOT NULL REFERENCES fuentes(id),   -- el archivo normalizado
  ref     TEXT NOT NULL,                              -- cómo la nombra el documento («10.9»)
  desde   INTEGER NOT NULL,                           -- primera línea
  hasta   INTEGER NOT NULL,                           -- última línea
  celda   INTEGER,                                    -- columna, si se cita una celda de una fila de tabla
  cita    TEXT NOT NULL,                              -- el texto original
  fecha   TEXT NOT NULL
);
CREATE UNIQUE INDEX referencias_unica ON referencias(fuente, ref, desde, hasta, IFNULL(celda, 0));

-- Los alias con que una propuesta nombra sus referencias (para volver a validarla al aplicarla).
CREATE TABLE propuesta_referencias (
  propuesta   TEXT NOT NULL REFERENCES propuestas(id),
  alias       TEXT NOT NULL,
  referencia  INTEGER NOT NULL REFERENCES referencias(id),
  PRIMARY KEY (propuesta, alias)
);

-- Las decisiones se incorporan por referencia a la anotación del admin, no copiando su texto.
CREATE TABLE decisiones_incorporadas (
  changeset  INTEGER NOT NULL REFERENCES changesets(id),
  anotacion  INTEGER NOT NULL REFERENCES anotaciones(id),
  PRIMARY KEY (changeset, anotacion)
);
`;

/** Tablas inmutables: ninguna admite UPDATE ni DELETE. */
const APPEND_ONLY = [
  "fuentes",
  "propuestas",
  "propuesta_ops",
  "propuesta_estados",
  "preguntas",
  "pregunta_opciones",
  "pregunta_refs",
  "triage",
  "anotaciones",
  "changesets",
  "eventos",
  "decisiones_incorporadas",
  "referencias",
  "propuesta_referencias",
];

const TRIGGERS = APPEND_ONLY.map(
  (t) =>
    `CREATE TRIGGER ${t}_no_update BEFORE UPDATE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} es append-only'); END;\n` +
    `CREATE TRIGGER ${t}_no_delete BEFORE DELETE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} es append-only'); END;`,
).join("\n");

export function versionDe(db: Database): number {
  return (db.query("PRAGMA user_version").get() as { user_version: number }).user_version;
}

/**
 * Crea el esquema en una base vacía o verifica que la base ya lo tenga. Una base con otro esquema se rechaza. La
 * transacción es inmediata para que dos procesos (la CLI y el visor) no creen el esquema a la vez.
 */
export function prepararEsquema(db: Database) {
  const comprobar = () => {
    const v = versionDe(db);
    if (v === VERSION_ESQUEMA) return true;
    const hayTablas = (db.query("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").get() as { n: number }).n > 0;
    if (v === 0 && !hayTablas) return false; // base nueva
    throw new Error(
      `la base tiene el esquema ${v || "anterior"} y este programa usa el ${VERSION_ESQUEMA}. No se actualiza: regenérala desde sus fuentes`,
    );
  };
  if (comprobar()) return;
  db.transaction(() => {
    if (comprobar()) return; // otra instancia la creó mientras esperábamos el bloqueo
    db.exec(ESQUEMA);
    db.exec(TRIGGERS);
    db.exec(`PRAGMA user_version = ${VERSION_ESQUEMA}`);
  }).immediate();
}
