import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generar, markdownDe, modeloTrazabilidad } from "../src/servicios/informes.ts";
import { Proyecto } from "../src/servicios/proyecto.ts";
import * as W from "../src/workspace/workspace.ts";

let raiz: string;
let p: Proyecto;
let dir: string;
const antes = process.env.REQ_HOME;

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "req-fa-"));
  process.env.REQ_HOME = join(raiz, "ws");
  const { info } = W.crearProyecto("acme/sgm", { nombre: "SGM" });
  dir = info.dir;
  p = Proyecto.abrir(info.db);
});
afterAll(() => {
  p.close();
  process.env.REQ_HOME = antes;
  try {
    rmSync(raiz, { recursive: true, force: true });
  } catch {
    // Windows
  }
});

const crearNodo = (extra: object = {}, cs: object = {}) => ({
  motivo: "m",
  ...cs,
  ops: [{ op: "crear", tipo: "modulo", titulo: "Informes", padre: null, ...extra }],
});

describe("atributos", () => {
  test("clave y valor: texto, número o booleano; el mapa se normaliza (claves ordenadas)", () => {
    const r = p.aplicar(crearNodo({ id: "M-A", atributos: { puntaje: 10, clasificacion: "indispensable", critico: true } }));
    expect(r.ok).toBe(true);
    expect(Object.keys(p.grafoEn().grafo.get("M-A")!.atributos)).toEqual(["clasificacion", "critico", "puntaje"]);
  });

  test("rechaza claves inválidas, valores que no son escalares y un mapa que no es objeto", () => {
    const err = (a: unknown) => p.aplicar(crearNodo({ id: "M-X", atributos: a }), { dryRun: true }).errores.map((e) => e.mensaje).join("|");
    expect(err({ "Clasificación": "x" })).toMatch(/minúsculas/);
    expect(err({ lista: ["a"] })).toMatch(/texto no vacío, número o booleano/);
    expect(err({ vacio: "" })).toMatch(/texto no vacío/);
    expect(err(["a"])).toMatch(/objeto/);
  });

  test("editar reemplaza el mapa completo, y sin cambios se omite", () => {
    expect(p.aplicar({ motivo: "e", ops: [{ op: "editar", id: "M-A", atributos: { puntaje: 20 } }] }).ok).toBe(true);
    expect(p.grafoEn().grafo.get("M-A")!.atributos).toEqual({ puntaje: 20 });
    const igual = p.aplicar({ motivo: "e", ops: [{ op: "editar", id: "M-A", atributos: { puntaje: 20 } }] }, { dryRun: true });
    expect(igual.advertencias.map((a) => a.mensaje).join()).toMatch(/no hay cambios/);
  });

  test("el historial muestra el cambio de atributos", () => {
    const h = p.historial("M-A");
    expect(h.at(-1)!.cambios.find((c) => c.campo === "atributos")).toMatchObject({ antes: { clasificacion: "indispensable", critico: true, puntaje: 10 }, despues: { puntaje: 20 } });
  });

  test("si el proyecto los declara en proyecto.json, se validan contra la declaración", () => {
    const f = join(dir, "proyecto.json");
    const meta = JSON.parse(readFileSync(f, "utf8"));
    writeFileSync(f, JSON.stringify({ ...meta, atributos: { clasificacion: { tipo: "opcion", valores: ["indispensable", "deseable"] }, puntaje: { tipo: "numero" } } }));
    try {
      const msg = (a: unknown) => p.aplicar(crearNodo({ id: "M-Y", atributos: a }), { dryRun: true }).errores.map((e) => e.mensaje).join("|");
      expect(msg({ clasificacion: "deseable", puntaje: 5 })).toBe("");
      expect(msg({ clasificacion: "opcional" })).toMatch(/no es válido; usa: indispensable, deseable/);
      expect(msg({ puntaje: "diez" })).toMatch(/debe ser de tipo numero/);
      expect(msg({ otro: "x" })).toMatch(/no está declarado en el proyecto; declarados: clasificacion, puntaje/);
    } finally {
      writeFileSync(f, JSON.stringify(meta));
    }
  });

  test("una declaración mal formada es un error", () => {
    const f = join(dir, "proyecto.json");
    const meta = JSON.parse(readFileSync(f, "utf8"));
    writeFileSync(f, JSON.stringify({ ...meta, atributos: { x: { tipo: "inventado" } } }));
    try {
      expect(() => W.atributosDeclarados(dir)).toThrow(/necesita un "tipo"/);
    } finally {
      writeFileSync(f, JSON.stringify(meta));
    }
  });
});

