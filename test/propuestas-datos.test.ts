import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/datos/store.ts";
import * as D from "../src/dominio/propuesta.ts";
import * as P from "../src/servicios/propuestas.ts";

let dir: string;
let s: Store;

const lote = (extra: object = {}, ops?: object[]) => ({
  motivo: "Extracción del anexo",
  origen: "imports/documentos/a.pdf",
  ops: ops ?? [
    { op: "crear", id: "M-A", tipo: "modulo", titulo: "Informes", padre: null },
    { op: "crear", id: "R-1", tipo: "tarea", titulo: "Informe de gastos", padre: "M-A" },
  ],
  ...extra,
});
const pregunta = (texto = "¿Se fusionan?") => ({ texto, opciones: [{ texto: "Sí" }, { texto: "No" }], refs: ["R-1"], clienteSugerido: true, motivoCliente: "lo conoce" });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "req-pdatos-"));
  mkdirSync(join(dir, "imports", "changesets"), { recursive: true });
  s = new Store(join(dir, "req-graph.db"));
});
afterEach(() => {
  try {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows
  }
});

describe("las propuestas viven en la base", () => {
  test("sobreviven al reabrir la base, con sus preguntas, opciones, refs, triage y operaciones", () => {
    const r = P.crearPropuesta(s, lote({ preguntas: [pregunta()] }), "claude");
    expect(r.ok).toBe(true);
    s.close();
    const s2 = new Store(join(dir, "req-graph.db"));
    const [p] = P.pendientes(s2);
    expect(p).toMatchObject({ id: "P-0001", estado: "pendiente", baseChangeset: 0 });
    expect(p!.changeset).toMatchObject({ motivo: "Extracción del anexo", origen: "imports/documentos/a.pdf", autor: "claude" });
    expect(p!.changeset.ops).toHaveLength(2);
    expect(p!.preguntas[0]).toMatchObject({
      id: "Q1",
      refs: ["R-1"],
      opciones: [{ id: "a", texto: "Sí" }, { id: "b", texto: "No" }],
      clienteSugerido: true,
      motivoCliente: "lo conoce",
      libre: false,
    });
    s2.close();
    s = new Store(join(dir, "req-graph.db")); // para que afterEach cierre uno abierto
  });

  test("el JSON del agente queda archivado tal cual y registrado con su hash", () => {
    const entrada = lote({ preguntas: [pregunta()] });
    const r = P.crearPropuesta(s, entrada, "claude");
    if (!r.ok) throw new Error("no se creó");
    const f = s.db.query("SELECT ruta, tipo, sha256, bytes FROM fuentes").get() as any;
    expect(f.tipo).toBe("propuesta");
    expect(f.ruta).toMatch(/^imports\/propuestas\/P-0001-.*\.json$/);
    const archivo = join(dir, f.ruta);
    expect(existsSync(archivo)).toBe(true);
    const contenido = readFileSync(archivo, "utf8");
    expect(JSON.parse(contenido)).toEqual(entrada);
    expect(f.sha256).toBe(createHash("sha256").update(contenido).digest("hex"));
    expect(r.propuesta.archivo).toBe(archivo);
  });

  test("el estado cambia agregando filas, y la historia queda", () => {
    P.crearPropuesta(s, lote());
    P.rechazarPropuesta(s, P.buscarPropuesta(s, "1")!, "ya no", "ana");
    const filas = s.db.query("SELECT estado, por, razon FROM propuesta_estados ORDER BY id").all();
    expect(filas).toEqual([
      { estado: "pendiente", por: null, razon: null },
      { estado: "rechazada", por: "ana", razon: "ya no" },
    ]);
    expect(P.buscarPropuesta(s, "P-0001")!.estado).toBe("rechazada");
    expect(() => s.db.exec("DELETE FROM propuesta_estados")).toThrow(/append-only/);
  });

  test("las propuestas de una cadena comparten hilo, y sus anotaciones lo llevan", () => {
    P.crearPropuesta(s, lote({ preguntas: [pregunta()] }));
    const p1 = P.buscarPropuesta(s, "P-0001")!;
    P.comentar(s, p1, "Q1", "ojo", "ana", "admin");
    const r2 = P.crearPropuesta(s, lote({ preguntas: [pregunta()] }), "claude", { reemplaza: "P-0001" });
    expect(r2.ok).toBe(true);
    const hilos = s.db.query("SELECT id, hilo FROM propuestas ORDER BY id").all();
    expect(hilos).toEqual([{ id: "P-0001", hilo: "P-0001" }, { id: "P-0002", hilo: "P-0001" }]);
    const an = s.db.query("SELECT propuesta, hilo, texto FROM anotaciones ORDER BY id").all();
    expect(an).toEqual([
      { propuesta: "P-0001", hilo: "P-0001", texto: "ojo" },
      { propuesta: "P-0002", hilo: "P-0001", texto: "ojo" }, // la pregunta seguía abierta: conserva lo anotado
    ]);
    expect(P.buscarPropuesta(s, "P-0001")!.resolucion).toMatchObject({ reemplazadaPor: "P-0002" });
  });

  test("las decisiones se acumulan a lo largo de una cadena de tres propuestas", () => {
    const q = (id: string) => ({ id, texto: `¿${id}?`, opciones: [{ texto: "Sí" }, { texto: "No" }] });
    P.crearPropuesta(s, lote({ preguntas: [q("Q1"), q("Q2")] }));
    P.responder(s, P.buscarPropuesta(s, "P-0001")!, "Q1", { opcion: "a" }, "ana", "admin");
    // la segunda pasada incorpora Q1 y conserva Q2 abierta
    expect(P.crearPropuesta(s, lote({ preguntas: [q("Q2")] }), "claude", { reemplaza: "P-0001" }).ok).toBe(true);
    P.responder(s, P.buscarPropuesta(s, "P-0002")!, "Q2", { opcion: "b", texto: "mejor no" }, "ana", "admin");
    expect(P.crearPropuesta(s, lote(), "claude", { reemplaza: "P-0002" }).ok).toBe(true);
    const p3 = P.buscarPropuesta(s, "P-0003")!;
    expect(p3.incorporadas!.map((d) => [d.pregunta, d.desde, d.texto, d.autor])).toEqual([
      ["Q1", "P-0001", "a) Sí", "ana"],
      ["Q2", "P-0002", "b) No — mejor no", "ana"],
    ]);
    expect(D.fase(p3, s.anotaciones(p3.id))).toBe("lista");
  });

  test("la diferencia entre dos versiones de una propuesta es una consulta a la base", () => {
    P.crearPropuesta(s, lote());
    P.crearPropuesta(
      s,
      lote({}, [
        { op: "crear", id: "M-A", tipo: "modulo", titulo: "Informes", padre: null },
        { op: "crear", id: "R-1", tipo: "tarea", titulo: "Informe de gastos configurable", padre: "M-A" },
        { op: "crear", id: "R-2", tipo: "tarea", titulo: "Informe nuevo", padre: "M-A" },
      ]),
      "claude",
      { reemplaza: "P-0001" },
    );
    const diff = s.db
      .query(
        `SELECT COALESCE(a.nodo, b.nodo) AS nodo,
                CASE WHEN a.nodo IS NULL THEN 'nuevo' WHEN b.nodo IS NULL THEN 'quitado' ELSE 'cambiado' END AS cambio
         FROM (SELECT * FROM propuesta_ops WHERE propuesta = 'P-0001') a
         FULL JOIN (SELECT * FROM propuesta_ops WHERE propuesta = 'P-0002') b ON a.nodo = b.nodo
         WHERE a.nodo IS NULL OR b.nodo IS NULL OR a.datos <> b.datos
         ORDER BY nodo`,
      )
      .all();
    expect(diff).toEqual([{ nodo: "R-1", cambio: "cambiado" }, { nodo: "R-2", cambio: "nuevo" }]);
  });
});
