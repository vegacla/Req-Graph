import { beforeEach, describe, expect, test } from "bun:test";
import { aplicar } from "../src/servicios/aplicar.ts";
import { grafoEn, historial } from "../src/servicios/consultas.ts";
import { buscar, diferencias } from "../src/dominio/consultas.ts";
import { Store } from "../src/datos/store.ts";
import { Proyecto } from "../src/servicios/proyecto.ts";
import { crearManejador } from "../src/interfaces/http/servidor.ts";

let s: Store;
const ok = (input: unknown) => {
  const r = aplicar(s, input);
  if (!r.ok) throw new Error(JSON.stringify(r.errores));
  return r;
};

beforeEach(() => {
  s = new Store(":memory:");
  ok({
    motivo: "kickoff",
    ops: [
      { op: "crear", ref: "$a", tipo: "modulo", titulo: "Reportes", padre: null },
      { op: "crear", tipo: "tarea", titulo: "Exportar a Excel", padre: "$a" },
      { op: "crear", ref: "$b", tipo: "modulo", titulo: "Usuarios", padre: null },
      { op: "crear", tipo: "tarea", titulo: "Recuperar contraseña", padre: "$b" },
    ],
  });
});

describe("apply", () => {
  test("genera IDs y resuelve refs", () => {
    const { grafo } = grafoEn(s);
    expect([...grafo.nodos.keys()]).toEqual(["M-0001", "T-0001", "M-0002", "T-0002"]);
    expect(grafo.get("T-0001")!.padre).toBe("M-0001");
  });

  test("motivo obligatorio", () => {
    const r = aplicar(s, { motivo: " ", ops: [{ op: "crear", tipo: "modulo", titulo: "X", padre: null }] });
    expect(r.ok).toBe(false);
    expect(r.errores[0]!.mensaje).toContain("motivo");
  });

  test("es atómico: un error no escribe nada", () => {
    const antes = s.ultimoSeq();
    const r = aplicar(s, {
      motivo: "x",
      ops: [
        { op: "crear", tipo: "tarea", titulo: "Válida", padre: "M-0001" },
        { op: "crear", tipo: "tarea", titulo: "Inválida", padre: "T-0001" },
      ],
    });
    expect(r.ok).toBe(false);
    expect(r.errores[0]!.op).toBe(1);
    expect(r.errores[0]!.mensaje).toContain("no puede tener hijos");
    expect(s.ultimoSeq()).toBe(antes);
  });

  test("dry-run no escribe", () => {
    const antes = s.ultimoSeq();
    const r = aplicar(s, { motivo: "x", ops: [{ op: "crear", tipo: "tarea", titulo: "Y", padre: "M-0001" }] }, { dryRun: true });
    expect(r.ok).toBe(true);
    expect(r.aplicado).toBe(false);
    expect(s.ultimoSeq()).toBe(antes);
  });

  test("tareas necesitan padre; claves desconocidas fallan", () => {
    expect(aplicar(s, { motivo: "x", ops: [{ op: "crear", tipo: "tarea", titulo: "Y" }] }).ok).toBe(false);
    const r = aplicar(s, { motivo: "x", ops: [{ op: "editar", id: "T-0001", titulos: "a" }] });
    expect(r.errores[0]!.mensaje).toContain("titulos");
  });

  test("no permite ciclos", () => {
    ok({ motivo: "x", ops: [{ op: "crear", ref: "$s", tipo: "modulo", titulo: "Sub", padre: "M-0001" }] });
    const r = aplicar(s, { motivo: "x", ops: [{ op: "mover", id: "M-0001", padre: "M-0003" }] });
    expect(r.ok).toBe(false);
    expect(r.errores[0]!.mensaje).toContain("descendiente");
  });

  test("eliminar módulo con hijos requiere cascada", () => {
    expect(aplicar(s, { motivo: "x", ops: [{ op: "eliminar", id: "M-0001" }] }).ok).toBe(false);
    ok({ motivo: "x", ops: [{ op: "eliminar", id: "M-0001", cascada: true, razon: "fuera de alcance" }] });
    const { grafo } = grafoEn(s);
    expect(grafo.get("T-0001")!.eliminado).toBe(true);
    ok({ motivo: "vuelve", ops: [{ op: "restaurar", id: "M-0001", cascada: true }] });
    expect(grafoEn(s).grafo.get("T-0001")!.eliminado).toBe(false);
  });

  test("tarea → módulo permite desglosar", () => {
    ok({
      motivo: "desglose",
      ops: [
        { op: "editar", id: "T-0001", tipo: "modulo" },
        { op: "crear", tipo: "tarea", titulo: "CSV", padre: "T-0001" },
      ],
    });
    expect(grafoEn(s).grafo.hijos("T-0001").length).toBe(1);
  });

  test("advierte duplicados, incluidos eliminados", () => {
    ok({ motivo: "x", ops: [{ op: "eliminar", id: "T-0002", razon: "no va" }] });
    const r = aplicar(s, { motivo: "x", ops: [{ op: "crear", tipo: "tarea", titulo: "Recuperar contraseñas", padre: "M-0002" }] }, { dryRun: true });
    expect(r.ok).toBe(true);
    expect(r.advertencias[0]!.mensaje).toContain("ELIMINADO");
  });

  test("ID explícito y sugerencias de ID", () => {
    ok({ motivo: "x", ops: [{ op: "crear", id: "m-pagos", tipo: "modulo", titulo: "Pagos", padre: null }] });
    expect(grafoEn(s).grafo.get("M-PAGOS")).toBeTruthy();
    const r = aplicar(s, { motivo: "x", ops: [{ op: "editar", id: "T-1", titulo: "z" }] });
    expect(r.errores[0]!.mensaje).toContain("no existe");
  });
});