describe("fuentes", () => {
  const contenido = "# Anexo\n10.9 Informe configurable de gastos.\n";

  test("importar copia el archivo y lo registra con su hash", () => {
    const origen = join(raiz, "anexo.md");
    writeFileSync(origen, contenido);
    const ruta = p.importar(origen, "documento");
    expect(ruta).toMatch(/^imports\/documentos\/.*-anexo\.md$/);
    const f = p.fuentes().find((x) => x.ruta === ruta)!;
    expect(f).toMatchObject({ tipo: "documento", bytes: Buffer.byteLength(contenido) });
    expect(f.sha256).toBe(createHash("sha256").update(contenido).digest("hex"));
  });

  test("un changeset con referencias las guarda con el texto original copiado del normalizado", () => {
    const ruta = p.normalizar(join(raiz, "anexo.md")).normalizada.ruta;
    const r = p.aplicar({
      motivo: "Extracción del anexo",
      fuente: ruta,
      referencias: { "10.9": { lineas: [3] } },
      ops: [
        { op: "crear", id: "M-INF", tipo: "modulo", titulo: "Informes", padre: null },
        { op: "crear", id: "R-10-9", tipo: "tarea", titulo: "Informe de gastos", padre: "M-INF", fuentes: ["10.9"] },
      ],
    });
    expect(r.errores).toEqual([]);
    const idFuente = p.fuentes().find((x) => x.ruta === ruta)!.id;
    expect(p.changeset(r.changeset!)!.fuente).toBe(idFuente);
    const ref = p.referencias().find((x) => x.ref === "10.9")!;
    expect(ref).toMatchObject({ fuente: idFuente, desde: 3, hasta: 3, celda: null, cita: "10.9 Informe configurable de gastos." });
    expect(p.grafoEn().grafo.get("R-10-9")!.fuentes).toEqual([ref.id]);
    expect(p.historial("R-10-9")[0]!.fuente).toBe(ruta);
  });

  test("una cita que no coincide con las líneas, una línea que no existe y un alias sin definir son errores claros", () => {
    const ruta = p.fuentes().find((x) => x.tipo === "normalizado")!.ruta;
    const base = (referencias: any, fuentes: string[] = ["a"]) =>
      p.aplicar({ motivo: "x", fuente: ruta, referencias, ops: [{ op: "crear", tipo: "tarea", titulo: "T", padre: "M-INF", fuentes }] }, { dryRun: true });
    expect(base({ a: { lineas: [3], cita: "otra cosa" } }).errores[0]!.mensaje).toMatch(/la cita no coincide con las líneas 3-3/);
    expect(base({ a: { lineas: [99] } }).errores[0]!.mensaje).toMatch(/tiene 3 líneas|tiene \d+ líneas/);
    expect(base({ a: { lineas: [3] } }, ["b"]).errores[0]!.mensaje).toMatch(/"b" no está en "referencias"; definidas: a/);
    expect(base({ a: { lineas: [3], cita: "10.9   Informe configurable de gastos." } }).ok).toBe(true); // los espacios no cuentan
  });

  test("una referencia que se define y no se usa es un aviso; las que solo usa una pregunta no", () => {
    const ruta = p.fuentes().find((x) => x.tipo === "normalizado")!.ruta;
    const r = p.aplicar({ motivo: "x", fuente: ruta, referencias: { a: { lineas: [3] } }, ops: [{ op: "crear", tipo: "tarea", titulo: "T", padre: "M-INF" }] }, { dryRun: true });
    expect(r.ok).toBe(true);
    expect(r.advertencias.some((a) => /"a" se define pero no se usa/.test(a.mensaje))).toBe(true);
  });

  test("las referencias solo apuntan a archivos normalizados", () => {
    const original = p.fuentes().find((x) => x.tipo === "documento")!.ruta;
    const r = p.aplicar({ motivo: "x", fuente: original, referencias: { a: { lineas: [1] } }, ops: [{ op: "crear", tipo: "tarea", titulo: "T", padre: "M-INF", fuentes: ["a"] }] }, { dryRun: true });
    expect(r.errores[0]!.mensaje).toMatch(/no es un archivo normalizado/);
  });

  test("una fuente que no existe se rechaza con el modo de arreglarlo", () => {
    const r = p.aplicar({ motivo: "x", fuente: "imports/documentos/no-existe.pdf", ops: [{ op: "crear", tipo: "modulo", titulo: "Z", padre: null }] }, { dryRun: true });
    expect(r.ok).toBe(false);
    expect(r.errores[0]!.mensaje).toMatch(/no está registrada ni existe.*req normalizar/);
  });

  test("no sale de la carpeta del proyecto", () => {
    const r = p.aplicar({ motivo: "x", fuente: "../../etc/passwd", ops: [{ op: "crear", tipo: "modulo", titulo: "Z", padre: null }] }, { dryRun: true });
    expect(r.ok).toBe(false);
  });

  test("un archivo que existe pero no estaba registrado se registra al aplicar, y no en un dry-run", () => {
    const ruta = "imports/transcripciones/reunion.md";
    writeFileSync(join(dir, ruta), "acta");
    const antesN = p.fuentes().length;
    const seco = p.aplicar({ motivo: "r", fuente: ruta, ops: [{ op: "crear", id: "M-R", tipo: "modulo", titulo: "R", padre: null }] }, { dryRun: true });
    expect(seco.ok).toBe(true);
    expect(p.fuentes()).toHaveLength(antesN); // el dry-run no escribe nada
    expect(p.aplicar({ motivo: "r", fuente: ruta, ops: [{ op: "crear", id: "M-R", tipo: "modulo", titulo: "R", padre: null }] }).ok).toBe(true);
    expect(p.fuentes().find((f) => f.ruta === ruta)!.tipo).toBe("transcripcion");
  });

  test("una referencia sin fuente (ni en el changeset ni en la referencia) es un error", () => {
    const r = p.aplicar({ motivo: "x", referencias: { a: { lineas: [1] } }, ops: [{ op: "crear", tipo: "tarea", titulo: "T", padre: "M-INF", fuentes: ["a"] }] }, { dryRun: true });
    expect(r.errores[0]!.mensaje).toMatch(/falta la fuente/);
  });
});

