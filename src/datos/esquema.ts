// Esquema de la base de cada proyecto y su control de versión (PRAGMA user_version).
//
//  · v1: changesets, eventos, baselines y anotaciones (el MVP).
//  · v2: fuentes y la deliberación en filas (propuestas, preguntas, triage, decisiones incorporadas). Ver
//        docs/Modelo de datos.md.
//
// Las migraciones son solo aditivas (tablas nuevas y columnas opcionales), así que abrir una base de una versión
// anterior la actualiza sin tocar ni perder datos. Todo lo nuevo es append-only, igual que lo anterior.

import type { Database } from "bun:sqlite";

export const VERSION_ESQUEMA = 2;

export const ESQUEMA_V1 = `
CREATE TABLE IF NOT EXISTS changesets (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  motivo  TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  origen  TEXT,
  autor   TEXT,
  fecha   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS eventos (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  changeset  INTEGER NOT NULL REFERENCES changesets(id),
  nodo       TEXT NOT NULL,
  op         TEXT NOT NULL CHECK (op IN ('crear','editar','mover','eliminar','restaurar')),
  datos      TEXT NOT NULL DEFAULT '{}',
  fecha      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS eventos_nodo ON eventos(nodo, seq);
CREATE INDEX IF NOT EXISTS eventos_cs ON eventos(changeset);

CREATE TABLE IF NOT EXISTS baselines (
  nombre       TEXT PRIMARY KEY,
  changeset    INTEGER NOT NULL,
  descripcion  TEXT,
  fecha        TEXT NOT NULL
);

-- Anotaciones sobre propuestas: respuestas, decisiones y comentarios de personas (append-only).
-- Solo las decisiones (rol admin) pueden llegar al grafo; las respuestas del cliente y los comentarios no.
CREATE TABLE IF NOT EXISTS anotaciones (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  propuesta  TEXT NOT NULL,
  pregunta   TEXT,
  tipo       TEXT NOT NULL CHECK (tipo IN ('comentario','respuesta','decision','redirigir')),
  opcion     TEXT,
  texto      TEXT,
  autor      TEXT,
  rol        TEXT NOT NULL CHECK (rol IN ('admin','cliente')),
  fecha      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS anotaciones_prop ON anotaciones(propuesta, id);
CREATE TRIGGER IF NOT EXISTS anotaciones_no_update BEFORE UPDATE ON anotaciones
  BEGIN SELECT RAISE(ABORT, 'anotaciones es append-only'); END;
CREATE TRIGGER IF NOT EXISTS anotaciones_no_delete BEFORE DELETE ON anotaciones
  BEGIN SELECT RAISE(ABORT, 'anotaciones es append-only'); END;

-- Historial inmutable: se prohíbe modificar o borrar eventos y changesets.
CREATE TRIGGER IF NOT EXISTS eventos_no_update BEFORE UPDATE ON eventos
  BEGIN SELECT RAISE(ABORT, 'eventos es append-only'); END;
CREATE TRIGGER IF NOT EXISTS eventos_no_delete BEFORE DELETE ON eventos
  BEGIN SELECT RAISE(ABORT, 'eventos es append-only'); END;
CREATE TRIGGER IF NOT EXISTS changesets_no_update BEFORE UPDATE ON changesets
  BEGIN SELECT RAISE(ABORT, 'changesets es append-only'); END;
CREATE TRIGGER IF NOT EXISTS changesets_no_delete BEFORE DELETE ON changesets
  BEGIN SELECT RAISE(ABORT, 'changesets es append-only'); END;
`;

