// Almacenamiento: SQLite con tablas append-only. Nada se actualiza ni se borra. El esquema está en esquema.ts.

import { Database } from "bun:sqlite";
import type { Anotacion, Baseline, Changeset, DecisionIncorporada, Evento, Nota } from "../dominio/modelo.ts";
import type { ReferenciaPlan } from "../dominio/modelo.ts";
import { asegurarReferencias, conIds, datosConIds } from "./referencias.ts";
import { prepararEsquema, VERSION_ESQUEMA, versionDe } from "./esquema.ts";

export class Store {
  readonly db: Database;

  /** Con `soloLectura` no crea ni modifica nada: la base debe existir y tener el esquema actual. */
  constructor(path: string, opts: { soloLectura?: boolean } = {}) {
    if (opts.soloLectura) {
      this.db = new Database(path, { readonly: true });
      if (versionDe(this.db) !== VERSION_ESQUEMA) {
        this.db.close();
        throw new Error(`la base ${path} no tiene el esquema ${VERSION_ESQUEMA}`);
      }
      return;
    }
    this.db = new Database(path, { create: true });
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    prepararEsquema(this.db);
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
    return (this.db.query("SELECT * FROM changesets ORDER BY id").all() as any[]).map(filaChangeset);
  }

  changeset(id: number): Changeset | null {
    return ((r) => (r ? filaChangeset(r) : null))(this.db.query("SELECT * FROM changesets WHERE id = ?").get(id));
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
      .query(
        "INSERT INTO anotaciones (propuesta, hilo, pregunta, tipo, opcion, texto, autor, rol, fecha) VALUES (?, (SELECT hilo FROM propuestas WHERE id = ?), ?, ?, ?, ?, ?, ?, ?) RETURNING id",
      )
      .get(a.propuesta, a.propuesta, a.pregunta, a.tipo, a.opcion, a.texto, a.autor, a.rol, a.fecha ?? new Date().toISOString()) as { id: number };
    return r.id;
  }

  /**
   * Inserta un changeset con sus eventos y las decisiones que incorpora, en una sola transacción. `propuesta` es la
   * que lo originó y `decisiones` los ids de las anotaciones del admin incorporadas.
   */
  escribir(
    cs: { motivo: string; nota?: Nota | null; origen: string | null; fuente?: number | null; autor: string | null; fecha: string },
    eventos: { nodo: string; op: string; datos: Record<string, unknown> }[],
    opts: { propuesta?: string | null; decisiones?: number[]; referencias?: ReferenciaPlan[] } = {},
  ): number {
    const tx = this.db.transaction(() => {
      // las referencias primero: la nota y las fuentes de los nodos las nombran por su id
      const ids = asegurarReferencias(this, opts.referencias ?? [], cs.fecha);
      const r = this.db
        .query("INSERT INTO changesets (motivo, nota, origen, fuente, propuesta, autor, fecha) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
        .get(cs.motivo, cs.nota ? conIds(JSON.stringify(cs.nota), ids) : null, cs.origen, cs.fuente ?? null, opts.propuesta ?? null, cs.autor, cs.fecha) as { id: number };
      const ins = this.db.query("INSERT INTO eventos (changeset, nodo, op, datos, fecha) VALUES (?, ?, ?, ?, ?)");
      for (const e of eventos) ins.run(r.id, e.nodo, e.op, JSON.stringify(datosConIds(e.datos, ids)), cs.fecha);
      const dec = this.db.query("INSERT INTO decisiones_incorporadas (changeset, anotacion) VALUES (?, ?)");
      for (const a of new Set(opts.decisiones ?? [])) dec.run(r.id, a);
      return r.id;
    });
    return tx();
  }

  /** Las decisiones que incorporó un changeset, con el texto de su pregunta y de la opción elegida. */
  decisionesDe(changeset: number): DecisionIncorporada[] {
    return (
      this.db
        .query(
          `SELECT a.id AS anotacion, a.propuesta, a.pregunta, a.opcion, a.texto AS comentario, a.autor, a.fecha,
                  q.texto AS textoPregunta, o.texto AS opcionTexto
           FROM decisiones_incorporadas d
           JOIN anotaciones a ON a.id = d.anotacion
           LEFT JOIN preguntas q ON q.propuesta = a.propuesta AND q.id = a.pregunta
           LEFT JOIN pregunta_opciones o ON o.propuesta = a.propuesta AND o.pregunta = a.pregunta AND o.id = a.opcion
           WHERE d.changeset = ? ORDER BY a.id`,
        )
        .all(changeset) as any[]
    ).map((r) => ({
      anotacion: r.anotacion,
      propuesta: r.propuesta,
      pregunta: r.pregunta,
      textoPregunta: r.textoPregunta,
      opcion: r.opcion ? { id: r.opcion, texto: r.opcionTexto ?? "" } : null,
      comentario: r.comentario,
      autor: r.autor,
      fecha: r.fecha,
    }));
  }
}

function filaChangeset(r: any): Changeset {
  return { ...r, nota: r.nota ? JSON.parse(r.nota) : null };
}

function filaEvento(r: any): Evento {
  return { ...r, datos: JSON.parse(r.datos) };
}
