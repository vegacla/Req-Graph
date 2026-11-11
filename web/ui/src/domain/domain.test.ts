import { describe, expect, test } from "vitest";
import { diff, nodo, nodosEjemplo, propuesta } from "@/testing/fixtures";
import { cortar, fecha } from "./format";
import { construirGrafo, contarTareas, esVisible, estadoDiff, hijosVisibles, resumenGrafo, ruta } from "./graph";
import { ajustar, centrarEn, disponer, escalarEn, factorRueda, NH, NW, ZOOM } from "./layout";
import { limitarAncho, limitarFuente, PANEL_W } from "./layoutPrefs";
import { partirMotivo } from "./motivo";
import { avisosVisibles, clavePregunta, contarDescartados, numeroItem } from "./proposals";

const g = () => construirGrafo(nodosEjemplo(), null);

describe("grafo", () => {
  test("agrupa por padre y ordena a los hermanos por orden de creación", () => {
    const grafo = construirGrafo(
      [nodo("T-9", { padre: "M-A", orden: 9 }), nodo("T-1", { padre: "M-A", orden: 1 }), nodo("M-A")],
      null,
    );
    expect(grafo.hijos.get("M-A")!.map((n) => n.id)).toEqual(["T-1", "T-9"]);
    expect(grafo.hijos.get("")!.map((n) => n.id)).toEqual(["M-A"]);
  });

  test("los eliminados solo se ven si se piden o si se acaban de eliminar respecto de la comparación", () => {
    const grafo = g();
    expect(hijosVisibles(grafo, "M-A", false).map((n) => n.id)).toEqual(["T-1"]);
    expect(hijosVisibles(grafo, "M-A", true).map((n) => n.id)).toEqual(["T-1", "T-2"]);
    const comparado = construirGrafo(nodosEjemplo(), [diff("T-2", { tipo: "eliminado" })]);
    expect(esVisible(comparado, comparado.nodos.get("T-2")!, false)).toBe(true);
  });

  test("un nodo que solo cambió de padre cuenta como «movido»", () => {
    const grafo = construirGrafo(nodosEjemplo(), [
      diff("T-1", { movido: { desde: "M-B", hacia: "M-A" } }),
      diff("T-3", {
        movido: { desde: "M-A", hacia: "M-B" },
        campos: [{ campo: "titulo", antes: "a", despues: "b" }],
      }),
      diff("M-A", { tipo: "creado" }),
    ]);
    expect(estadoDiff(grafo, "T-1")).toBe("movido");
    expect(estadoDiff(grafo, "T-3")).toBe("modificado");
    expect(estadoDiff(grafo, "M-A")).toBe("creado");
    expect(estadoDiff(grafo, "M-B")).toBeNull();
  });

  test("ruta devuelve los ancestros desde la raíz y no se cuelga con ciclos", () => {
    const grafo = construirGrafo(
      [nodo("M-A", { padre: "M-B" }), nodo("M-B", { padre: "M-A" }), nodo("T-1", { padre: "M-A" })],
      null,
    );
    expect(ruta(g(), "T-3").map((n) => n.id)).toEqual(["M-B"]);
    expect(ruta(grafo, "T-1").length).toBeLessThanOrEqual(2);
  });

  test("cuenta tareas vivas y resume el grafo", () => {
    expect(contarTareas(g(), "M-A", false)).toBe(1);
    expect(contarTareas(g(), "M-A", true)).toBe(1); // las eliminadas no cuentan nunca
    expect(resumenGrafo(nodosEjemplo())).toEqual({ modulos: 2, tareas: 2, eliminados: 1 });
  });
});

describe("disposición del grafo", () => {
  test("las hojas ocupan filas consecutivas y el padre se centra entre sus hijos", () => {
    const d = disponer(
      construirGrafo(
        [nodo("M-A"), nodo("T-1", { padre: "M-A", orden: 1 }), nodo("T-2", { padre: "M-A", orden: 2 })],
        null,
      ),
      false,
      new Set(),
    );
    const p = Object.fromEntries(d.posiciones.map((x) => [x.id, x]));
    expect(d.posiciones.map((x) => x.id)).toEqual(["M-A", "T-1", "T-2"]); // el padre antes que sus hijos
    expect(p["T-1"]!.y).toBe(0);
    expect(p["T-2"]!.y).toBe(58);
    expect(p["M-A"]!.y).toBe(29);
    expect(p["T-1"]!.x).toBeGreaterThan(p["M-A"]!.x);
    expect(d.aristas.map((a) => a.id).sort()).toEqual(["T-1", "T-2"]);
    expect(d.ancho).toBe(p["T-1"]!.x + NW);
  });

  test("un módulo plegado oculta a sus hijos y los eliminados se dibujan con arista punteada", () => {
    const plegado = disponer(g(), true, new Set(["M-A"]));
    expect(plegado.posiciones.map((p) => p.id)).not.toContain("T-1");
    const con = disponer(g(), true, new Set());
    expect(con.aristas.find((a) => a.id === "T-2")!.eliminada).toBe(true);
  });
});

