// Almacenamiento: SQLite con tablas append-only. Nada se actualiza ni se borra.

import { Database } from "bun:sqlite";
import type { Anotacion, Baseline, Changeset, Evento } from "./dominio/modelo.ts";

const ESQUEMA = `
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

export class Store {
  readonly db: Database;

  constructor(path: string) {
    this.db = new Database(path, { create: true });
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.db.exec(ESQUEMA);
  }

  /** Vuelca el WAL al archivo .db, para que el .db solo sea suficiente (p. ej. al versionarlo en git). */
  checkpoint() {
    try {
      this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    } catch {
      // hay otro lector (p. ej. el visor); el WAL se vuelca más tarde
    }
  }

  close() {
    this.checkpoint();
    this.db.close();
  }

  eventos(hastaChangeset?: number): Evento[] {
    const rows =
      hastaChangeset === undefined
        ? this.db.query("SELECT * FROM eventos ORDER BY seq").all()
        : this.db.query("SELECT * FROM eventos WHERE changeset <= ? ORDER BY seq").all(hastaChangeset);
    return (rows as any[]).map(filaEvento);
  }

  eventosDeNodo(id: string): Evento[] {
    return (this.db.query("SELECT * FROM eventos WHERE nodo = ? ORDER BY seq").all(id) as any[]).map(filaEvento);
  }

  changesets(): Changeset[] {
    return this.db.query("SELECT * FROM changesets ORDER BY id").all() as Changeset[];
  }

  changeset(id: number): Changeset | null {
    return (this.db.query("SELECT * FROM changesets WHERE id = ?").get(id) as Changeset) ?? null;
  }

  ultimoChangeset(): number {
    const r = this.db.query("SELECT COALESCE(MAX(id), 0) AS n FROM changesets").get() as { n: number };
    return r.n;
  }

  /** Último changeset con fecha <= la dada. */
  changesetEnFecha(fechaISO: string): number {
    const r = this.db.query("SELECT COALESCE(MAX(id), 0) AS n FROM changesets WHERE fecha <= ?").get(fechaISO) as {
      n: number;
    };
    return r.n;
  }

  ultimoSeq(): number {
    const r = this.db.query("SELECT COALESCE(MAX(seq), 0) AS n FROM eventos").get() as { n: number };
    return r.n;
  }

  baselines(): Baseline[] {
    return this.db.query("SELECT * FROM baselines ORDER BY changeset, fecha").all() as Baseline[];
  }

  baseline(nombre: string): Baseline | null {
    return (this.db.query("SELECT * FROM baselines WHERE nombre = ?").get(nombre) as Baseline) ?? null;
  }

  crearBaseline(nombre: string, descripcion: string | null, fecha: string): Baseline {
    if (this.baseline(nombre)) throw new Error(`ya existe la baseline "${nombre}"`);
    const cs = this.ultimoChangeset();
    this.db.query("INSERT INTO baselines (nombre, changeset, descripcion, fecha) VALUES (?, ?, ?, ?)").run(
      nombre,
      cs,
      descripcion,
      fecha,
    );
    return this.baseline(nombre)!;
  }

  anotaciones(propuesta?: string): Anotacion[] {
    const rows = propuesta
      ? this.db.query("SELECT * FROM anotaciones WHERE propuesta = ? ORDER BY id").all(propuesta)
      : this.db.query("SELECT * FROM anotaciones ORDER BY id").all();
    return rows as Anotacion[];
  }

  anotar(a: Omit<Anotacion, "id" | "fecha"> & { fecha?: string }): number {
    const r = this.db
      .query("INSERT INTO anotaciones (propuesta, pregunta, tipo, opcion, texto, autor, rol, fecha) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .get(a.propuesta, a.pregunta, a.tipo, a.opcion, a.texto, a.autor, a.rol, a.fecha ?? new Date().toISOString()) as { id: number };
    return r.id;
  }

  /** Inserta un changeset con sus eventos en una sola transacción. */
  escribir(
    cs: { motivo: string; origen: string | null; autor: string | null; fecha: string },
    eventos: { nodo: string; op: string; datos: Record<string, unknown> }[],
  ): number {
    const tx = this.db.transaction(() => {
      const r = this.db
        .query("INSERT INTO changesets (motivo, origen, autor, fecha) VALUES (?, ?, ?, ?) RETURNING id")
        .get(cs.motivo, cs.origen, cs.autor, cs.fecha) as { id: number };
      const ins = this.db.query("INSERT INTO eventos (changeset, nodo, op, datos, fecha) VALUES (?, ?, ?, ?, ?)");
      for (const e of eventos) ins.run(r.id, e.nodo, e.op, JSON.stringify(e.datos), cs.fecha);
      return r.id;
    });
    return tx();
  }
}

function filaEvento(r: any): Evento {
  return { ...r, datos: JSON.parse(r.datos) };
}
