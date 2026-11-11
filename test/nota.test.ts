import { describe, expect, test } from "bun:test";
import { LIMITES } from "../src/dominio/limites.ts";
import { Proyecto } from "../src/servicios/proyecto.ts";

const op = { op: "crear", tipo: "modulo", titulo: "Informes", padre: null };
const errores = (p: Proyecto, cs: object) => p.aplicar({ ops: [op], ...cs }, { dryRun: true }).errores.map((e) => e.mensaje);
const una = (n: number) => "a".repeat(n);

describe("el motivo es el titular: una línea de hasta 140 caracteres", () => {
  const p = Proyecto.enMemoria();

  test("acepta justo el límite", () => {
    expect(errores(p, { motivo: una(LIMITES.motivo) })).toEqual([]);
  });

  test("rechaza más largo, y dice dónde va el resto", () => {
    const e = errores(p, { motivo: una(LIMITES.motivo + 1) });
    expect(e).toHaveLength(1);
    expect(e[0]).toMatch(/141 caracteres y el máximo es 140/);
    expect(e[0]).toMatch(/mueve el detalle a "nota"/);
  });

  test("rechaza saltos de línea", () => {
    expect(errores(p, { motivo: "uno\ndos" })[0]).toMatch(/una sola línea/);
  });
});

describe("la nota: resumen, criterios y pendientes", () => {
  test("se guarda normalizada y vuelve en el changeset y en el historial", () => {
    const p = Proyecto.enMemoria();
    const r = p.aplicar({
      motivo: "Extracción del anexo",
      nota: { resumen: "  Se extrajeron 140 requerimientos.  ", criterios: ["Clasificación releyendo el PDF.", " "], pendientes: ["Confirmar 13.38."] },
      ops: [{ ...op, id: "M-A" }],
    });
    expect(r.ok).toBe(true);
    const nota = { resumen: "Se extrajeron 140 requerimientos.", criterios: ["Clasificación releyendo el PDF."], pendientes: ["Confirmar 13.38."] };
    expect(p.changeset(r.changeset!)!.nota).toEqual(nota);
    expect(p.historial("M-A")[0]!.nota).toEqual(nota);
  });

  test("sin nota (o vacía) queda en null", () => {
    const p = Proyecto.enMemoria();
    const a = p.aplicar({ motivo: "a", ops: [{ ...op, id: "M-A" }] });
    const b = p.aplicar({ motivo: "b", nota: { criterios: [], pendientes: [], resumen: " " }, ops: [{ ...op, id: "M-B" }] });
    expect(p.changeset(a.changeset!)!.nota).toBeNull();
    expect(p.changeset(b.changeset!)!.nota).toBeNull();
  });

  test("valida la forma y los límites, con mensajes que dicen cómo arreglarlo", () => {
    const p = Proyecto.enMemoria();
    const e = (nota: unknown) => errores(p, { motivo: "m", nota }).join("|");
    expect(e("texto")).toMatch(/"nota" debe ser un objeto/);
    expect(e({ detalle: "x" })).toMatch(/clave desconocida en "nota": "detalle"; válidas: resumen, criterios, pendientes/);
    expect(e({ resumen: una(LIMITES.resumen + 1) })).toMatch(/"nota.resumen" tiene 401 caracteres y el máximo es 400/);
    expect(e({ resumen: "a\nb" })).toMatch(/una sola línea/);
    expect(e({ criterios: "uno" })).toMatch(/"nota.criterios" debe ser una lista de textos/);
    expect(e({ pendientes: ["ok", una(LIMITES.itemNota + 1)] })).toMatch(/"nota.pendientes\[1\]" tiene 301 caracteres.*Una frase por elemento/);
    expect(e({ resumen: una(LIMITES.resumen), criterios: [una(LIMITES.itemNota)] })).toBe("");
  });

  test("una propuesta conserva su nota y se la pasa al changeset al aplicarse", () => {
    const p = Proyecto.enMemoria();
    const r = p.crearPropuesta({ motivo: "Extracción", nota: { resumen: "Resumen.", pendientes: ["Algo."] }, ops: [{ ...op, id: "M-A" }] });
    if (!r.ok) throw new Error("no se creó");
    expect(r.propuesta.changeset.nota).toEqual({ resumen: "Resumen.", criterios: [], pendientes: ["Algo."] });
    const ap = p.aprobarPropuesta(p.buscarPropuesta("P-0001")!, "ana");
    expect(p.changeset(ap.resultado!.changeset!)!.nota).toEqual({ resumen: "Resumen.", criterios: [], pendientes: ["Algo."] });
  });
});

describe("los demás textos largos también son una frase", () => {
  const p = Proyecto.enMemoria();

  test("la razón de eliminar (200)", () => {
    p.aplicar({ motivo: "a", ops: [{ ...op, id: "M-A" }] });
    const r = p.aplicar({ motivo: "b", ops: [{ op: "eliminar", id: "M-A", razon: una(LIMITES.razon + 1) }] }, { dryRun: true });
    expect(r.errores[0]!.mensaje).toMatch(/"razon" tiene 201 caracteres y el máximo es 200.*nota del changeset/);
    expect(p.aplicar({ motivo: "b", ops: [{ op: "eliminar", id: "M-A", razon: una(LIMITES.razon) }] }, { dryRun: true }).ok).toBe(true);
  });

  test("el contexto de una pregunta (200) y la nota de un triage (200)", () => {
    const base = { motivo: "m", ops: [{ ...op, titulo: "Seguridad", id: "M-X" }] };
    const pregunta = (contexto: string) => p.crearPropuesta({ ...base, preguntas: [{ texto: "¿?", contexto }] });
    const mala = pregunta(una(LIMITES.contexto + 1));
    expect(mala.ok).toBe(false);
    expect(mala.resultado.errores.map((e) => e.mensaje).join()).toMatch(/"contexto" tiene 201 caracteres.*"refs"/);
    expect(pregunta(una(LIMITES.contexto)).ok).toBe(true);

    const q = Proyecto.enMemoria();
    q.aplicar({ motivo: "a", ops: [{ op: "crear", id: "R-1", tipo: "modulo", titulo: "Informe de gastos", padre: null }] });
    const dup = { motivo: "m", ops: [{ op: "crear", id: "R-2", tipo: "modulo", titulo: "Informe de gastos", padre: null }] };
    const triage = (nota: string) => q.crearPropuesta({ ...dup, triage: [{ nodo: "R-2", otro: "R-1", veredicto: "distintos", nota }] });
    const t = triage(una(LIMITES.notaTriage + 1));
    expect(t.ok).toBe(false);
    expect(t.resultado.errores.map((e) => e.mensaje).join()).toMatch(/"nota" tiene 201 caracteres/);
    expect(triage(una(LIMITES.notaTriage)).ok).toBe(true);
  });
});
