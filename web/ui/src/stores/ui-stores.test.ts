import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { entornoFalso } from "@/testing/stores";

// Cada test arranca con módulos nuevos: los stores guardan su estado a nivel de módulo.
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("preferencias", () => {
  test("la URL manda sobre lo guardado y lo guardado sobre los valores por defecto", async () => {
    const { crearPreferencias } = await import("./preferences");
    const { entorno } = entornoFalso({
      search: "?at=v1&sel=T-9&vista=grafo&elim=1",
      guardado: {
        vista: "arbol",
        elim: "0",
        "p.acme/tienda.at": "cs:2",
        "p.acme/tienda.since": "cs:1",
        "p.acme/tienda.verProp": "1",
        "p.acme/tienda.colapsados": '["M-A"]',
      },
    });
    const { prefs } = crearPreferencias(entorno);
    expect(prefs).toMatchObject({
      at: "v1",
      since: "cs:1",
      sel: "T-9",
      vista: "grafo",
      elim: true,
      verProp: true,
    });
    expect([...prefs.colapsados]).toEqual(["M-A"]);
  });

  test("guarda con las mismas claves del visor anterior y refleja el estado en la URL", async () => {
    const { crearPreferencias } = await import("./preferences");
    const { entorno, almacen, urls } = entornoFalso();
    const { prefs, alternarPlegado } = crearPreferencias(entorno);
    prefs.vista = "grafo";
    prefs.elim = true;
    prefs.at = "v1";
    prefs.sel = "T-1";
    alternarPlegado("M-A");
    expect(almacen.datos.get("vista")).toBe("grafo");
    expect(almacen.datos.get("elim")).toBe("1");
    expect(almacen.datos.get("p.acme/tienda.at")).toBe("v1");
    expect(almacen.datos.get("p.acme/tienda.sel")).toBe("T-1");
    expect(almacen.datos.get("p.acme/tienda.colapsados")).toBe('["M-A"]');
    const q = new URLSearchParams(urls.at(-1));
    expect(Object.fromEntries(q)).toEqual({ at: "v1", sel: "T-1", vista: "grafo", elim: "1" });
    alternarPlegado("M-A");
    expect(prefs.colapsados.size).toBe(0);
  });

  test("una vista inválida vuelve al árbol, y cada proyecto guarda lo suyo", async () => {
    const { crearPreferencias } = await import("./preferences");
    const a = entornoFalso({ ref: "a/uno", search: "?vista=raro" });
    expect(crearPreferencias(a.entorno).prefs.vista).toBe("arbol");
    const b = crearPreferencias({ ...a.entorno, ref: "b/dos", search: "" });
    b.prefs.sel = "T-1";
    expect(a.almacen.datos.get("p.b/dos.sel")).toBe("T-1");
    expect(a.almacen.datos.get("p.a/uno.sel")).toBeUndefined();
  });
});

