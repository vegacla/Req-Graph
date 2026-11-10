import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Rol } from "@/api/types";
import { estadoEjemplo, nodo, nodosEjemplo, propuesta, pregunta } from "@/testing/fixtures";
import { entornoFalso } from "@/testing/stores";

vi.mock("@/api/endpoints", async () => {
  const { apiSimulada } = await import("@/testing/stores");
  return { api: apiSimulada() };
});

type Simulada = ReturnType<typeof import("@/testing/stores").apiSimulada>;

/** Módulos nuevos y preferencias aisladas. */
async function entorno(opts: Parameters<typeof entornoFalso>[0] = {}) {
  vi.resetModules();
  const { api } = (await import("@/api/endpoints")) as unknown as { api: Simulada };
  const { reiniciarPreferencias } = await import("./preferences");
  const falso = entornoFalso(opts);
  reiniciarPreferencias(falso.entorno);
  return { api, ...falso };
}

const grafoRespuesta = (extra = {}) => ({
  momento: { changeset: 2, etiqueta: "actual" },
  nodos: nodosEjemplo(),
  diff: null,
  ...extra,
});

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("grafo", () => {
  test("la primera ronda carga estado y grafo; sin cambios no vuelve a pedir el grafo", async () => {
    const { api } = await entorno();
    api.estado.mockResolvedValue(estadoEjemplo({ ultimoSeq: 5 }));
    api.grafo.mockResolvedValue(grafoRespuesta());
    const { useGraph } = await import("./graph");
    const g = useGraph();
    await g.sondear();
    expect(api.grafo).toHaveBeenCalledTimes(1);
    expect(g.grafo.value.nodos.size).toBe(5);
    expect(g.resumen.value).toBe("2 módulos · 2 tareas · 1 eliminados");
    expect(g.estado.pulso).toBe(0);
    await g.sondear();
    expect(api.grafo).toHaveBeenCalledTimes(1);
  });

  test("cuando cambia la base recarga el grafo y marca el pulso en vivo", async () => {
    const { api } = await entorno();
    api.grafo.mockResolvedValue(grafoRespuesta());
    const { useGraph } = await import("./graph");
    const g = useGraph();
    api.estado.mockResolvedValue(estadoEjemplo({ ultimoSeq: 5 }));
    await g.sondear();
    api.estado.mockResolvedValue(estadoEjemplo({ ultimoSeq: 6 }));
    api.grafo.mockResolvedValue(
      grafoRespuesta({
        nodos: [...nodosEjemplo(), nodo("T-9", { padre: "M-B", orden: 9 })],
        momento: { changeset: 3, etiqueta: "actual" },
      }),
    );
    await g.sondear();
    expect(api.grafo).toHaveBeenCalledTimes(2);
    expect(g.estado.pulso).toBe(1);
    expect(g.grafo.value.nodos.has("T-9")).toBe(true);
  });

  test("un momento guardado que ya no existe vuelve a «Actual»; uno que existe se respeta", async () => {
    const { api } = await entorno({
      guardado: { "p.acme/tienda.at": "cs:9", "p.acme/tienda.since": "v1" },
    });
    api.estado.mockResolvedValue(estadoEjemplo());
    api.grafo.mockResolvedValue(grafoRespuesta());
    const { usePreferences } = await import("./preferences");
    const { useGraph } = await import("./graph");
    await useGraph().sondear();
    expect(usePreferences().prefs.at).toBe("");
    expect(usePreferences().prefs.since).toBe("v1");
    expect(api.grafo).toHaveBeenCalledWith("", "v1");
  });

  test("cambiar «Ver» o «Comparar con» pide el grafo con el momento nuevo", async () => {
    const { api } = await entorno();
    api.estado.mockResolvedValue(estadoEjemplo());
    api.grafo.mockResolvedValue(grafoRespuesta());
    const { usePreferences } = await import("./preferences");
    const { useGraph } = await import("./graph");
    const g = useGraph();
    await g.sondear();
    g.observarMomento();
    usePreferences().prefs.at = "v1";
    await vi.advanceTimersByTimeAsync(0);
    expect(api.grafo).toHaveBeenLastCalledWith("v1", "");
  });

  test("una respuesta vieja no pisa a una más nueva", async () => {
    const { api } = await entorno();
    let soltarPrimera!: (v: unknown) => void;
    api.grafo.mockImplementationOnce(() => new Promise((r) => (soltarPrimera = r)));
    api.grafo.mockResolvedValueOnce(grafoRespuesta({ nodos: [nodo("M-NUEVO")] }));
    const { useGraph } = await import("./graph");
    const g = useGraph();
    const lenta = g.recargar();
    await g.recargar();
    soltarPrimera(grafoRespuesta());
    await lenta;
    expect([...g.grafo.value.nodos.keys()]).toEqual(["M-NUEVO"]);
  });
});