describe("informes", () => {
  test("la trazabilidad agrupa por fuente y lista lo que no tiene", () => {
    const m = modeloTrazabilidad(p);
    expect(m.fuentes.some((f) => f.nodos.some((n: any) => n.id === "R-10-9" && n.ref === "10.9"))).toBe(true);
    expect(m.haySinFuente).toBe(true);
    expect(m.resumen.total).toBeGreaterThan(m.resumen.conFuente);
  });

  test("la especificación trae atributos, fuentes y totales", () => {
    const md = markdownDe(p, { que: "spec" });
    expect(md).toContain("## Totales");
    expect(md).toContain("- **puntaje**: 20");
    expect(md).toContain("**Fuentes**");
    expect(md).toContain("Informe configurable de gastos.");
  });

  test("el informe de cambios muestra el origen y las decisiones incorporadas", () => {
    p.crearBaseline("v1", null);
    const prop = p.crearPropuesta({
      motivo: "Segunda pasada",
      nota: { resumen: "Se fusionan dos informes.", criterios: ["Se deja el más detallado."], pendientes: ["Confirmar con el cliente."] },
      ops: [{ op: "crear", id: "R-10-10", tipo: "tarea", titulo: "Informe de uso", padre: "M-INF" }],
      preguntas: [{ id: "Q1", texto: "¿Se fusionan?", opciones: [{ texto: "Sí" }, { texto: "No" }] }],
    });
    if (!prop.ok) throw new Error("no se creó la propuesta");
    p.responder(prop.propuesta, "Q1", { opcion: "a", texto: "dejar uno solo" }, "ana", "admin");
    const p2 = p.crearPropuesta({ motivo: "Segunda pasada", nota: { resumen: "Se fusionan dos informes.", criterios: ["Se deja el más detallado."], pendientes: ["Confirmar con el cliente."] }, ops: [{ op: "crear", id: "R-10-10", tipo: "tarea", titulo: "Informe de uso", padre: "M-INF" }] }, undefined, { reemplaza: prop.propuesta.id });
    if (!p2.ok) throw new Error("no se creó la segunda");
    expect(p.aprobarPropuesta(p2.propuesta, "ana").resultado!.ok).toBe(true);
    const md = markdownDe(p, { que: "informe", desde: "v1" });
    expect(md).toContain("## Nuevos (1)");
    expect(md).toContain("## Origen de los cambios");
    expect(md).toContain("Se fusionan dos informes.");
    expect(md).toContain("**Criterios**\n\n- Se deja el más detallado.");
    expect(md).toContain("**Pendientes**\n\n- Confirmar con el cliente.");
    expect(md).toContain("**Q1** ¿Se fusionan? → a) Sí — dejar uno solo (ana)");
    expect(markdownDe(p, { que: "alcance", baseline: "v1" })).toContain("**Alcance firmado:** v1");
    expect(markdownDe(p, { que: "propuesta", id: p2.propuesta.id })).toContain("**Estado:** aplicada");
  });

  test("generar escribe el Markdown y el HTML en exports/ sin pisar archivos", async () => {
    const a = await generar(p, { que: "spec", formatos: ["md", "html"] });
    expect(a.map((x) => x.formato)).toEqual(["md", "html"]);
    expect(readFileSync(a[1]!.absoluta, "utf8")).toContain("<h1>Especificación — SGM</h1>");
    const b = await generar(p, { que: "spec" });
    expect(b[0]!.ruta).not.toBe(a[0]!.ruta); // el segundo lleva -2
    const csv = await generar(p, { que: "csv" });
    expect(readFileSync(csv[0]!.absoluta, "utf8")).toContain("puntaje=20");
  });

  test("una plantilla propia del proyecto reemplaza a la incluida", () => {
    mkdirSyncSeguro(join(dir, "plantillas"));
    writeFileSync(join(dir, "plantillas", "especificacion.md"), "Proyecto {{proyecto.nombre}}: {{#nodos}}{{id}} {{/nodos}}");
    expect(markdownDe(p, { que: "spec" })).toMatch(/^Proyecto SGM: M-A /);
  });
});

import { mkdirSync } from "node:fs";
const mkdirSyncSeguro = (d: string) => mkdirSync(d, { recursive: true });
