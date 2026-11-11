import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AuthStore, puedeVer } from "../src/workspace/auth.ts";
import { Store } from "../src/datos/store.ts";
import { Proyecto } from "../src/servicios/proyecto.ts";
import * as P from "../src/servicios/propuestas.ts";
import { crearManejador, protegido } from "../src/interfaces/http/servidor.ts";

let dir: string;
let st: Store;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "req-auth-"));
  mkdirSync(join(dir, "imports", "changesets"), { recursive: true });
  st = new Store(join(dir, "req-graph.db"));
  P.crearPropuesta(st, {
    motivo: "Reunión secreta con el cliente",
    ops: [
      { op: "crear", tipo: "modulo", id: "M-REP", titulo: "Reportes", padre: null, descripcion: "Anexo, ítem 1.1. «El software debe generar informes»" },
      { op: "crear", tipo: "tarea", id: "R-INT", titulo: "Margen interno", padre: "M-REP", descripcion: "Texto solo del equipo" },
    ],
    preguntas: [
      { id: "Q1", texto: "¿Formato del informe?", refs: ["M-REP"], opciones: [{ id: "a", texto: "PDF" }, { id: "b", texto: "Excel" }] },
      { id: "Q2", texto: "Pregunta interna del equipo", refs: ["R-INT"], libre: true },
    ],
  });
});
afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows: la base sigue abierta
  }
});

const CLAVE = "clave-larga-123";

describe("usuarios y sesiones", () => {
  test("crea usuarios con clave hasheada, verifica y distingue roles", async () => {
    const a = new AuthStore(":memory:");
    expect(a.hayUsuarios()).toBe(false);
    await a.crearUsuario("Claudio", "admin", CLAVE);
    const c = await a.crearUsuario("Ana", "cliente", CLAVE, ["acme/tienda"]);
    expect(a.hayUsuarios()).toBe(true);
    expect((a.db.query("SELECT hash FROM usuarios WHERE nombre = 'Ana'").get() as any).hash).toStartWith("$argon2id$");
    expect((await a.verificar("claudio", CLAVE))?.rol).toBe("admin"); // el nombre no distingue mayúsculas
    expect(await a.verificar("Claudio", "otra-clave-larga")).toBeNull();
    expect(await a.verificar("nadie", CLAVE)).toBeNull();
    expect(puedeVer(c, "acme/tienda")).toBe(true);
    expect(puedeVer(c, "acme/intranet")).toBe(false);
    expect(puedeVer(a.usuario("Claudio")!, "lo-que-sea/x")).toBe(true);
    await expect(a.crearUsuario("Ana", "cliente", CLAVE)).rejects.toThrow(/ya existe/);
    await expect(a.crearUsuario("Luis", "cliente", "corta")).rejects.toThrow(/al menos/);
  });

  test("desactivar o cambiar la clave cierra las sesiones; no se puede dejar sin admin", async () => {
    const a = new AuthStore(":memory:");
    await a.crearUsuario("Claudio", "admin", CLAVE);
    const u = await a.crearUsuario("Ana", "cliente", CLAVE);
    const s1 = a.crearSesion(u);
    expect(a.sesion(s1.token)?.usuario.nombre).toBe("Ana");
    await a.cambiarClave("Ana", "otra-clave-larga");
    expect(a.sesion(s1.token)).toBeNull();
    const s2 = a.crearSesion(u);
    a.activar("Ana", false);
    expect(a.sesion(s2.token)).toBeNull();
    expect(await a.verificar("Ana", "otra-clave-larga")).toBeNull();
    expect(() => a.activar("Claudio", false)).toThrow(/único admin/);
    // el token solo se guarda como hash
    expect((a.db.query("SELECT COUNT(*) AS n FROM sesiones WHERE token_hash = ?").get(s2.token) as any).n).toBe(0);
  });
});