describe("selección", () => {
  async function conGrafo(opts?: Parameters<typeof entornoFalso>[0]) {
    const e = await entorno(opts);
    e.api.estado.mockResolvedValue(estadoEjemplo());
    e.api.grafo.mockResolvedValue(grafoRespuesta());
    e.api.historial.mockResolvedValue([]);
    const { useGraph } = await import("./graph");
    await useGraph().sondear();
    const sel = await import("./selection");
    const { usePreferences } = await import("./preferences");
    return { ...e, ...sel, prefs: usePreferences().prefs };
  }

  test("seleccionar abre los ancestros, cierra el panel de propuestas y pide centrar", async () => {
    const { useSelection, pedidoCentrado, prefs } = await conGrafo({
      guardado: { "p.acme/tienda.colapsados": '["M-A"]', "p.acme/tienda.verProp": "1" },
    });
    useSelection().seleccionar("T-1");
    expect(prefs).toMatchObject({ sel: "T-1", verProp: false });
    expect(prefs.colapsados.has("M-A")).toBe(false);
    expect(pedidoCentrado.value).toMatchObject({ id: "T-1" });
    expect(pedidoCentrado.value.n).toBeGreaterThan(0);
  });

  test("seleccionar un eliminado activa «eliminados»; un nodo inexistente se ignora", async () => {
    const { useSelection, prefs } = await conGrafo();
    useSelection().seleccionar("T-2");
    expect(prefs.elim).toBe(true);
    useSelection().seleccionar("no-existe");
    expect(prefs.sel).toBe("T-2");
  });

  test("el historial se pide al elegir un nodo y se pide de nuevo cuando la base cambia", async () => {
    const { useSelection, api, prefs } = await conGrafo();
    const s = useSelection();
    s.observar();
    s.seleccionar("T-1");
    await vi.advanceTimersByTimeAsync(0);
    expect(api.historial).toHaveBeenCalledWith("T-1");
    expect(s.detalle.value?.titulo).toBe("Título T-1");
    expect(prefs.sel).toBe("T-1");
  });
});

