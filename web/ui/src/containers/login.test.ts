import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { axe } from "vitest-axe";
import { ApiError } from "@/api/client";
import LoginForm from "@/components/auth/LoginForm.vue";
import { apiSimulada } from "@/testing/stores";

vi.mock("@/api/endpoints", async () => {
  const { apiSimulada } = await import("@/testing/stores");
  return { api: apiSimulada() };
});

type Simulada = ReturnType<typeof apiSimulada>;

afterEach(() => document.body.replaceChildren());

describe("LoginForm", () => {
  test("pide usuario y contraseña con los atributos que esperan los gestores de contraseñas, y emite al enviar", async () => {
    const w = mount(LoginForm, { props: { enviando: false, error: null }, attachTo: document.body });
    const [usuario, clave] = w.findAll("input");
    expect(usuario!.attributes()).toMatchObject({ autocomplete: "username", required: "" });
    expect(clave!.attributes()).toMatchObject({ type: "password", autocomplete: "current-password", required: "" });
    await usuario!.setValue("claudio");
    await clave!.setValue("clave-larga-123");
    await w.find("form").trigger("submit");
    expect(w.emitted("entrar")![0]).toEqual([{ nombre: "claudio", clave: "clave-larga-123" }]);
    expect(
      (await axe(w.element as Element, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } }))
        .violations,
    ).toEqual([]);
  });

  test("mientras envía deshabilita el botón, y un error aparece como alerta", () => {
    const w = mount(LoginForm, { props: { enviando: true, error: "usuario o contraseña incorrectos" } });
    expect(w.find("button").attributes("disabled")).toBeDefined();
    expect(w.find("button").text()).toBe("Entrando…");
    expect(w.find("[role=alert]").text()).toBe("usuario o contraseña incorrectos");
  });
});

describe("LoginView", () => {
  let api: Simulada;
  let ir: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.resetModules();
    api = ((await import("@/api/endpoints")) as unknown as { api: Simulada }).api;
    const { navegar } = await import("@/stores/navegacion");
    ir = vi.spyOn(navegar, "ir").mockImplementation(() => {}) as unknown as ReturnType<typeof vi.fn>;
  });

  async function montar() {
    const { default: LoginView } = await import("./LoginView.vue");
    return mount(LoginView, { attachTo: document.body });
  }

  async function enviar(w: Awaited<ReturnType<typeof montar>>) {
    const [usuario, clave] = w.findAll("input");
    await usuario!.setValue("claudio");
    await clave!.setValue("clave");
    await w.find("form").trigger("submit");
    await flushPromises();
  }

  test("un inicio correcto lleva a la raíz, que reabre el último proyecto", async () => {
    api.login.mockResolvedValue({ ok: true, rol: "admin" });
    const w = await montar();
    await enviar(w);
    expect(api.login).toHaveBeenCalledWith("claudio", "clave");
    expect(ir).toHaveBeenCalledWith("/");
  });

  test("un error del servidor se muestra, no navega y deja volver a intentar", async () => {
    api.login.mockRejectedValue(new ApiError("usuario o contraseña incorrectos", 401));
    const w = await montar();
    await enviar(w);
    expect(w.find("[role=alert]").text()).toBe("usuario o contraseña incorrectos");
    expect(ir).not.toHaveBeenCalled();
    expect(w.find("button").attributes("disabled")).toBeUndefined();
  });

  test("el bloqueo por intentos fallidos se informa tal cual lo dice el servidor", async () => {
    api.login.mockRejectedValue(new ApiError("demasiados intentos; espera unos minutos", 429));
    const w = await montar();
    await enviar(w);
    expect(w.find("[role=alert]").text()).toBe("demasiados intentos; espera unos minutos");
  });
});