describe("visor con sesión", () => {
  const pedir = (app: (r: Request) => Promise<Response>, ruta: string, init: RequestInit = {}) => app(new Request("http://localhost:3000" + ruta, init));
  const entrar = async (app: (r: Request) => Promise<Response>, nombre: string, clave = CLAVE) => {
    const r = await pedir(app, "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre, clave }) });
    return { r, cookie: (r.headers.get("set-cookie") ?? "").split(";")[0]! };
  };

  test("modo local abierto: solo desde esta máquina y sin pasar por un proxy", async () => {
    const app = protegido(new AuthStore(":memory:"), crearManejador(Proyecto.sobre(st), "acme/tienda"));
    expect((await pedir(app, "/api/estado")).status).toBe(200);
    expect((await pedir(app, "/api/yo").then((r) => r.json())) as any).toMatchObject({ abierto: true, rol: "admin" });
    expect((await app(new Request("http://visor.midominio.cl/api/estado"))).status).toBe(403);
    expect((await pedir(app, "/api/estado", { headers: { "x-forwarded-for": "8.8.8.8" } })).status).toBe(403);
  });

  test("con usuarios todo exige sesión, y la cookie va HttpOnly + SameSite", async () => {
    const auth = new AuthStore(":memory:");
    await auth.crearUsuario("Claudio", "admin", CLAVE);
    const app = protegido(auth, crearManejador(Proyecto.sobre(st), "acme/tienda"));
    expect((await pedir(app, "/api/estado")).status).toBe(401);
    const pag = await pedir(app, "/");
    expect(pag.status).toBe(302);
    expect(pag.headers.get("location")).toContain("/login");
    expect((await pedir(app, "/login")).status).toBe(200);

    expect((await entrar(app, "Claudio", "mala-clave-larga")).r.status).toBe(401);
    const { r, cookie } = await entrar(app, "Claudio");
    expect(r.status).toBe(200);
    const sc = r.headers.get("set-cookie")!;
    expect(sc).toContain("HttpOnly");
    expect(sc).toContain("SameSite=Strict");
    expect(sc).not.toContain("Secure"); // en http local no
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect((await pedir(app, "/api/estado", { headers: { cookie } })).status).toBe(200);

    // detrás de un proxy HTTPS la cookie sale Secure con prefijo __Host- y se envía HSTS
    const seg = await app(new Request("http://localhost:3000/api/login", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-proto": "https" }, body: JSON.stringify({ nombre: "Claudio", clave: CLAVE }) }));
    expect(seg.headers.get("set-cookie")).toMatch(/^__Host-rg=.*Secure/);
    expect(seg.headers.get("strict-transport-security")).toBeTruthy();
  });

  test("los POST exigen el token CSRF y un origen propio", async () => {
    const auth = new AuthStore(":memory:");
    await auth.crearUsuario("Claudio", "admin", CLAVE);
    const app = protegido(auth, crearManejador(Proyecto.sobre(st), "acme/tienda"));
    const { cookie } = await entrar(app, "Claudio");
    const csrf = ((await (await pedir(app, "/api/yo", { headers: { cookie } })).json()) as any).csrf as string;
    const post = (h: Record<string, string>) =>
      pedir(app, "/api/propuestas/P-0001/comentar", { method: "POST", headers: { "content-type": "application/json", cookie, ...h }, body: JSON.stringify({ texto: "nota", autor: "otro" }) });
    expect((await post({})).status).toBe(403); // sin token
    expect((await post({ "x-csrf": csrf, origin: "http://malo.example" })).status).toBe(403);
    expect((await post({ "x-csrf": csrf, origin: "http://localhost:3000" })).status).toBe(200);
    // el autor sale de la sesión, no de lo que diga la petición
    const ultima = st.anotaciones("P-0001").at(-1)!;
    expect(ultima).toMatchObject({ autor: "Claudio", rol: "admin" });

    expect((await pedir(app, "/api/logout", { method: "POST", headers: { cookie, "x-csrf": csrf } })).status).toBe(200);
    expect((await pedir(app, "/api/estado", { headers: { cookie } })).status).toBe(401);
  });

  test("el cliente solo ve las preguntas que se le dirigieron, sin decisiones ni comentarios internos", async () => {
    const auth = new AuthStore(":memory:");
    await auth.crearUsuario("Claudio", "admin", CLAVE);
    await auth.crearUsuario("Ana", "cliente", CLAVE, ["acme/tienda"]);
    await auth.crearUsuario("Beto", "cliente", CLAVE, ["otro/proyecto"]);
    const app = protegido(auth, crearManejador(Proyecto.sobre(st), "acme/tienda"));
    const admin = await entrar(app, "Claudio");
    const ana = await entrar(app, "Ana");
    const beto = await entrar(app, "Beto");
    const csrf = async (c: string) => ((await (await pedir(app, "/api/yo", { headers: { cookie: c } })).json()) as any).csrf as string;
    const como = async (c: { cookie: string }, ruta: string, cuerpo: unknown) =>
      pedir(app, `/api/propuestas/P-0001/${ruta}`, { method: "POST", headers: { "content-type": "application/json", cookie: c.cookie, "x-csrf": await csrf(c.cookie) }, body: JSON.stringify(cuerpo) });
    const ver = async (c: { cookie: string }) => (await (await pedir(app, "/api/propuestas", { headers: { cookie: c.cookie } })).json()) as any[];

    // antes de dirigirle nada, Ana no ve ninguna propuesta; las propuestas ni cuentan en su estado
    expect(await ver(ana)).toEqual([]);
    expect(((await (await pedir(app, "/api/estado", { headers: { cookie: ana.cookie } })).json()) as any).propuestas).toBe(0);

    expect((await como(admin, "redirigir", { pregunta: "Q1", a: "cliente", nota: "pregúntale al cliente" })).status).toBe(200);
    await como(admin, "comentar", { pregunta: "Q1", texto: "interno: no ofrecer Excel" });
    await como(admin, "comentar", { texto: "interno: presupuesto limitado" });

    const vistaAna = await ver(ana);
    expect(vistaAna).toHaveLength(1);
    expect(vistaAna[0].preguntas.map((v: any) => v.pregunta.id)).toEqual(["Q1"]); // Q2 es del admin
    expect(vistaAna[0].cambios).toEqual([]);
    // los ítems afectados llegan con su texto original, pero solo los de las preguntas que se le dirigieron
    expect(Object.keys(vistaAna[0].items)).toEqual(["M-REP"]);
    expect(vistaAna[0].items["M-REP"].descripcion).toContain("«El software debe generar informes»");
    const vistaAdmin = await ver(admin);
    expect(Object.keys(vistaAdmin[0].items).sort()).toEqual(["M-REP", "R-INT"]);
    expect(vistaAna[0].motivo).not.toContain("secreta");
    expect(JSON.stringify(vistaAna)).not.toContain("interno:");

    // Ana responde Q1 (no es decisión), pero no toca Q2 ni redirige
    expect((await como(ana, "responder", { pregunta: "Q1", opcion: "b" })).status).toBe(200);
    expect((await como(ana, "responder", { pregunta: "Q2", texto: "x" })).status).toBe(400);
    expect((await como(ana, "redirigir", { pregunta: "Q1", a: "admin" })).status).toBe(403);
    expect((await como(ana, "comentar", { texto: "general" })).status).toBe(400);
    expect(st.anotaciones("P-0001").filter((a) => a.rol === "cliente")).toHaveLength(1);
    expect(st.anotaciones("P-0001").find((a) => a.tipo === "respuesta")).toMatchObject({ autor: "Ana", rol: "cliente" });

    // la decisión del admin no se le muestra al cliente
    await como(admin, "responder", { pregunta: "Q1", opcion: "a" });
    const q1 = (await ver(ana))[0].preguntas[0];
    expect(q1.estado).toBe("decidida");
    expect(q1.decision).toBeNull();

    // Beto no tiene este proyecto asignado
    expect((await pedir(app, "/api/estado", { headers: { cookie: beto.cookie } })).status).toBe(403);
    expect((await como(beto, "comentar", { pregunta: "Q1", texto: "intruso" })).status).toBe(403);
  });

  test("tras varios intentos fallidos se bloquea el acceso", async () => {
    const auth = new AuthStore(":memory:");
    await auth.crearUsuario("Claudio", "admin", CLAVE);
    const app = protegido(auth, crearManejador(Proyecto.sobre(st), "acme/tienda"));
    for (let i = 0; i < 5; i++) expect((await entrar(app, "Claudio", "mala-clave-larga")).r.status).toBe(401);
    expect((await entrar(app, "Claudio")).r.status).toBe(429); // ni con la clave buena
  });
});