describe("toasts", () => {
  test("los de éxito se cierran solos a los 4 s; los de error esperan a que se cierren", async () => {
    const { useToasts } = await import("./toasts");
    const t = useToasts();
    t.exito("Guardado");
    const err = t.error("Falló");
    expect(t.visibles.value.map((x) => x.tono)).toEqual(["exito", "peligro"]);
    vi.advanceTimersByTime(3999);
    expect(t.visibles.value).toHaveLength(2);
    vi.advanceTimersByTime(2);
    expect(t.visibles.value.map((x) => x.mensaje)).toEqual(["Falló"]);
    vi.advanceTimersByTime(60_000);
    expect(t.visibles.value).toHaveLength(1);
    t.descartar(err);
    expect(t.visibles.value).toHaveLength(0);
  });

  test("agrupa mensajes idénticos seguidos y reinicia su tiempo", async () => {
    const { useToasts } = await import("./toasts");
    const t = useToasts();
    t.exito("Guardado");
    vi.advanceTimersByTime(3000);
    t.exito("Guardado");
    expect(t.visibles.value).toHaveLength(1);
    expect(t.visibles.value[0]!.repeticiones).toBe(2);
    vi.advanceTimersByTime(3000);
    expect(t.visibles.value).toHaveLength(1);
    vi.advanceTimersByTime(1100);
    expect(t.visibles.value).toHaveLength(0);
  });

  test("muestra como máximo 3 y el resto espera su turno sin gastar su tiempo", async () => {
    const { useToasts } = await import("./toasts");
    const t = useToasts();
    ["a", "b", "c", "d"].forEach((m) => t.exito(m));
    expect(t.visibles.value.map((x) => x.mensaje)).toEqual(["a", "b", "c"]);
    expect(t.pendientes.value).toBe(1);
    vi.advanceTimersByTime(4001);
    expect(t.visibles.value.map((x) => x.mensaje)).toEqual(["d"]);
    vi.advanceTimersByTime(3000);
    expect(t.visibles.value).toHaveLength(1); // a «d» le quedan 1000 ms
    vi.advanceTimersByTime(1100);
    expect(t.visibles.value).toHaveLength(0);
  });

  test("pausar detiene el cierre y reanudar sigue con el tiempo que quedaba", async () => {
    const { useToasts } = await import("./toasts");
    const t = useToasts();
    const id = t.info("Hola");
    vi.advanceTimersByTime(3000);
    t.pausar(id);
    vi.advanceTimersByTime(10_000);
    expect(t.visibles.value).toHaveLength(1);
    t.reanudar(id);
    vi.advanceTimersByTime(900);
    expect(t.visibles.value).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(t.visibles.value).toHaveLength(0);
  });
});

describe("confirmaciones", () => {
  test("confirmar resuelve true o false según lo que se elija", async () => {
    const { useConfirm } = await import("./confirm");
    const c = useConfirm();
    const si = c.confirmar({ titulo: "t", mensaje: "m" });
    expect(c.estado.actual).toMatchObject({
      tipo: "confirmar",
      opciones: { confirmar: "Confirmar", cancelar: "Cancelar", variante: "normal" },
    });
    (c.estado.actual as { resolver: (v: boolean) => void }).resolver(true);
    expect(await si).toBe(true);
    expect(c.estado.actual).toBeNull();
    const no = c.confirmar({ titulo: "t", mensaje: "m", variante: "destructiva" });
    (c.estado.actual as { resolver: (v: boolean) => void }).resolver(false);
    expect(await no).toBe(false);
  });

  test("pedirTexto devuelve el texto o null, y las peticiones simultáneas esperan turno", async () => {
    const { useConfirm } = await import("./confirm");
    const c = useConfirm();
    const primero = c.pedirTexto({ titulo: "a", etiqueta: "Comentario" });
    const segundo = c.confirmar({ titulo: "b", mensaje: "m" });
    expect(c.estado.actual?.tipo).toBe("texto");
    (c.estado.actual as { resolver: (v: string | null) => void }).resolver("hola");
    expect(await primero).toBe("hola");
    expect(c.estado.actual?.tipo).toBe("confirmar");
    (c.estado.actual as { resolver: (v: boolean) => void }).resolver(false);
    expect(await segundo).toBe(false);
  });
});

describe("diseño del panel", () => {
  test("limita y guarda el ancho y la letra con las claves de siempre", async () => {
    localStorage.clear();
    const { useLayoutPrefs } = await import("./layout");
    const l = useLayoutPrefs();
    expect(l.fijarAncho(5000, 1400, true)).toBe(900);
    expect(localStorage.getItem("req.panelW")).toBe("900");
    expect(l.restablecerAncho(1400)).toBe(400);
    expect(l.cambiarFuente("panel", 1)).toBe(1.1);
    expect(l.cambiarFuente("panel", 1)).toBe(1.2);
    expect(localStorage.getItem("req.fz.panel")).toBe("1.2");
    expect(l.cambiarFuente("panel", 0)).toBe(1);
    for (let i = 0; i < 20; i++) l.cambiarFuente("arbol", -1);
    expect(l.estado.fuente.arbol).toBe(0.8);
  });
});