const ESQUEMA_V2 = `
-- Capa 3: archivos de entrada registrados, con su hash
CREATE TABLE IF NOT EXISTS fuentes (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ruta    TEXT NOT NULL UNIQUE,
  tipo    TEXT NOT NULL CHECK (tipo IN ('transcripcion','correo','documento','propuesta')),
  sha256  TEXT NOT NULL,
  bytes   INTEGER NOT NULL,
  fecha   TEXT NOT NULL
);

-- Capa 2: deliberación
CREATE TABLE IF NOT EXISTS propuestas (
  id              TEXT PRIMARY KEY,
  hilo            TEXT NOT NULL,
  reemplaza       TEXT REFERENCES propuestas(id),
  base_changeset  INTEGER NOT NULL,
  motivo          TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  origen          TEXT,
  fuente          INTEGER REFERENCES fuentes(id),
  entrada         INTEGER REFERENCES fuentes(id),
  autor           TEXT,
  creada          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS propuestas_hilo ON propuestas(hilo);

CREATE TABLE IF NOT EXISTS propuesta_ops (
  propuesta  TEXT NOT NULL REFERENCES propuestas(id),
  idx        INTEGER NOT NULL,
  op         TEXT NOT NULL,
  nodo       TEXT,
  datos      TEXT NOT NULL,
  PRIMARY KEY (propuesta, idx)
);
CREATE INDEX IF NOT EXISTS propuesta_ops_nodo ON propuesta_ops(propuesta, nodo);

-- El estado actual de una propuesta es su última fila.
CREATE TABLE IF NOT EXISTS propuesta_estados (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  propuesta        TEXT NOT NULL REFERENCES propuestas(id),
  estado           TEXT NOT NULL CHECK (estado IN ('pendiente','aplicada','rechazada','reemplazada')),
  fecha            TEXT NOT NULL,
  por              TEXT,
  razon            TEXT,
  changeset        INTEGER REFERENCES changesets(id),
  reemplazada_por  TEXT REFERENCES propuestas(id)
);
CREATE INDEX IF NOT EXISTS propuesta_estados_prop ON propuesta_estados(propuesta, id);

CREATE TABLE IF NOT EXISTS preguntas (
  propuesta         TEXT NOT NULL REFERENCES propuestas(id),
  id                TEXT NOT NULL,
  texto             TEXT NOT NULL,
  contexto          TEXT,
  libre             INTEGER NOT NULL DEFAULT 0,
  cliente_sugerido  INTEGER NOT NULL DEFAULT 0,
  motivo_cliente    TEXT,
  PRIMARY KEY (propuesta, id)
);

CREATE TABLE IF NOT EXISTS pregunta_opciones (
  propuesta  TEXT NOT NULL,
  pregunta   TEXT NOT NULL,
  id         TEXT NOT NULL,
  texto      TEXT NOT NULL,
  PRIMARY KEY (propuesta, pregunta, id),
  FOREIGN KEY (propuesta, pregunta) REFERENCES preguntas(propuesta, id)
);

CREATE TABLE IF NOT EXISTS pregunta_refs (
  propuesta  TEXT NOT NULL,
  pregunta   TEXT NOT NULL,
  nodo       TEXT NOT NULL,
  PRIMARY KEY (propuesta, pregunta, nodo),
  FOREIGN KEY (propuesta, pregunta) REFERENCES preguntas(propuesta, id)
);

CREATE TABLE IF NOT EXISTS triage (
  propuesta  TEXT NOT NULL REFERENCES propuestas(id),
  nodo       TEXT NOT NULL,
  otro       TEXT NOT NULL,
  veredicto  TEXT NOT NULL CHECK (veredicto IN ('distintos','solape')),
  nota       TEXT NOT NULL,
  pregunta   TEXT,
  PRIMARY KEY (propuesta, nodo, otro)
);

-- Las decisiones se incorporan por referencia a la anotación del admin, no copiando su texto.
CREATE TABLE IF NOT EXISTS decisiones_incorporadas (
  changeset  INTEGER NOT NULL REFERENCES changesets(id),
  anotacion  INTEGER NOT NULL REFERENCES anotaciones(id),
  PRIMARY KEY (changeset, anotacion)
);
`;

/** Tablas nuevas de la v2: ninguna admite UPDATE ni DELETE. */
const APPEND_ONLY_V2 = [
  "fuentes",
  "propuestas",
  "propuesta_ops",
  "propuesta_estados",
  "preguntas",
  "pregunta_opciones",
  "pregunta_refs",
  "triage",
  "decisiones_incorporadas",
];

function tieneColumna(db: Database, tabla: string, columna: string): boolean {
  return (db.query(`PRAGMA table_info(${tabla})`).all() as { name: string }[]).some((c) => c.name === columna);
}

function aV2(db: Database) {
  db.exec(ESQUEMA_V2);
  // columnas opcionales en tablas que ya existían (ALTER ... ADD COLUMN no toca las filas)
  if (!tieneColumna(db, "changesets", "fuente")) db.exec("ALTER TABLE changesets ADD COLUMN fuente INTEGER REFERENCES fuentes(id)");
  if (!tieneColumna(db, "changesets", "propuesta")) db.exec("ALTER TABLE changesets ADD COLUMN propuesta TEXT REFERENCES propuestas(id)");
  if (!tieneColumna(db, "anotaciones", "hilo")) db.exec("ALTER TABLE anotaciones ADD COLUMN hilo TEXT");
  db.exec("CREATE INDEX IF NOT EXISTS anotaciones_hilo ON anotaciones(hilo, pregunta)");
  for (const t of APPEND_ONLY_V2) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${t}_no_update BEFORE UPDATE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} es append-only'); END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${t}_no_delete BEFORE DELETE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} es append-only'); END`);
  }
}

export function versionDe(db: Database): number {
  return (db.query("PRAGMA user_version").get() as { user_version: number }).user_version;
}

/**
 * Lleva la base a la versión actual. Una base nueva y una de la v1 convergen al mismo esquema. Se rechaza una base más
 * nueva que este programa. La transacción es inmediata para que dos procesos (la CLI y el visor) no migren a la vez.
 */
export function migrar(db: Database) {
  const actual = versionDe(db);
  if (actual > VERSION_ESQUEMA)
    throw new Error(`la base es de una versión más nueva del esquema (${actual}) que este programa (${VERSION_ESQUEMA}); actualiza Req-Graph`);
  if (actual === VERSION_ESQUEMA) return;
  db.transaction(() => {
    const v = versionDe(db); // otra instancia pudo migrar mientras esperábamos el bloqueo
    if (v >= VERSION_ESQUEMA) return;
    db.exec(ESQUEMA_V1);
    aV2(db);
    db.exec(`PRAGMA user_version = ${VERSION_ESQUEMA}`);
  }).immediate();
}
