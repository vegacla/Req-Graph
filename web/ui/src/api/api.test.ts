import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./endpoints";
import { ApiError, configurarCliente, query } from "./client";

const respuesta = (cuerpo: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  configurarCliente({ base: "/p/acme/tienda", csrf: "tok", alNoAutorizado: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

describe("cliente HTTP", () => {
  test("las rutas del proyecto llevan su prefijo y las globales no", async () => {
    fetchMock.mockImplementation(() => respuesta({}));
    await api.estado();
    await api.yo();
    await api.proyectos();
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/p/acme/tienda/api/estado", "/api/yo", "/api/proyectos"]);
  });

  test("los POST llevan JSON y el token CSRF", async () => {
    fetchMock.mockImplementation(() => respuesta({ ok: true, id: 1, fase: "lista" }));
    await api.anotar("P-0001", "responder", { pregunta: "Q1", opcion: "a" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/p/acme/tienda/api/propuestas/P-0001/responder");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "content-type": "application/json", "x-csrf": "tok" },
    });
    expect(JSON.parse(init.body)).toEqual({ pregunta: "Q1", opcion: "a" });
  });

  test("el login no lleva el prefijo del proyecto", async () => {
    fetchMock.mockImplementation(() => respuesta({ ok: true, rol: "admin" }));
    await api.login("claudio", "clave");
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/login");
  });

  test("un error trae el mensaje del servidor y su estado", async () => {
    fetchMock.mockImplementation(() => respuesta({ error: "no existe la propuesta P-9" }, 404));
    const e = await api.propuestas().catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ message: "no existe la propuesta P-9", status: 404 });
  });

  test("un 401 avisa para que la aplicación lleve al login", async () => {
    const alNoAutorizado = vi.fn();
    configurarCliente({ alNoAutorizado });
    fetchMock.mockImplementation(() => respuesta({ error: "sesión requerida" }, 401));
    await expect(api.estado()).rejects.toThrow("sesión requerida");
    expect(alNoAutorizado).toHaveBeenCalledTimes(1);
  });

  test("la consulta omite los valores vacíos y codifica el resto", () => {
    expect(query({ at: "", since: "", q: undefined })).toBe("");
    expect(query({ q: "gasto de convenio", deleted: "1", at: "cs:2" })).toBe(
      "?q=gasto+de+convenio&deleted=1&at=cs%3A2",
    );
    fetchMock.mockImplementation(() => respuesta([]));
    void api.buscar("pago", "v1");
    expect(fetchMock.mock.calls.at(-1)![0]).toBe("/p/acme/tienda/api/buscar?q=pago&deleted=1&at=v1");
    void api.historial("T 1");
    expect(fetchMock.mock.calls.at(-1)![0]).toBe("/p/acme/tienda/api/nodo/T%201/historial");
  });
});