describe("propuestas", () => {
  async function conPropuestas(rol: Rol = "admin") {
    const e = await entorno();
    e.api.propuestas.mockResolvedValue([
      propuesta({
        preguntas: [
          pregunta("Q1", { asignadaA: rol }),
          pregunta("Q2", {
            asignadaA: rol,
            estado: "decidida",
            decision: {
              id: 1,
              propuesta: "P-0001",
              pregunta: "Q2",
              tipo: "decision",
              opcion: "a",
              texto: null,
              autor: "c",
              rol: "admin",
              fecha: "",
            },
          }),
        ],
      }),
    ]);
    e.api.estado.mockResolvedValue(estadoEjemplo({ propuestas: 1, anotaciones: 3 }));
    e.api.grafo.mockResolvedValue(grafoRespuesta());
    e.api.anotar.mockResolvedValue({ ok: true, id: 1, fase: "revisar" });
    const { useSession } = await import("./session");
    useSession().estado.rol = rol;
    const { useProposals } = await import("./proposals");
    const { useConfirm } = await import("./confirm");
    const { useToasts } = await import("./toasts");
    const p = useProposals();
    await p.cargar();
    const confirm = useConfirm();
    /** Responde al siguiente diálogo abierto. */
    const contestar = (v: boolean | string | null) =>
      (confirm.estado.actual as { resolver: (x: unknown) => void }).resolver(v);
    return { ...e, p, confirm, contestar, toasts: useToasts(), vm: () => p.vm.value[0]!.preguntas };
  }

  test("decidir exige una opción o un texto (error en línea) y luego guarda, avisa y limpia el borrador", async () => {
    const { p, api, vm, toasts } = await conPropuestas();
    const q1 = vm()[0]!;
    await p.responder(q1);
    expect(p.errores["P-0001/Q1"]).toBe("Elige una opción o escribe un texto.");
    expect(api.anotar).not.toHaveBeenCalled();
    p.borrador(q1.clave).opcion = "a";
    p.borrador(q1.clave).texto = "  de acuerdo ";
    await p.responder(q1);
    expect(api.anotar).toHaveBeenCalledWith("P-0001", "responder", {
      pregunta: "Q1",
      opcion: "a",
      texto: "de acuerdo",
      autor: undefined,
    });
    expect(toasts.visibles.value.map((t) => t.mensaje)).toEqual(["Decisión guardada en Q1"]);
    expect(p.errores["P-0001/Q1"]).toBeUndefined();
    expect(p.hayBorradores).toBe(false);
  });

  test("con el acceso local sin usuarios, el nombre escrito firma la decisión", async () => {
    const { p, api, vm } = await conPropuestas();
    const { useSession } = await import("./session");
    useSession().firmar("Claudio");
    p.borrador("P-0001/Q1").opcion = "b";
    await p.responder(vm()[0]!);
    expect(api.anotar.mock.calls[0]![2]).toMatchObject({ autor: "Claudio" });
  });

  test("el cliente registra una respuesta, no una decisión", async () => {
    const { p, vm, toasts } = await conPropuestas("cliente");
    p.borrador("P-0001/Q1").opcion = "a";
    await p.responder(vm()[0]!);
    expect(toasts.visibles.value[0]!.mensaje).toBe("Respuesta registrada en Q1");
  });

  test("cambiar una decisión ya tomada pide confirmación y, si se cancela, no envía nada", async () => {
    const { p, api, vm, confirm, contestar, toasts } = await conPropuestas();
    const q2 = vm()[1]!;
    expect(q2.formulario).toBeNull();
    p.empezarEdicion(q2);
    expect(p.borrador(q2.clave)).toEqual({ opcion: "a", texto: "" });
    const editable = vm()[1]!;
    expect(editable.formulario?.reabre).toBe(true);
    p.borrador(q2.clave).opcion = "b";
    const enviado = p.responder(editable);
    await vi.advanceTimersByTimeAsync(0);
    expect(confirm.estado.actual).toMatchObject({
      tipo: "confirmar",
      opciones: { titulo: "Cambiar la decisión" },
    });
    contestar(false);
    await enviado;
    expect(api.anotar).not.toHaveBeenCalled();
    expect(p.editando.has(q2.clave)).toBe(true);

    const otra = p.responder(editable);
    await vi.advanceTimersByTimeAsync(0);
    contestar(true);
    await otra;
    expect(api.anotar).toHaveBeenCalledWith(
      "P-0001",
      "responder",
      expect.objectContaining({ pregunta: "Q2", opcion: "b" }),
    );
    expect(toasts.visibles.value.at(-1)!.mensaje).toBe("Decisión de Q2 actualizada");
    expect(p.editando.has(q2.clave)).toBe(false);
  });

  test("cancelar la edición descarta el borrador", async () => {
    const { p, vm } = await conPropuestas();
    p.empezarEdicion(vm()[1]!);
    p.borrador("P-0001/Q2").texto = "algo";
    expect(p.hayBorradores).toBe(true);
    p.cancelarEdicion("P-0001/Q2");
    expect(p.editando.has("P-0001/Q2")).toBe(false);
    expect(p.hayBorradores).toBe(false);
  });

  test("dirigir al cliente se confirma; devolverla al admin, no", async () => {
    const { p, api, vm, contestar, toasts } = await conPropuestas();
    const dirigir = p.redirigir(vm()[0]!, "cliente");
    await vi.advanceTimersByTimeAsync(0);
    contestar(false);
    await dirigir;
    expect(api.anotar).not.toHaveBeenCalled();
    const otra = p.redirigir(vm()[0]!, "cliente");
    await vi.advanceTimersByTimeAsync(0);
    contestar(true);
    await otra;
    expect(api.anotar).toHaveBeenCalledWith(
      "P-0001",
      "redirigir",
      expect.objectContaining({ pregunta: "Q1", a: "cliente" }),
    );
    expect(toasts.visibles.value[0]!.mensaje).toBe("Q1 dirigida al cliente");
    await p.redirigir(vm()[0]!, "admin");
    expect(api.anotar).toHaveBeenCalledTimes(2);
  });

  test("un error del servidor se avisa con un toast que no se cierra solo", async () => {
    const { p, api, vm, toasts } = await conPropuestas();
    api.anotar.mockRejectedValue(new Error("la pregunta Q1 no está dirigida al cliente"));
    p.borrador("P-0001/Q1").opcion = "a";
    await p.responder(vm()[0]!);
    expect(toasts.visibles.value[0]).toMatchObject({
      tono: "peligro",
      mensaje: "la pregunta Q1 no está dirigida al cliente",
    });
    vi.advanceTimersByTime(60_000);
    expect(toasts.visibles.value).toHaveLength(1);
    expect(p.hayBorradores).toBe(true); // lo escrito no se pierde
  });

  test("comentar exige texto; comentar la propuesta usa el diálogo de texto propio", async () => {
    const { p, api, vm, confirm, contestar, toasts } = await conPropuestas();
    await p.comentar(vm()[0]!);
    expect(p.errores["P-0001/Q1"]).toBe("Escribe el comentario.");
    p.borrador("P-0001/Q1").texto = "ojo con esto";
    await p.comentar(vm()[0]!);
    expect(api.anotar).toHaveBeenCalledWith("P-0001", "comentar", {
      pregunta: "Q1",
      texto: "ojo con esto",
      autor: undefined,
    });
    expect(p.borrador("P-0001/Q1").texto).toBe("");

    const c = p.comentarPropuesta("P-0001");
    expect(confirm.estado.actual?.tipo).toBe("texto");
    contestar("comentario general");
    await c;
    expect(api.anotar).toHaveBeenLastCalledWith("P-0001", "comentar", {
      texto: "comentario general",
      autor: undefined,
    });
    const cancelado = p.comentarPropuesta("P-0001");
    contestar(null);
    await cancelado;
    expect(api.anotar).toHaveBeenCalledTimes(2);
    expect(toasts.visibles.value.length).toBeGreaterThan(0);
  });

  test("el sondeo recarga las propuestas solo si el panel está abierto y cambiaron las anotaciones", async () => {
    const { p, api } = await conPropuestas();
    const { usePreferences } = await import("./preferences");
    const { prefs } = usePreferences();
    api.propuestas.mockClear();
    prefs.verProp = false;
    await p.alEstado(estadoEjemplo({ propuestas: 1, anotaciones: 4 }));
    expect(api.propuestas).not.toHaveBeenCalled();
    prefs.verProp = true;
    await p.alEstado(estadoEjemplo({ propuestas: 1, anotaciones: 4 }));
    expect(api.propuestas).not.toHaveBeenCalled(); // mismo conteo
    await p.alEstado(estadoEjemplo({ propuestas: 1, anotaciones: 5 }));
    expect(api.propuestas).toHaveBeenCalledTimes(1);
  });
});

