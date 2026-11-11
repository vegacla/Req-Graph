import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AuthStore } from "../src/workspace/auth.ts";
import { Proyecto } from "../src/servicios/proyecto.ts";
import { crearManejador, crearManejadorWorkspace, MENSAJE_SIN_BUILD, protegido } from "../src/interfaces/http/servidor.ts";
import * as W from "../src/workspace/workspace.ts";

let raiz: string;
const antes = process.env.REQ_WEB_DIST;

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "req-dist-"));
  mkdirSync(join(raiz, "dist", "assets"), { recursive: true });
  writeFileSync(join(raiz, "dist", "index.html"), "<!doctype html><title>nuevo</title>");
  writeFileSync(join(raiz, "dist", "login.html"), "<!doctype html><title>login nuevo</title>");
  writeFileSync(join(raiz, "dist", "theme-init.js"), "/* tema */");
  writeFileSync(join(raiz, "dist", "root.js"), "/* raíz */");
  writeFileSync(join(raiz, "dist", "assets", "app-abc123.js"), "console.log(1)");
  writeFileSync(join(raiz, "secreto.txt"), "no se sirve");
  process.env.REQ_WEB_DIST = join(raiz, "dist");
});
afterAll(() => {
  process.env.REQ_WEB_DIST = antes;
  rmSync(raiz, { recursive: true, force: true });
});

const pedir = (app: (r: Request) => Promise<Response>, ruta: string, init?: RequestInit) => app(new Request("http://localhost:3000" + ruta, init));

describe("build del visor (web/ui/dist)", () => {
  test("sirve la página y los assets, con caché larga solo para los que llevan hash", async () => {
    const app = protegido(new AuthStore(":memory:"), crearManejador(Proyecto.enMemoria()));
    expect(await (await pedir(app, "/")).text()).toContain("<title>nuevo</title>");
    const js = await pedir(app, "/assets/app-abc123.js");
    expect(js.status).toBe(200);
    expect(js.headers.get("cache-control")).toContain("immutable");
    expect((await pedir(app, "/theme-init.js")).headers.get("cache-control")).toBe("no-cache");
  });

  test("no sale de la carpeta del build", async () => {
    const app = protegido(new AuthStore(":memory:"), crearManejador(Proyecto.enMemoria()));
    expect((await pedir(app, "/assets/%2e%2e/%2e%2e/secreto.txt")).status).toBe(404);
    expect((await pedir(app, "/assets/no-existe.js")).status).toBe(404);
  });

  test("con el build, la CSP no permite scripts ni estilos incrustados", async () => {
    const app = protegido(new AuthStore(":memory:"), crearManejador(Proyecto.enMemoria()));
    const csp = (await pedir(app, "/api/estado")).headers.get("content-security-policy")!;
    expect(csp).toContain("script-src 'self';");
    expect(csp).not.toContain("unsafe-inline");
  });

  test("con usuarios, los assets y el login son públicos pero la API sigue protegida", async () => {
    const auth = new AuthStore(":memory:");
    await auth.crearUsuario("Claudio", "admin", "clave-larga-123");
    const app = protegido(auth, crearManejador(Proyecto.enMemoria()));
    expect((await pedir(app, "/assets/app-abc123.js")).status).toBe(200);
    expect(await (await pedir(app, "/login")).text()).toContain("login nuevo");
    expect((await pedir(app, "/api/estado")).status).toBe(401);
  });

  test("la raíz no lleva scripts incrustados: los datos van en un bloque JSON y los lee /root.js", async () => {
    const hogar = process.env.REQ_HOME;
    process.env.REQ_HOME = join(raiz, "ws");
    try {
      W.crearProyecto("acme/tienda");
      const app = protegido(new AuthStore(":memory:"), crearManejadorWorkspace());
      const html = await (await pedir(app, "/")).text();
      expect(html).toContain('<script type="application/json" id="req-destinos">{"ok":["acme/tienda"],"d":"acme/tienda"}</script>');
      expect(html).toContain('<script src="/root.js"></script>');
      expect(html).not.toMatch(/<script>/); // sin script incrustado: la CSP lo bloquearía
      expect((await pedir(app, "/root.js")).status).toBe(200);
    } finally {
      process.env.REQ_HOME = hogar;
    }
  });

  test("sin build avisa cómo compilar el visor (503), en la página, el login y la raíz, y la CSP sigue siendo estricta", async () => {
    process.env.REQ_WEB_DIST = join(raiz, "no-existe");
    const hogar = process.env.REQ_HOME;
    process.env.REQ_HOME = join(raiz, "ws");
    try {
      W.crearProyecto("acme/tienda");
      const app = protegido(new AuthStore(":memory:"), crearManejador(Proyecto.enMemoria()));
      const r = await pedir(app, "/");
      expect(r.status).toBe(503);
      expect(await r.text()).toBe(MENSAJE_SIN_BUILD);
      expect(MENSAJE_SIN_BUILD).toContain("bun run web:build");
      expect(r.headers.get("content-security-policy")).not.toContain("unsafe-inline");
      expect((await pedir(protegido(new AuthStore(":memory:"), crearManejadorWorkspace()), "/")).status).toBe(503);
      const auth = new AuthStore(":memory:");
      await auth.crearUsuario("Claudio", "admin", "clave-larga-123");
      expect((await pedir(protegido(auth, crearManejador(Proyecto.enMemoria())), "/login")).status).toBe(503);
      expect((await pedir(app, "/api/estado")).status).toBe(200); // la API no depende del build
    } finally {
      process.env.REQ_WEB_DIST = join(raiz, "dist");
      process.env.REQ_HOME = hogar;
    }
  });
});
