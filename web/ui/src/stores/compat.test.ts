// Las preferencias que ya tenían los usuarios con el visor anterior deben seguir valiendo: mismas claves de
// localStorage, mismo formato y la misma precedencia (la URL manda sobre lo guardado).
import { beforeEach, describe, expect, test, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});

/** Lo que el visor anterior dejaba en localStorage (prefijo `req.`). */
const LEGACY = {
  "req.vista": "grafo",
  "req.elim": "1",
  "req.proyecto": "acme/tienda",
  "req.panelW": "520",
  "req.fz.arbol": "1.2",
  "req.fz.panel": "0.9",
  "req.autor": "Claudio",
  "req.p.acme/tienda.at": "v1",
  "req.p.acme/tienda.since": "cs:1",
  "req.p.acme/tienda.sel": "T-1",
  "req.p.acme/tienda.verProp": "1",
  "req.p.acme/tienda.colapsados": '["M-A","M-B"]',
};

describe("compatibilidad con el visor anterior", () => {
  test("las preferencias generales y por proyecto guardadas se aplican tal cual", async () => {
    for (const [k, v] of Object.entries(LEGACY)) localStorage.setItem(k, v);
    const { reiniciarPreferencias, entornoNavegador } = await import("./preferences");
    const { prefs } = reiniciarPreferencias({ ...entornoNavegador("acme/tienda"), search: "", escribirUrl: () => {} })!;
    expect(prefs).toMatchObject({ vista: "grafo", elim: true, at: "v1", since: "cs:1", sel: "T-1", verProp: true });
    expect([...prefs.colapsados]).toEqual(["M-A", "M-B"]);
  });

  test("el ancho del panel, la letra por panel y el autor también", async () => {
    for (const [k, v] of Object.entries(LEGACY)) localStorage.setItem(k, v);
    const { useLayoutPrefs } = await import("./layout");
    const l = useLayoutPrefs();
    expect(l.estado.ancho).toBe(520);
    expect(l.estado.fuente).toEqual({ arbol: 1.2, panel: 0.9 });
    const { useSession } = await import("./session");
    expect(useSession().estado.autor).toBe("Claudio");
  });

  test("un proyecto distinto no hereda lo guardado para otro", async () => {
    for (const [k, v] of Object.entries(LEGACY)) localStorage.setItem(k, v);
    const { reiniciarPreferencias, entornoNavegador } = await import("./preferences");
    const { prefs } = reiniciarPreferencias({ ...entornoNavegador("beta/app"), search: "", escribirUrl: () => {} })!;
    expect(prefs).toMatchObject({ vista: "grafo", elim: true, at: "", since: "", sel: null, verProp: false });
    expect(prefs.colapsados.size).toBe(0);
  });

  test("lo que viene en la URL manda sobre lo guardado, y los valores dañados no rompen", async () => {
    localStorage.setItem("req.p.acme/tienda.colapsados", "{no es json");
    localStorage.setItem("req.vista", "raro");
    localStorage.setItem("req.panelW", "no-es-numero");
    const { reiniciarPreferencias, entornoNavegador } = await import("./preferences");
    const { prefs } = reiniciarPreferencias({
      ...entornoNavegador("acme/tienda"),
      search: "?at=&sel=T-9&elim=0",
      escribirUrl: () => {},
    })!;
    expect(prefs).toMatchObject({ vista: "arbol", at: "", sel: "T-9", elim: false });
    expect(prefs.colapsados.size).toBe(0);
    const { useLayoutPrefs } = await import("./layout");
    expect(useLayoutPrefs().estado.ancho).toBe(400);
  });

  test("la página raíz del servidor lee la misma clave del último proyecto", async () => {
    const { useWorkspace } = await import("./workspace");
    const w = useWorkspace();
    w.iniciar("acme/tienda");
    const { api } = await import("@/api/endpoints");
    vi.spyOn(api, "proyectos").mockResolvedValue({ activo: null, proyectos: [] });
    await w.cargar();
    expect(localStorage.getItem("req.proyecto")).toBe("acme/tienda");
  });
});
