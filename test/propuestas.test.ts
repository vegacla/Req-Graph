import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { grafoEn } from "../src/consultas.ts";
import { Store } from "../src/db.ts";
import * as P from "../src/propuestas.ts";

let dir: string;
let s: Store;

const cambio = (titulo: string) => ({
  motivo: `Reunión: ${titulo}`,
  origen: "imports/transcripciones/x.md",
  ops: [{ op: "crear", tipo: "modulo", titulo, padre: null }],
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "req-prop-"));
  mkdirSync(join(dir, "imports", "changesets"), { recursive: true });
  s = new Store(":memory:");
});

describe("propuestas", () => {
  test("crear valida y deja pendiente, sin tocar el grafo", () => {
    const r = P.crearPropuesta(s, dir, cambio("Reportes"), "claude");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.propuesta.id).toBe("P-0001");
    expect(r.propuesta.changeset.autor).toBe("claude");
    expect(P.pendientes(dir)).toHaveLength(1);
    expect(grafoEn(s).grafo.nodos.size).toBe(0);
  });

  test("una propuesta con errores no se guarda", () => {
    const r = P.crearPropuesta(s, dir, { motivo: "x", ops: [{ op: "crear", tipo: "tarea", titulo: "Suelta", padre: null }] });
    expect(r.ok).toBe(false);
    expect(P.pendientes(dir)).toHaveLength(0);
  });

  test("aplicar escribe, archiva el changeset y mueve la propuesta a procesadas", () => {
    P.crearPropuesta(s, dir, cambio("Reportes"));
    const p = P.buscarPropuesta(dir, "p-1")!;
    const { resultado, archivo } = P.aprobarPropuesta(s, dir, p, "claudio");
    expect(resultado.ok).toBe(true);
    expect(archivo).toBe("imports/changesets/cs-0001.json");
    expect(grafoEn(s).grafo.nodos.size).toBe(1);
    expect(P.pendientes(dir)).toHaveLength(0);
    const hecha = P.buscarPropuesta(dir, "P-0001")!;
    expect(hecha.estado).toBe("aplicada");
    expect(hecha.resolucion).toMatchObject({ changeset: 1, por: "claudio" });
  });

  test("rechazar conserva la propuesta con su razón y los IDs no se reutilizan", () => {
    P.crearPropuesta(s, dir, cambio("Uno"));
    P.rechazarPropuesta(dir, P.buscarPropuesta(dir, "1")!, "el cliente se arrepintió", null);
    const r2 = P.crearPropuesta(s, dir, cambio("Dos"));
    expect(r2.ok && r2.propuesta.id).toBe("P-0002");
    const rech = P.procesadas(dir);
    expect(rech).toHaveLength(1);
    expect(rech[0]!.estado).toBe("rechazada");
    expect(rech[0]!.resolucion?.razon).toBe("el cliente se arrepintió");
    expect(grafoEn(s).grafo.nodos.size).toBe(0);
  });

  test("detecta propuestas desactualizadas y revalida al aplicar", () => {
    P.crearPropuesta(s, dir, { motivo: "a", ops: [{ op: "crear", id: "M-X", tipo: "modulo", titulo: "X", padre: null }] });
    const p = P.pendientes(dir)[0]!;
    expect(P.desactualizada(s, p)).toBe(false);
    // otro cambio crea el mismo ID antes de aprobar
    const otra = P.crearPropuesta(s, dir, { motivo: "b", ops: [{ op: "crear", id: "M-Y", tipo: "modulo", titulo: "Y", padre: null }] });
    expect(otra.ok).toBe(true);
    P.aprobarPropuesta(s, dir, P.pendientes(dir)[1]!, null);
    expect(P.desactualizada(s, P.pendientes(dir)[0]!)).toBe(true);
    // la primera sigue siendo válida; aplicar dos veces el mismo ID falla y la deja pendiente
    P.aprobarPropuesta(s, dir, P.pendientes(dir)[0]!, null);
    const mala = P.crearPropuesta(s, dir, { motivo: "c", ops: [{ op: "crear", id: "M-Z", tipo: "modulo", titulo: "Z", padre: null }] });
    expect(mala.ok).toBe(true);
    const z = P.pendientes(dir)[0]!;
    s.escribir({ motivo: "directo", origen: null, autor: null, fecha: new Date().toISOString() }, [{ nodo: "M-Z", op: "crear", datos: { tipo: "modulo", titulo: "Z", padre: null } }]);
    const { resultado } = P.aprobarPropuesta(s, dir, z, null);
    expect(resultado.ok).toBe(false);
    expect(P.pendientes(dir)).toHaveLength(1);
    expect(readdirSync(join(dir, "imports", "changesets"))).toHaveLength(2);
    rmSync(dir, { recursive: true, force: true });
    expect(existsSync(dir)).toBe(false);
  });
});
