// Persistencia de las propuestas en la base (tablas de la v2). Todo es append-only: una propuesta nunca se modifica;
// su estado cambia agregando filas a `propuesta_estados`, y el estado actual es la última.

import { dirname, join } from "node:path";
import { textoDecision, type Incorporada, type Pregunta, type Propuesta, type Triage } from "../dominio/propuesta.ts";
import { aEntrada } from "../dominio/enlaces.ts";
import type { ReferenciaPlan } from "../dominio/modelo.ts";
import { registrarFuente } from "./fuentes.ts";
import { asegurarReferencias, conIds } from "./referencias.ts";
import type { Anotacion } from "../dominio/modelo.ts";
import type { Store } from "./store.ts";

/** Archivo de evidencia ya escrito en disco (el JSON tal como lo entregó el agente). */
export interface Evidencia {
  ruta: string; // relativa a la carpeta del proyecto
  contenido: string;
}

export interface NuevaPropuesta {
  id: string;
  hilo: string;
  reemplaza: string | null;
  baseChangeset: number;
  /** El changeset tal como se validó: motivo, origen y autor opcionales, y las operaciones. */
  changeset: Record<string, any>;
  preguntas: Pregunta[];
  triage: Triage[];
  creada: string;
  evidencia: Evidencia | null;
  /** Id (en `fuentes`) del archivo del que se extrajo, si el changeset indicó una. */
  fuente: number | null;
  /** Las referencias que define el changeset (ya comprobadas contra el archivo). */
  referencias: ReferenciaPlan[];
  /** Anotaciones de la propuesta anterior que siguen vigentes (preguntas aún abiertas). */
  anotacionesHeredadas: Anotacion[];
  /** La propuesta anterior, que pasa a «reemplazada» en la misma transacción. */
  cierraAnterior: { id: string; por: string | null } | null;
}

export function siguienteIdPropuesta(store: Store): string {
  const r = store.db.query("SELECT COALESCE(MAX(CAST(SUBSTR(id, 3) AS INTEGER)), 0) AS n FROM propuestas").get() as { n: number };
  return `P-${String(r.n + 1).padStart(4, "0")}`;
}

/** Hilo de una propuesta: el de la que reemplaza, o ella misma si es la primera de la cadena. */
export function hiloDe(store: Store, id: string | null): string | null {
  if (!id) return null;
  return (store.db.query("SELECT hilo FROM propuestas WHERE id = ?").get(id) as { hilo: string } | null)?.hilo ?? null;
}

