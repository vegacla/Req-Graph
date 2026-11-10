import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const codigo = readFileSync(join(import.meta.dirname, "..", "public", "root.js"), "utf8");
let ir: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = `<script type="application/json" id="req-destinos">${JSON.stringify({ ok: ["acme/tienda", "beta/app"], d: "acme/tienda" })}</script>`;
  ir = vi.fn();
  vi.stubGlobal("location", { replace: ir, search: "?vista=grafo" });
});
afterEach(() => vi.unstubAllGlobals());

describe("página raíz (root.js)", () => {
  test("abre el último proyecto usado si sigue disponible, conservando la consulta", () => {
    localStorage.setItem("req.proyecto", "beta/app");
    new Function(codigo)();
    expect(ir).toHaveBeenCalledWith("/p/beta/app/?vista=grafo");
  });

  test("si no hay nada guardado, o ya no existe o no es accesible, va al que indica el servidor", () => {
    new Function(codigo)();
    expect(ir).toHaveBeenLastCalledWith("/p/acme/tienda/?vista=grafo");
    localStorage.setItem("req.proyecto", "otro/proyecto");
    new Function(codigo)();
    expect(ir).toHaveBeenLastCalledWith("/p/acme/tienda/?vista=grafo");
  });

  test("sin acceso a localStorage tampoco falla", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    new Function(codigo)();
    expect(ir).toHaveBeenCalledWith("/p/acme/tienda/?vista=grafo");
    vi.restoreAllMocks();
  });
});