describe("zoom", () => {
  test("ajustar encaja la disposición con los topes de escala", () => {
    const z = ajustar({ ancho: 1000, alto: 500 }, 600, 400);
    expect(z.k).toBeCloseTo(0.54, 2);
    expect(ajustar({ ancho: 10, alto: 10 }, 600, 400).k).toBe(ZOOM.ajusteMax);
    expect(ajustar({ ancho: 100000, alto: 10 }, 600, 400).k).toBe(ZOOM.ajusteMin);
  });

  test("escalar mantiene fijo el punto bajo el cursor y respeta los límites", () => {
    const z = { k: 1, x: 40, y: 40 };
    const n = escalarEn(z, 2, 200, 100);
    expect(n.k).toBe(2);
    expect(n.x + (200 - z.x) * 2).toBeCloseTo(200 + 0, 5); // el punto (200,100) no se mueve
    expect(escalarEn(z, 1000, 0, 0).k).toBe(ZOOM.max);
    expect(escalarEn(z, 0.0001, 0, 0).k).toBe(ZOOM.min);
    expect(factorRueda(-100)).toBeGreaterThan(1);
  });

  test("centrar lleva la caja al centro y no aleja si el zoom era mayor", () => {
    const z = centrarEn({ k: 0.3, x: 0, y: 0 }, { x: 270, y: 58 }, 800, 600);
    expect(z.k).toBe(0.8);
    expect(z.x + (270 + NW / 2) * z.k).toBeCloseTo(400);
    expect(z.y + (58 + NH / 2) * z.k).toBeCloseTo(300);
    expect(centrarEn({ k: 1.5, x: 0, y: 0 }, { x: 0, y: 0 }, 800, 600).k).toBe(1.5);
  });
});

describe("preferencias de diseño", () => {
  test("el ancho respeta el rango y deja lugar al panel izquierdo", () => {
    expect(limitarAncho(100, 1400)).toBe(PANEL_W.min);
    expect(limitarAncho(5000, 1400)).toBe(PANEL_W.max);
    expect(limitarAncho(900, 800)).toBe(480); // 800 - 320 = 480
    expect(limitarAncho(900, 1000)).toBe(680);
  });
  test("la letra se limita entre 80% y 160%", () => {
    expect(limitarFuente(0.1)).toBe(0.8);
    expect(limitarFuente(3)).toBe(1.6);
    expect(limitarFuente(1.04)).toBe(1.04);
  });
});

describe("propuestas y formato", () => {
  test("los avisos descartados se ocultan salvo con crudo, y se cuentan", () => {
    const p = propuesta();
    expect(avisosVisibles(p.avisos, false).map((a) => a.veredicto)).toEqual(["solape"]);
    expect(avisosVisibles(p.avisos, true)).toHaveLength(2);
    expect(contarDescartados([p, p])).toBe(2);
  });
  test("numeroItem lee el número del anexo y si no, usa el ID", () => {
    expect(numeroItem({ id: "R-1", descripcion: "Anexo Técnico N° 1, ítem 13.19. Clasificación" })).toBe("13.19");
    expect(numeroItem({ id: "R-1", descripcion: "" })).toBe("R-1");
    expect(clavePregunta("P-0001", "Q2")).toBe("P-0001/Q2");
  });
  test("formato", () => {
    expect(cortar("abcdefghij", 5)).toBe("abcd…");
    expect(cortar("abc", 5)).toBe("abc");
    expect(fecha(null)).toBe("");
    expect(fecha("2026-11-05T10:00:00.000Z")).toContain("2026");
  });
});

describe("partirMotivo", () => {
  test("un motivo simple es un solo párrafo, sin decisiones", () => {
    expect(partirMotivo("Reunión 6-nov: agrega retiro en tienda")).toEqual({
      parrafos: ["Reunión 6-nov: agrega retiro en tienda"],
      decisiones: [],
    });
    expect(partirMotivo("")).toEqual({ parrafos: [], decisiones: [] });
  });

  test("separa el bloque «Decisiones incorporadas» con opción, comentario y autor", () => {
    const m = partirMotivo(
      [
        "Extracción del anexo.",
        "Decisiones incorporadas:",
        "- Q1 (P-0003): b) Es lo mismo: dejar un solo requerimiento — Dejar 13.19 que es más detallado — claudio",
        "- Q3 (P-0003): b) Es el mismo indicador: dejar uno solo, configurable — claudio",
      ].join("\n"),
    );
    expect(m.parrafos).toEqual(["Extracción del anexo."]);
    expect(m.decisiones).toEqual([
      {
        pregunta: "Q1",
        desde: "P-0003",
        opcion: { letra: "b", texto: "Es lo mismo: dejar un solo requerimiento" },
        nota: "Dejar 13.19 que es más detallado",
        autor: "claudio",
      },
      {
        pregunta: "Q3",
        desde: "P-0003",
        opcion: { letra: "b", texto: "Es el mismo indicador: dejar uno solo, configurable" },
        nota: null,
        autor: "claudio",
      },
    ]);
  });

  test("un comentario de varias líneas continúa la decisión; respuesta libre y sin autor", () => {
    const m = partirMotivo(
      "x\nDecisiones incorporadas:\n- Q2 (P-0003): b) Igual — 10.9 y 10.10\n13.20 y 13.21 — claudio\n- Q5 (P-0009): Se hace después",
    );
    expect(m.decisiones[0]).toMatchObject({ pregunta: "Q2", nota: "10.9 y 10.10\n13.20 y 13.21", autor: "claudio" });
    expect(m.decisiones[1]).toEqual({ pregunta: "Q5", desde: "P-0009", opcion: null, nota: "Se hace después", autor: null });
  });

  test("un guion largo en el comentario sin autor no se confunde con el autor", () => {
    const m = partirMotivo("Decisiones incorporadas:\n- Q1 (P-1): a) Sí — por la norma vigente");
    expect(m.decisiones[0]).toMatchObject({ nota: "por la norma vigente", autor: null });
  });
});
