import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { estadoEjemplo, nodosEjemplo } from "@/testing/fixtures";
import { entornoFalso } from "@/testing/stores";

vi.mock("@/api/endpoints", async () => {
  const { apiSimulada } = await import("@/testing/stores");
  return { api: apiSimulada() };
});

type Simulada = ReturnType<typeof import("@/testing/stores").apiSimulada>;

async function entorno(opts: Parameters<typeof entornoFalso>[0] = {}) {
  vi.resetModules();
  const { api } = (await import("@/api/endpoints")) as unknown as { api: Simulada };
  const { reiniciarPreferencias } = await import("./preferences");
  const falso = entornoFalso(opts);
  reiniciarPreferencias(falso.entorno);
  return { api, ...falso };
}

const resultado = (id: string, extra = {}) => ({
  id,
  titulo: `Título ${id}`,
  tipo: "tarea",
  eliminado: false,
  ruta: ["M-A"],
  ...extra,
});

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("búsqueda", () => {
  test("busca al dejar de escribir (140 ms), con el momento actual, y abre los resultados", async () => {
    const { api } = await entorno({ guardado: { "p.acme/tienda.at": "v1" } });
    api.buscar.mockResolvedValue([resultado("T-1"), resultado("T-2", { eliminado: true, ruta: [] })]);
    const { useSearch } = await import("./search");
    const b = useSearch();
    b.escribir("pa");
    b.escribir("pago");
    await vi.advanceTimersByTimeAsync(139);
    expect(api.buscar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(api.buscar).toHaveBeenCalledTimes(1);
    expect(api.buscar).toHaveBeenCalledWith("pago", "v1");
    expect(b.estado).toMatchObject({ abierto: true, activo: 0 });
    expect(b.estado.resultados.map((r) => r.ruta)).toEqual(["M-A", "raíz"]);
  });

  test("un texto vacío cierra y limpia; una respuesta vieja no pisa a la nueva", async () => {
    const { api } = await entorno();
    let soltar!: (v: unknown) => void;
    api.buscar.mockImplementationOnce(() => new Promise((r) => (soltar = r)));
    api.buscar.mockResolvedValueOnce([resultado("T-9")]);
    const { useSearch } = await import("./search");
    const b = useSearch();
    b.escribir("uno");
    await vi.advanceTimersByTimeAsync(150);
    b.escribir("uno dos");
    await vi.advanceTimersByTimeAsync(150);
    soltar([resultado("T-1")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(b.estado.resultados.map((r) => r.id)).toEqual(["T-9"]);
    b.escribir("  ");
    await vi.advanceTimersByTimeAsync(150);
    expect(b.estado).toMatchObject({ resultados: [], abierto: false });
  });

  test("las flechas se quedan dentro de la lista, Enter elige el activo y un clic elige ese", async () => {
    const { api } = await entorno();
    api.estado.mockResolvedValue(estadoEjemplo());
    api.grafo.mockResolvedValue({
      momento: { changeset: 2, etiqueta: "actual" },
      nodos: nodosEjemplo(),
      diff: null,
    });
    api.historial.mockResolvedValue([]);
    api.buscar.mockResolvedValue([resultado("T-1"), resultado("T-3")]);
    const { useGraph } = await import("./graph");
    await useGraph().sondear();
    const { usePreferences } = await import("./preferences");
    const { useSearch } = await import("./search");
    const b = useSearch();
    b.escribir("t");
    await vi.advanceTimersByTimeAsync(150);
    b.mover(-1);
    expect(b.estado.activo).toBe(0);
    b.mover(1);
    b.mover(1);
    expect(b.estado.activo).toBe(1);
    b.elegir(null);
    expect(usePreferences().prefs.sel).toBe("T-3");
    expect(b.estado.abierto).toBe(false);
    b.abrir();
    expect(b.estado.abierto).toBe(true);
    b.elegir("T-1");
    expect(usePreferences().prefs.sel).toBe("T-1");
    b.cerrar();
    expect(b.estado.abierto).toBe(false);
  });

  test("un error de red cierra la lista sin romper nada", async () => {
    const { api } = await entorno();
    api.buscar.mockRejectedValue(new Error("sin red"));
    const { useSearch } = await import("./search");
    const b = useSearch();
    b.escribir("x");
    await vi.advanceTimersByTimeAsync(150);
    expect(b.estado.abierto).toBe(false);
  });
});

describe("diseño: arrastre y teclado", () => {
  test("arrastrar calcula el ancho desde el borde derecho y solo guarda al soltar", async () => {
    localStorage.clear();
    vi.resetModules();
    const { useLayoutPrefs } = await import("./layout");
    const l = useLayoutPrefs();
    const caja = { right: 1400, width: 1400 };
    expect(l.arrastrar(1000, caja)).toBe(400);
    expect(localStorage.getItem("req.panelW")).toBeNull();
    l.arrastrar(900, caja);
    expect(l.terminarArrastre(1400)).toBe(500);
    expect(localStorage.getItem("req.panelW")).toBe("500");
    expect(l.paso(1, 1400)).toBe(524);
    expect(l.paso(-1, 1400)).toBe(500);
  });
});

describe("arranque", () => {
  test("toma el proyecto de la URL, carga la sesión y los datos, y deja el título del proyecto", async () => {
    const { api } = await entorno();
    api.yo.mockResolvedValue({
      abierto: true,
      nombre: null,
      rol: "admin",
      csrf: "",
      proyectos: [],
    });
    api.proyectos.mockResolvedValue({
      activo: null,
      proyectos: [{ ref: "acme/tienda", clienteNombre: "ACME", nombre: "Tienda" }],
    });
    api.estado.mockResolvedValue(estadoEjemplo());
    api.grafo.mockResolvedValue({
      momento: { changeset: 2, etiqueta: "actual" },
      nodos: nodosEjemplo(),
      diff: null,
    });
    api.historial.mockResolvedValue([]);
    const { iniciarApp } = await import("./app");
    const { baseActual } = await import("@/api/client");
    const parar = await iniciarApp("/p/acme/tienda/");
    await vi.advanceTimersByTimeAsync(0);
    expect(baseActual()).toBe("/p/acme/tienda");
    const { useSession } = await import("./session");
    expect(useSession().estado.cargado).toBe(true);
    expect(api.estado).toHaveBeenCalled();
    expect(document.title).toBe("Tienda · Req-Graph");
    parar();
  });
});