describe("sesión y salida", () => {
  test("cargar guarda quién es el usuario y su token CSRF", async () => {
    const { api } = await entorno();
    api.yo.mockResolvedValue({
      abierto: false,
      nombre: "Ana",
      rol: "cliente",
      csrf: "tok",
      proyectos: ["acme/tienda"],
    });
    const { useSession } = await import("./session");
    const s = useSession();
    await s.cargar();
    expect(s.estado).toMatchObject({
      nombre: "Ana",
      rol: "cliente",
      csrf: "tok",
      abierto: false,
      cargado: true,
    });
    expect(s.esAdmin).toBe(false);
  });

  test("salir con respuestas sin enviar pide confirmación", async () => {
    const { api } = await entorno();
    api.logout.mockResolvedValue({ ok: true });
    const { navegar } = await import("./navegacion");
    const ir = vi.spyOn(navegar, "ir").mockImplementation(() => {});
    const { useProposals } = await import("./proposals");
    const { useConfirm } = await import("./confirm");
    const { salirConConfirmacion } = await import("./salida");
    const c = useConfirm();

    await salirConConfirmacion();
    expect(ir).toHaveBeenCalledWith("/login"); // sin borradores: sale directo

    ir.mockClear();
    useProposals().borrador("P-1/Q1").texto = "a medio escribir";
    const saliendo = salirConConfirmacion();
    expect(c.estado.actual).toMatchObject({
      tipo: "confirmar",
      opciones: { variante: "destructiva" },
    });
    (c.estado.actual as { resolver: (v: boolean) => void }).resolver(false);
    await saliendo;
    expect(ir).not.toHaveBeenCalled();
  });

  test("el workspace recuerda el último proyecto y navega al cambiar", async () => {
    const { api } = await entorno();
    api.proyectos.mockResolvedValue({
      activo: null,
      proyectos: [{ ref: "acme/tienda", clienteNombre: "ACME", nombre: "Tienda" }],
    });
    const { navegar } = await import("./navegacion");
    const ir = vi.spyOn(navegar, "ir").mockImplementation(() => {});
    const { useWorkspace } = await import("./workspace");
    const w = useWorkspace();
    w.iniciar("acme/tienda");
    await w.cargar();
    expect(localStorage.getItem("req.proyecto")).toBe("acme/tienda");
    expect(w.actual?.nombre).toBe("Tienda");
    w.cambiar("beta/app");
    expect(localStorage.getItem("req.proyecto")).toBe("beta/app");
    expect(ir).toHaveBeenCalledWith("/p/beta/app/");
  });
});

describe("sondeo", () => {
  test("cada 3 s pide el estado y avisa a las propuestas; el cierre detiene el intervalo", async () => {
    const { api } = await entorno();
    api.estado.mockResolvedValue(estadoEjemplo());
    api.grafo.mockResolvedValue(grafoRespuesta());
    const { iniciarSondeo } = await import("./sondeo");
    const parar = iniciarSondeo();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.estado).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.estado).toHaveBeenCalledTimes(2);
    parar();
    await vi.advanceTimersByTimeAsync(9000);
    expect(api.estado).toHaveBeenCalledTimes(2);
  });
});