/** Inserta la propuesta completa, su evidencia y, si continúa a otra, cierra la anterior. Todo en una transacción. */
export function insertarPropuesta(store: Store, n: NuevaPropuesta): void {
  const db = store.db;
  db.transaction(() => {
    const entrada = n.evidencia ? registrarFuente(store, n.evidencia.ruta, "propuesta", n.evidencia.contenido, n.creada).id : null;
    const ids = asegurarReferencias(store, n.referencias, n.creada);
    const cs = n.changeset;
    db.query(
      "INSERT INTO propuestas (id, hilo, reemplaza, base_changeset, motivo, nota, origen, fuente, entrada, autor, creada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(n.id, n.hilo, n.reemplaza, n.baseChangeset, cs.motivo, cs.nota ? conIds(JSON.stringify(cs.nota), ids) : null, cs.origen ?? null, n.fuente, entrada, cs.autor ?? null, n.creada);

    const op = db.query("INSERT INTO propuesta_ops (propuesta, idx, op, nodo, datos) VALUES (?, ?, ?, ?, ?)");
    (cs.ops as any[]).forEach((o, i) => op.run(n.id, i, String(o.op), o.id ? String(o.id).toUpperCase() : null, JSON.stringify(o)));

    const pr0 = db.query("INSERT INTO propuesta_referencias (propuesta, alias, referencia) VALUES (?, ?, ?)");
    for (const [alias, id] of ids) pr0.run(n.id, alias, id);
    const pq = db.query("INSERT INTO preguntas (propuesta, id, texto, contexto, libre, cliente_sugerido, motivo_cliente) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const po = db.query("INSERT INTO pregunta_opciones (propuesta, pregunta, id, texto) VALUES (?, ?, ?, ?)");
    const pr = db.query("INSERT INTO pregunta_refs (propuesta, pregunta, nodo) VALUES (?, ?, ?)");
    for (const q of n.preguntas) {
      pq.run(n.id, q.id, conIds(q.texto, ids), q.contexto ? conIds(q.contexto, ids) : null, q.libre ? 1 : 0, q.clienteSugerido ? 1 : 0, q.motivoCliente ?? null);
      for (const o of q.opciones ?? []) po.run(n.id, q.id, o.id, conIds(o.texto, ids));
      for (const ref of new Set(q.refs ?? [])) pr.run(n.id, q.id, ref);
    }
    const tr = db.query("INSERT INTO triage (propuesta, nodo, otro, veredicto, nota, pregunta) VALUES (?, ?, ?, ?, ?, ?)");
    for (const t of n.triage) tr.run(n.id, t.nodo, t.otro, t.veredicto, t.nota, t.pregunta ?? null);

    db.query("INSERT INTO propuesta_estados (propuesta, estado, fecha) VALUES (?, 'pendiente', ?)").run(n.id, n.creada);

    for (const a of n.anotacionesHeredadas) {
      store.anotar({ propuesta: n.id, pregunta: a.pregunta, tipo: a.tipo, opcion: a.opcion, texto: a.texto, autor: a.autor, rol: a.rol, fecha: a.fecha });
    }
    if (n.cierraAnterior) {
      cerrarPropuesta(store, n.cierraAnterior.id, { estado: "reemplazada", por: n.cierraAnterior.por, reemplazadaPor: n.id }, n.creada);
    }
  })();
}

export interface Cierre {
  estado: "aplicada" | "rechazada" | "reemplazada";
  por: string | null;
  razon?: string;
  changeset?: number;
  reemplazadaPor?: string;
}

export function cerrarPropuesta(store: Store, id: string, c: Cierre, fecha = new Date().toISOString()): void {
  store.db
    .query("INSERT INTO propuesta_estados (propuesta, estado, fecha, por, razon, changeset, reemplazada_por) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, c.estado, fecha, c.por, c.razon ?? null, c.changeset ?? null, c.reemplazadaPor ?? null);
}

/** Todas las propuestas, con su estado actual. */
export function leerPropuestas(store: Store): Propuesta[] {
  const db = store.db;
  const dir = store.db.filename && store.db.filename !== ":memory:" ? dirname(store.db.filename) : "";
  const filas = db
    .query(
      `SELECT p.*, e.estado, e.fecha AS e_fecha, e.por AS e_por, e.razon AS e_razon, e.changeset AS e_changeset,
              e.reemplazada_por AS e_reemplazada_por, f.ruta AS entrada_ruta, fd.ruta AS fuente_ruta
       FROM propuestas p
       JOIN propuesta_estados e ON e.id = (SELECT MAX(id) FROM propuesta_estados WHERE propuesta = p.id)
       LEFT JOIN fuentes f ON f.id = p.entrada
       LEFT JOIN fuentes fd ON fd.id = p.fuente
       ORDER BY p.id`,
    )
    .all() as any[];
  if (!filas.length) return [];

  const agrupar = <T extends { propuesta: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) (m.get(r.propuesta) ?? m.set(r.propuesta, []).get(r.propuesta)!).push(r);
    return m;
  };
  const ops = agrupar(db.query("SELECT * FROM propuesta_ops ORDER BY propuesta, idx").all() as any[]);
  const preguntasF = agrupar(db.query("SELECT * FROM preguntas ORDER BY rowid").all() as any[]);
  const opciones = db.query("SELECT * FROM pregunta_opciones ORDER BY rowid").all() as any[];
  const refs = db.query("SELECT * FROM pregunta_refs ORDER BY rowid").all() as any[];
  const triage = agrupar(db.query("SELECT * FROM triage ORDER BY rowid").all() as any[]);
  // los alias con que cada propuesta nombra sus referencias
  const aliasPorPropuesta = new Map<string, Map<number, string>>();
  const refsPropuesta = new Map<string, Record<string, unknown>>();
  for (const r of db
    .query(`SELECT pr.propuesta, pr.alias, r.id, r.ref, r.desde, r.hasta, r.celda, f.ruta
            FROM propuesta_referencias pr JOIN referencias r ON r.id = pr.referencia JOIN fuentes f ON f.id = r.fuente
            ORDER BY pr.rowid`)
    .all() as any[]) {
    (aliasPorPropuesta.get(r.propuesta) ?? aliasPorPropuesta.set(r.propuesta, new Map()).get(r.propuesta)!).set(r.id, r.alias);
    const catalogo = refsPropuesta.get(r.propuesta) ?? refsPropuesta.set(r.propuesta, {}).get(r.propuesta)!;
    catalogo[r.alias] = { fuente: r.ruta, ref: r.ref, lineas: r.desde === r.hasta ? [r.desde] : [r.desde, r.hasta], ...(r.celda ? { celda: r.celda } : {}) };
  }

  const props = new Map<string, Propuesta>();
  for (const f of filas) {
    const preguntas: Pregunta[] = (preguntasF.get(f.id) ?? []).map((q) => {
      const p: Pregunta = { id: q.id, texto: q.texto };
      if (q.contexto) p.contexto = q.contexto;
      const rs = refs.filter((r) => r.propuesta === f.id && r.pregunta === q.id).map((r) => r.nodo);
      if (rs.length) p.refs = rs;
      const os = opciones.filter((o) => o.propuesta === f.id && o.pregunta === q.id).map((o) => ({ id: o.id, texto: o.texto }));
      if (os.length) p.opciones = os;
      p.libre = !!q.libre;
      if (q.cliente_sugerido) {
        p.clienteSugerido = true;
        if (q.motivo_cliente) p.motivoCliente = q.motivo_cliente;
      }
      return p;
    });
    const changeset: Record<string, any> = { motivo: f.motivo };
    const aliasDe = (clave: string) => aliasPorPropuesta.get(f.id)?.get(Number(clave)) ?? clave;
    if (f.nota !== null) {
      // la nota vuelve a la forma en que la escribió el agente (tramos con alias), para poder validarla de nuevo
      const n = JSON.parse(f.nota) as { resumen?: string; criterios: string[]; pendientes: string[] };
      changeset.nota = {
        ...(n.resumen ? { resumen: aEntrada(n.resumen, aliasDe) } : {}),
        criterios: n.criterios.map((t) => aEntrada(t, aliasDe)),
        pendientes: n.pendientes.map((t) => aEntrada(t, aliasDe)),
      };
    }
    if (refsPropuesta.has(f.id)) changeset.referencias = refsPropuesta.get(f.id);
    if (f.origen !== null) changeset.origen = f.origen;
    if (f.fuente_ruta !== null) changeset.fuente = f.fuente_ruta;
    if (f.autor !== null) changeset.autor = f.autor;
    changeset.ops = (ops.get(f.id) ?? []).map((o) => JSON.parse(o.datos));
    const p: Propuesta = {
      id: f.id,
      estado: f.estado,
      creada: f.creada,
      baseChangeset: f.base_changeset,
      changeset,
      preguntas,
      archivo: f.entrada_ruta ? join(dir, f.entrada_ruta) : "",
    };
    const tr: Triage[] = (triage.get(f.id) ?? []).map((t) => ({
      nodo: t.nodo,
      otro: t.otro,
      veredicto: t.veredicto,
      nota: t.nota,
      ...(t.pregunta ? { pregunta: t.pregunta } : {}),
    }));
    if (tr.length) p.triage = tr;
    if (f.reemplaza) p.reemplaza = f.reemplaza;
    if (f.estado !== "pendiente") {
      p.resolucion = { fecha: f.e_fecha, por: f.e_por };
      if (f.e_changeset !== null) p.resolucion.changeset = f.e_changeset;
      if (f.e_razon !== null) p.resolucion.razon = f.e_razon;
      if (f.e_reemplazada_por !== null) p.resolucion.reemplazadaPor = f.e_reemplazada_por;
    }
    props.set(f.id, p);
  }

  // Decisiones de las propuestas anteriores de la cadena, ya incorporadas a ésta (las más antiguas primero).
  for (const p of props.values()) {
    if (!p.reemplaza) continue;
    const niveles: Incorporada[][] = [];
    for (let ant = props.get(p.reemplaza); ant; ant = ant.reemplaza ? props.get(ant.reemplaza) : undefined) {
      const anots = store.anotaciones(ant.id);
      const nivel: Incorporada[] = [];
      for (const q of ant.preguntas) {
        const d = [...anots].reverse().find((a) => a.pregunta === q.id && a.tipo === "decision");
        if (d) nivel.push({ anotacion: d.id, pregunta: q.id, desde: ant.id, texto: textoDecision(q, d), autor: d.autor, fecha: d.fecha });
      }
      niveles.unshift(nivel);
    }
    p.incorporadas = niveles.flat();
  }
  return [...props.values()];
}