describe("historial e inmutabilidad", () => {
  test("el historial sobrevive a la eliminación", () => {
    ok({ motivo: "cambio", ops: [{ op: "editar", id: "T-0001", titulo: "Exportar a XLSX" }] });
    ok({ motivo: "se descarta", ops: [{ op: "eliminar", id: "T-0001", razon: "cliente no lo necesita" }] });
    const h = historial(s, "T-0001");
    expect(h.map((e) => e.op)).toEqual(["crear", "editar", "eliminar"]);
    expect(h[1]!.cambios[0]).toEqual({ campo: "titulo", antes: "Exportar a Excel", despues: "Exportar a XLSX" });
    expect(h[2]!.razon).toBe("cliente no lo necesita");
  });

  test("eventos no se pueden modificar ni borrar", () => {
    expect(() => s.db.exec("UPDATE eventos SET nodo = 'X'")).toThrow();
    expect(() => s.db.exec("DELETE FROM eventos")).toThrow();
  });
});

describe("momentos y diff", () => {
  test("baseline + diff", () => {
    s.crearBaseline("v1", null, new Date().toISOString());
    ok({
      motivo: "reunión 2",
      ops: [
        { op: "crear", tipo: "tarea", titulo: "Exportar PDF", padre: "M-0001" },
        { op: "mover", id: "T-0002", padre: "M-0001" },
        { op: "eliminar", id: "T-0001" },
        { op: "editar", id: "M-0002", estado: "aprobado" },
      ],
    });
    const d = diferencias(grafoEn(s, "v1").grafo, grafoEn(s).grafo);
    const por = Object.fromEntries(d.map((x) => [x.id, x]));
    expect(por["T-0003"]!.tipo).toBe("creado");
    expect(por["T-0001"]!.tipo).toBe("eliminado");
    expect(por["T-0002"]!.movido).toEqual({ desde: "M-0002", hacia: "M-0001" });
    expect(por["M-0002"]!.campos[0]!.campo).toBe("estado");
    expect(grafoEn(s, "v1").grafo.get("T-0001")!.eliminado).toBe(false);
    expect(grafoEn(s, "cs:1").momento.changeset).toBe(1);
  });

  test("búsqueda ignora tildes y encuentra eliminados si se pide", () => {
    ok({ motivo: "x", ops: [{ op: "eliminar", id: "T-0002" }] });
    const g = grafoEn(s).grafo;
    expect(buscar(g, "contrasena").length).toBe(0);
    expect(buscar(g, "contrasena", { incluirEliminados: true })[0]!.nodo.id).toBe("T-0002");
    expect(buscar(g, "excel")[0]!.nodo.id).toBe("T-0001");
  });
});

describe("servidor", () => {
  test("API de solo lectura", async () => {
    const h = crearManejador(Proyecto.sobre(s));
    const g = await (await h(new Request("http://x/api/grafo"))).json();
    expect(g.nodos.length).toBe(4);
    expect((await h(new Request("http://x/api/grafo", { method: "POST" }))).status).toBe(405);
    const hist = await (await h(new Request("http://x/api/nodo/T-0001/historial"))).json();
    expect(hist[0].op).toBe("crear");
  });
});
