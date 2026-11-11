import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aplicar } from "../src/servicios/aplicar.ts";
import { Store } from "../src/datos/store.ts";
import { Proyecto } from "../src/servicios/proyecto.ts";
import { csvNodos, markdownDe } from "../src/servicios/informes.ts";
import { crearManejadorWorkspace } from "../src/interfaces/http/servidor.ts";
import * as W from "../src/workspace/workspace.ts";

let raiz: string;
const antes = process.env.REQ_HOME;
const antesDist = process.env.REQ_WEB_DIST;

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "req-ws-"));
  process.env.REQ_HOME = join(raiz, "ws");
  // un build mínimo, para no depender de que web/ui/dist esté compilado
  mkdirSync(join(raiz, "dist"), { recursive: true });
  writeFileSync(join(raiz, "dist", "index.html"), "<!doctype html><title>visor</title>");
  process.env.REQ_WEB_DIST = join(raiz, "dist");
});
afterAll(() => {
  process.env.REQ_HOME = antes;
  process.env.REQ_WEB_DIST = antesDist;
  try {
    rmSync(raiz, { recursive: true, force: true });
  } catch {
    // Windows: el visor mantiene la base abierta
  }
});

describe("workspace", () => {
  test("varios proyectos por cliente, con su estructura de carpetas", () => {
    const a = W.crearProyecto("acme/tienda", { nombre: "Tienda", cliente: "ACME SpA" });
    const b = W.crearProyecto("acme/intranet");
    W.crearProyecto("beta/app");
    expect(a.nuevo).toBe(true);
    expect(b.info.clienteNombre).toBe("ACME SpA");
    expect(W.listarProyectos().map((p) => p.ref)).toEqual(["acme/intranet", "acme/tienda", "beta/app"]);
    for (const sub of ["imports/transcripciones", "imports/correos", "imports/documentos", "imports/propuestas", "exports/informes", "exports/specs", "exports/csv"]) {
      expect(existsSync(join(a.info.dir, sub))).toBe(true);
    }
    expect(W.crearProyecto("acme/tienda").nuevo).toBe(false);
    expect(existsSync(join(W.home(), ".git"))).toBe(true);
  });

  test("resuelve por nombre completo o corto, y rechaza ambiguos e inválidos", () => {
    W.crearProyecto("beta/tienda");
    expect(W.resolverProyecto("beta/app").ref).toBe("beta/app");
    expect(W.resolverProyecto("intranet").ref).toBe("acme/intranet");
    expect(() => W.resolverProyecto("tienda")).toThrow(/ambiguo/);
    expect(() => W.resolverProyecto("nada")).toThrow(/no existe/);
    expect(() => W.crearProyecto("../x")).toThrow(/no es válido/);
    expect(() => W.crearProyecto("solo-uno")).toThrow(/cliente\/proyecto/);
  });

  test("proyecto activo", () => {
    W.fijarActivo("acme/tienda");
    expect(W.proyectoActivo()).toBe("acme/tienda");
  });

  test("importar copia a la carpeta por tipo y no pisa archivos", () => {
    const { dir } = W.infoProyecto("acme/tienda")!;
    const f = join(raiz, "acta.md");
    writeFileSync(f, "hola");
    expect(W.inferirTipoImport("x.json")).toBe("documento");
    expect(W.inferirTipoImport("x.eml")).toBe("correo");
    expect(W.inferirTipoImport("x.pdf")).toBe("documento");
    const r1 = W.importarArchivo(dir, f, "transcripcion");
    const r2 = W.importarArchivo(dir, f, "transcripcion");
    expect(r1).toBe(`imports/transcripciones/${W.fechaHoy()}-acta.md`);
    expect(r2).toBe(`imports/transcripciones/${W.fechaHoy()}-acta-2.md`);
    expect(readFileSync(join(dir, r1), "utf8")).toBe("hola");
  });

  test("exports: informe, spec y csv", () => {
    const s = new Store(":memory:");
    const ok = (input: unknown) => expect(aplicar(s, input).ok).toBe(true);
    ok({ motivo: "kickoff", ops: [
      { op: "crear", ref: "$m", tipo: "modulo", titulo: "Pagos", padre: null },
      { op: "crear", tipo: "tarea", titulo: "Pago con tarjeta, cuotas", padre: "$m", criterios: ["Acepta \"débito\""] },
    ] });
    s.crearBaseline("v1", null, new Date().toISOString());
    ok({ motivo: "seguimiento", ops: [{ op: "crear", tipo: "tarea", titulo: "Pago con transferencia", padre: "M-0001" }] });

    const informe = markdownDe(Proyecto.sobre(s), { que: "informe", desde: "v1" });
    expect(informe).toContain("| 1 | 0 | 0 | 0 |");
    expect(informe).toContain("Pago con transferencia");
    expect(informe).not.toContain("Pago con tarjeta");
    expect(markdownDe(Proyecto.sobre(s), { que: "spec" })).toContain("## Pagos `M-0001`");
    const csv = csvNodos(Proyecto.sobre(s));
    expect(csv).toContain('"Pago con tarjeta, cuotas"');
    expect(csv).toContain('"Acepta ""débito"""');
  });

  test("visor multi-proyecto: índice, páginas y API por proyecto", async () => {
    const info = W.infoProyecto("acme/tienda")!;
    const st = new Store(info.db);
    aplicar(st, { motivo: "m", ops: [{ op: "crear", tipo: "modulo", titulo: "Solo de tienda", padre: null }] });
    st.close();
    new Store(W.infoProyecto("acme/intranet")!.db).close(); // `req proyecto crear` también crea la base
    const h = crearManejadorWorkspace();
    const get = (p: string) => h(new Request("http://x" + p));

    // la raíz decide en el navegador (root.js): el último proyecto guardado, o el activo si no hay o ya no existe
    const paginaRaiz = await get("/");
    expect(paginaRaiz.status).toBe(200);
    const html = await paginaRaiz.text();
    expect(html).toContain('"ok":["acme/intranet","acme/tienda","beta/app"');
    expect(html).toContain('"d":"acme/tienda"');
    expect(html).toContain('<script src="/root.js"></script>');
    const lista = (await (await get("/api/proyectos")).json()) as any;
    expect(lista.proyectos).toHaveLength(4);
    expect((await get("/p/acme/tienda/")).status).toBe(200);
    const g = (await (await get("/p/acme/tienda/api/grafo")).json()) as any;
    expect(g.nodos.map((n: any) => n.titulo)).toEqual(["Solo de tienda"]);
    const otro = (await (await get("/p/acme/intranet/api/grafo")).json()) as any;
    expect(otro.nodos).toEqual([]); // aislamiento entre proyectos
    expect((await get("/p/nadie/nada/api/grafo")).status).toBe(404);
    expect((await h(new Request("http://x/p/acme/tienda/api/grafo", { method: "POST" }))).status).toBe(405);
  });
});
