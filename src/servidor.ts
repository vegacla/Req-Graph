// Visor web: API JSON + página estática. Solo lectura, salvo las anotaciones de las propuestas.

import { existsSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { AuthStore, puedeVer, rutaAuth, type Usuario } from "./auth.ts";
import { Store } from "./db.ts";
import type { Rol } from "./model.ts";
import * as PR from "./propuestas.ts";
import * as W from "./workspace.ts";
import { buscar, diferencias, grafoEn, historial } from "./consultas.ts";

// El visor nuevo (Vue + Vite+) se compila a web/ui/dist. Mientras no exista ese build se sirve el visor anterior.
const dist = () => process.env.REQ_WEB_DIST || join(import.meta.dir, "..", "web", "ui", "dist");
const hayDist = () => existsSync(join(dist(), "index.html"));
const WEB_LEGACY = join(import.meta.dir, "..", "web", "index.html");
const LOGIN_LEGACY = join(import.meta.dir, "..", "web", "login.html");
const pagina = (nombre: "index" | "login") => (hayDist() ? join(dist(), `${nombre}.html`) : nombre === "index" ? WEB_LEGACY : LOGIN_LEGACY);

/**
 * Archivos del build (JS, CSS, tema inicial): públicos, porque la pantalla de login los necesita antes de tener sesión.
 * Los de /assets/ llevan hash en el nombre y se cachean para siempre.
 */
function estatico(ruta: string): Response | null {
  if (!hayDist() || !(ruta.startsWith("/assets/") || ruta === "/theme-init.js" || ruta === "/root.js" || ruta === "/favicon.svg")) return null;
  const base = resolve(dist());
  const archivo = resolve(base, "." + decodeURIComponent(ruta));
  if (!archivo.startsWith(base + sep) || !existsSync(archivo)) return new Response("no encontrado", { status: 404 });
  return new Response(Bun.file(archivo), {
    headers: { "cache-control": ruta.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache" },
  });
}

/** Quién hace la petición. Sin usuarios configurados es el acceso local de confianza (admin, sin nombre). */
export interface Identidad {
  nombre: string | null;
  rol: Rol;
  usuario: Usuario | null;
}
export const LOCAL: Identidad = { nombre: null, rol: "admin", usuario: null };

const json = (datos: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(datos), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

/**
 * @param ref "cliente/proyecto" de esta base, para decidir si un cliente puede abrirla. Una base suelta (sin ref)
 *            solo la ven los admin.
 */
export function crearManejador(store: Store, ref: string | null = null) {
  /** Carpeta del proyecto (la de la base); vacía si la base es en memoria. */
  const dirProy = store.db.filename && store.db.filename !== ":memory:" ? dirname(store.db.filename) : null;
  const pendientes = () => (dirProy ? PR.pendientes(dirProy) : []);

  /**
   * Los ítems a los que apuntan las preguntas (`refs`), con su texto original, para mostrarlos al pasar el mouse.
   * Salen de la propia propuesta (los nodos que crea) o, si ya existen, del grafo.
   */
  const itemsDe = (pr: PR.Propuesta, ids: string[]) => {
    const enOps = new Map<string, any>((pr.changeset.ops ?? []).filter((o: any) => o?.op === "crear" && o.id).map((o: any) => [String(o.id).toUpperCase(), o]));
    let grafo: ReturnType<typeof grafoEn>["grafo"] | null = null;
    const out: Record<string, { id: string; titulo: string; descripcion: string; criterios: string[]; enGrafo: boolean }> = {};
    for (const id of new Set(ids.map((i) => i.toUpperCase()))) {
      const nodo = (grafo ??= grafoEn(store, null).grafo).get(id);
      const op = enOps.get(id);
      const fuente = nodo ?? op;
      if (fuente) out[id] = { id, titulo: fuente.titulo ?? "", descripcion: fuente.descripcion ?? "", criterios: fuente.criterios ?? [], enGrafo: !!nodo };
    }
    return out;
  };

  /** Lo que ve cada rol de las propuestas. El cliente solo recibe las preguntas que se le dirigieron. */
  const vistaPropuestas = (yo: Identidad) => {
    const todas = pendientes().map((pr) => ({ pr, anots: store.anotaciones(pr.id) }));
    if (yo.rol === "admin") {
      return todas.map(({ pr, anots }) => {
        const rev = PR.revisar(store, pr);
        return {
          id: pr.id,
          creada: pr.creada,
          motivo: pr.changeset.motivo,
          origen: pr.changeset.origen ?? null,
          autor: pr.changeset.autor ?? null,
          desactualizada: PR.desactualizada(store, pr),
          fase: PR.fase(pr, anots),
          preguntas: PR.vistaPreguntas(pr, anots),
          items: itemsDe(pr, pr.preguntas.flatMap((q) => q.refs ?? [])),
          comentarios: anots.filter((a) => a.tipo === "comentario" && !a.pregunta),
          aplicable: rev.ok,
          errores: rev.errores,
          // todos los avisos del detector, cada uno con el veredicto del agente; el visor oculta los "distintos" salvo que se pida
          avisos: PR.avisos(rev, pr.triage),
          cambios: rev.cambios,
        };
      });
    }
    return todas
      .map(({ pr, anots }) => ({
        id: pr.id,
        creada: pr.creada,
        motivo: `Preguntas de la propuesta ${pr.id}`,
        origen: null,
        autor: null,
        desactualizada: false,
        fase: null,
        // sin la decisión del admin ni sus comentarios internos: solo lo que el cliente dijo y comentó
        preguntas: PR.vistaPreguntas(pr, anots)
          .filter((v) => v.asignadaA === "cliente")
          .map((v) => ({ ...v, decision: null, comentarios: v.comentarios.filter((c) => c.rol === "cliente") })),
        items: itemsDe(pr, PR.vistaPreguntas(pr, anots).filter((v) => v.asignadaA === "cliente").flatMap((v) => v.pregunta.refs ?? [])),
        comentarios: [],
        aplicable: true,
        errores: [],
        avisos: [],
        cambios: [],
      }))
      .filter((x) => x.preguntas.length);
  };

  type Accion = "responder" | "comentar" | "redirigir";

  /**
   * Escritura desde el visor: solo respuestas, decisiones, comentarios y redirecciones (anotaciones append-only).
   * Aprobar o rechazar propuestas sigue siendo cosa de la CLI. El rol y el autor salen de la sesión, nunca de la petición.
   * Además se exige JSON del mismo origen, para que otra página abierta en el navegador no pueda escribir.
   */
  const anotar = async (req: Request, id: string, accion: Accion, yo: Identidad): Promise<Response> => {
    const origen = req.headers.get("origin");
    if (origen && new URL(origen).host !== new URL(req.url).host) return json({ error: "origen no permitido" }, 403);
    if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "se espera JSON" }, 415);
    if (!dirProy) return json({ error: "la base no está en un proyecto: no hay propuestas" }, 400);
    let b: any;
    try {
      b = await req.json();
    } catch {
      return json({ error: "JSON inválido" }, 400);
    }
    const prop = PR.buscarPropuesta(dirProy, id);
    if (!prop) return json({ error: `no existe la propuesta ${id}` }, 404);
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const rol = yo.rol;
    const autor = yo.nombre ?? str(b?.autor) ?? null; // con sesión manda el usuario; el acceso local sin usuarios puede firmar a mano
    const q = str(b?.pregunta);
    let r;
    if (accion === "responder") {
      if (!q) return json({ error: "falta la pregunta" }, 400);
      r = PR.responder(store, prop, q, { opcion: str(b?.opcion), texto: str(b?.texto) }, autor, rol);
    } else if (accion === "comentar") {
      r = PR.comentar(store, prop, q ?? null, str(b?.texto) ?? "", autor, rol);
    } else {
      if (rol !== "admin") return json({ error: "solo el admin redirige preguntas" }, 403);
      if (!q) return json({ error: "falta la pregunta" }, 400);
      const a = b?.a === "admin" ? "admin" : b?.a === "cliente" ? "cliente" : null;
      if (!a) return json({ error: '"a" debe ser "cliente" o "admin"' }, 400);
      r = PR.redirigir(store, prop, q, a, str(b?.nota) ?? null, autor);
    }
    if (!r.ok) return json({ error: r.error }, 400);
    return json({ ok: true, id: r.id, fase: PR.fase(prop, store.anotaciones(prop.id)) });
  };

  return async (req: Request, yo: Identidad = LOCAL): Promise<Response> => {
    const url = new URL(req.url);
    const p = url.pathname;
    if (yo.usuario && !puedeVer(yo.usuario, ref)) return json({ error: "no tienes acceso a este proyecto" }, 403);
    const mp = /^\/api\/propuestas\/([^/]+)\/(responder|comentar|redirigir)$/.exec(p);
    if (req.method === "POST" && mp) return anotar(req, decodeURIComponent(mp[1]!), mp[2]! as Accion, yo);
    if (req.method !== "GET") return json({ error: "solo lectura (salvo responder, comentar y redirigir propuestas)" }, 405);
    try {
      if (p === "/" || p === "/index.html") {
        return new Response(Bun.file(pagina("index")), { headers: { "content-type": "text/html; charset=utf-8" } });
      }
      if (p === "/api/estado") {
        const conteo = new Map<number, number>();
        for (const r of store.db.query("SELECT changeset, COUNT(*) AS n FROM eventos GROUP BY changeset").all() as any[])
          conteo.set(r.changeset, r.n);
        return json({
          ultimoSeq: store.ultimoSeq(),
          ultimoChangeset: store.ultimoChangeset(),
          anotaciones: store.anotaciones().length,
          propuestas: vistaPropuestas(yo).length,
          baselines: store.baselines(),
          changesets: store.changesets().map((c) => ({ ...c, eventos: conteo.get(c.id) ?? 0 })),
        });
      }
      if (p === "/api/propuestas") return json(vistaPropuestas(yo));
      if (p === "/api/grafo") {
        const at = url.searchParams.get("at");
        const since = url.searchParams.get("since");
        const { grafo, momento } = grafoEn(store, at);
        const diff = since ? diferencias(grafoEn(store, since).grafo, grafo) : null;
        return json({ momento, nodos: [...grafo.nodos.values()], diff });
      }
      const mh = /^\/api\/nodo\/([^/]+)\/historial$/.exec(p);
      if (mh) return json(historial(store, decodeURIComponent(mh[1]!)));
      if (p === "/api/buscar") {
        const q = url.searchParams.get("q") ?? "";
        const { grafo } = grafoEn(store, url.searchParams.get("at"));
        const r = buscar(grafo, q, { incluirEliminados: url.searchParams.get("deleted") === "1", limite: 50 });
        return json(r.map((x) => ({ id: x.nodo.id, titulo: x.nodo.titulo, tipo: x.nodo.tipo, eliminado: x.nodo.eliminado, ruta: x.ruta.map((n) => n.titulo) })));
      }
      return json({ error: "no encontrado" }, 404);
    } catch (e) {
      return json({ error: (e as Error).message }, 400);
    }
  };
}

type Manejador = (req: Request, yo?: Identidad) => Promise<Response>;

// ---------------------------------------------------------------- autenticación

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const hostSolo = (h: string | null) => (h ?? "").replace(/:\d+$/, "").toLowerCase();

const CABECERAS = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
};

/** El visor nuevo no usa scripts ni estilos incrustados; el anterior sí, y solo se sirve mientras no exista el build. */
const csp = () =>
  hayDist()
    ? "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    : "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

/** Intentos de acceso fallidos: tras MAX_FALLOS seguidos se bloquea esa clave unos minutos. */
const MAX_FALLOS = 5;
const BLOQUEO_MS = 10 * 60 * 1000;

/**
 * Envuelve un manejador con sesiones:
 *  · Sin usuarios configurados, modo local abierto: acceso de confianza (admin) pero SOLO desde la propia máquina;
 *    una petición con Host ajeno o con cabeceras de proxy se rechaza, para no quedar abierto por accidente.
 *  · Con usuarios, todo exige sesión (cookie HttpOnly + SameSite=Strict), y los POST además el token CSRF y un origen
 *    igual al host. Las contraseñas no viajan en la URL ni se guardan en claro (ver auth.ts).
 * Detrás de un proxy con HTTPS (Caddy, cloudflared) la cookie se marca Secure y se envía HSTS.
 */
export function protegido(auth: AuthStore, interno: Manejador) {
  const fallos = new Map<string, { n: number; hasta: number }>();
  const bloqueado = (k: string) => (fallos.get(k)?.hasta ?? 0) > Date.now();
  const fallar = (k: string) => {
    const f = fallos.get(k) ?? { n: 0, hasta: 0 };
    f.n++;
    if (f.n >= MAX_FALLOS) {
      f.hasta = Date.now() + BLOQUEO_MS;
      f.n = 0;
    }
    fallos.set(k, f);
  };

  const conCabeceras = (r: Response, seguro: boolean) => {
    const h = new Headers(r.headers);
    for (const [k, v] of Object.entries(CABECERAS)) h.set(k, v);
    h.set("content-security-policy", csp());
    if (seguro) h.set("strict-transport-security", "max-age=31536000");
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
  };

  return async (req: Request, ip: string | null = null): Promise<Response> => {
    const url = new URL(req.url);
    const p = url.pathname;
    const seguro = url.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
    const resp = (r: Response) => conCabeceras(r, seguro);
    const nombreCookie = seguro ? "__Host-rg" : "rg";
    const token = /(?:^|;\s*)(?:__Host-)?rg=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? null;
    const mismoOrigen = () => {
      const o = req.headers.get("origin");
      return !o || new URL(o).host === (req.headers.get("x-forwarded-host") ?? url.host);
    };

    if (req.method === "GET") {
      const f = estatico(p);
      if (f) return resp(f);
    }

    // ---- modo local abierto
    if (!auth.hayUsuarios()) {
      const proxy = req.headers.has("x-forwarded-for") || req.headers.has("x-forwarded-host") || req.headers.has("forwarded");
      if (proxy || !LOOPBACK.has(hostSolo(req.headers.get("host") ?? url.host))) {
        return resp(json({ error: "el visor no tiene usuarios: solo se puede abrir desde esta máquina. Para exponerlo crea un admin con `req usuario crear NOMBRE --rol admin`" }, 403));
      }
      if (p === "/api/yo") return resp(json({ abierto: true, nombre: null, rol: "admin", csrf: "", proyectos: [] }));
      if (req.method === "POST" && !mismoOrigen()) return resp(json({ error: "origen no permitido" }, 403));
      return resp(await interno(req, LOCAL));
    }

    // ---- con usuarios
    if (p === "/login" && req.method === "GET") {
      return resp(new Response(Bun.file(pagina("login")), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
    }
    if (p === "/api/login" && req.method === "POST") {
      if (!mismoOrigen() || !(req.headers.get("content-type") ?? "").startsWith("application/json")) return resp(json({ error: "petición no permitida" }, 403));
      const b = (await req.json().catch(() => null)) as any;
      const nombre = typeof b?.nombre === "string" ? b.nombre : "";
      const clave = typeof b?.clave === "string" ? b.clave : "";
      const quien = (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || ip || "?").toLowerCase();
      const ks = [`u:${nombre.trim().toLowerCase()}`, `i:${quien}`];
      if (ks.some(bloqueado)) return resp(json({ error: "demasiados intentos; espera unos minutos" }, 429));
      const u = nombre && clave ? await auth.verificar(nombre, clave) : null;
      if (!u) {
        ks.forEach(fallar);
        return resp(json({ error: "usuario o contraseña incorrectos" }, 401));
      }
      ks.forEach((k) => fallos.delete(k));
      const ses = auth.crearSesion(u);
      const cookie = `${nombreCookie}=${ses.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor((ses.expira - Date.now()) / 1000)}${seguro ? "; Secure" : ""}`;
      return resp(json({ ok: true, rol: u.rol }, 200, { "set-cookie": cookie }));
    }

    const ses = auth.sesion(token);
    if (!ses) {
      if (p.startsWith("/api/") || req.method !== "GET") return resp(json({ error: "sesión requerida" }, 401));
      return resp(Response.redirect(`${url.origin}/login`, 302));
    }
    const u = ses.usuario;
    if (p === "/api/yo") return resp(json({ abierto: false, nombre: u.nombre, rol: u.rol, csrf: ses.csrf, proyectos: u.proyectos }));
    if (req.method === "POST") {
      if (!mismoOrigen() || req.headers.get("x-csrf") !== ses.csrf) return resp(json({ error: "petición no permitida (CSRF)" }, 403));
      if (p === "/api/logout") {
        auth.cerrarSesion(token);
        return resp(json({ ok: true }, 200, { "set-cookie": `${nombreCookie}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${seguro ? "; Secure" : ""}` }));
      }
    }
    return resp(await interno(req, { nombre: u.nombre, rol: u.rol, usuario: u }));
  };
}

// ---------------------------------------------------------------- arranque

/** Escucha solo en 127.0.0.1: para abrirlo a otras personas va detrás de un proxy HTTPS (ver README). */
const HOST = "127.0.0.1";

export function servir(dbPath: string, port: number, auth = new AuthStore(rutaAuth())) {
  const store = new Store(dbPath);
  // si la base está dentro del workspace sabemos su cliente/proyecto, y con él qué clientes pueden abrirla
  const rel = relative(resolve(W.home(), "clientes"), dirname(resolve(dbPath))).split(sep);
  const ref = rel.length === 2 && !rel[0]!.startsWith("..") ? rel.join("/") : null;
  const app = protegido(auth, crearManejador(store, ref));
  const server = Bun.serve({ port, hostname: HOST, fetch: (req, srv) => app(req, srv.requestIP(req)?.address ?? null) });
  console.log(`req-graph: visor en http://localhost:${server.port}  (base: ${dbPath})`);
  avisoAcceso(auth);
}

function avisoAcceso(auth: AuthStore) {
  console.log(
    auth.hayUsuarios()
      ? `  acceso con usuario y contraseña (${auth.usuarios().filter((u) => u.activo).length} usuario(s))`
      : "  sin usuarios: acceso local abierto, solo desde esta máquina. Crea uno con `req usuario crear NOMBRE --rol admin` para exigir inicio de sesión",
  );
}

/**
 * Visor de todo el workspace: `/` lleva a un proyecto y cada uno se sirve en /p/<cliente>/<proyecto>/
 * con la misma página y la misma API (las rutas son relativas a ese prefijo).
 */
export function crearManejadorWorkspace(): Manejador {
  const manejadores = new Map<string, Manejador>();

  return async (req: Request, yo: Identidad = LOCAL): Promise<Response> => {
    const url = new URL(req.url);
    if (req.method !== "GET" && req.method !== "POST") return json({ error: "método no permitido" }, 405);
    if (req.method === "POST" && !url.pathname.startsWith("/p/")) return json({ error: "no encontrado" }, 404);
    const visibles = () => W.listarProyectos().filter((p) => !yo.usuario || puedeVer(yo.usuario, p.ref));
    if (url.pathname === "/api/proyectos") {
      const activo = W.proyectoActivo();
      return json({ activo: visibles().some((p) => p.ref === activo) ? activo : null, proyectos: visibles().map(W.resumenProyecto) });
    }
    const m = /^\/p\/([^/]+)\/([^/]+)(\/.*)?$/.exec(url.pathname);
    if (m) {
      const ref = `${m[1]}/${m[2]}`;
      if (!m[3]) return Response.redirect(`${url.origin}/p/${ref}/`, 302);
      const info = /^[a-z0-9-]+$/.test(m[1]!) && /^[a-z0-9-]+$/.test(m[2]!) ? W.infoProyecto(ref) : null;
      // para quien no tiene acceso, un proyecto ajeno es indistinguible de uno que no existe
      if (!info || !existsSync(info.db) || (yo.usuario && !puedeVer(yo.usuario, ref))) return json({ error: `no existe el proyecto ${ref}` }, 404);
      if (!manejadores.has(ref)) manejadores.set(ref, crearManejador(new Store(info.db), ref));
      const interno = new URL(m[3], url.origin);
      interno.search = url.search;
      return manejadores.get(ref)!(new Request(interno, req), yo);
    }
    if (url.pathname === "/" || url.pathname === "/index.html") {
      const activo = W.proyectoActivo();
      const destino = visibles().find((p) => p.ref === activo) ?? visibles()[0];
      if (!destino) return json({ error: "no tienes proyectos asignados" }, 404);
      // El visor recuerda el último proyecto abierto (localStorage), así que la raíz decide en el navegador.
      // Si no hay nada guardado, o ya no existe o no es accesible, va al activo.
      const refs = JSON.stringify(visibles().map((p) => p.ref));
      const noscript = `<noscript><a href="/p/${destino.ref}/">Abrir ${destino.ref}</a></noscript>`;
      // Con el visor nuevo la CSP no admite scripts incrustados: los datos van en un bloque JSON (que no se ejecuta)
      // y los lee /root.js. Sin build se mantiene el script incrustado del visor anterior.
      const html = hayDist()
        ? `<!doctype html><meta charset="utf-8"><title>Req-Graph</title>` +
          `<script type="application/json" id="req-destinos">${JSON.stringify({ ok: visibles().map((p) => p.ref), d: destino.ref })}</script>` +
          `<script src="/root.js"></script>${noscript}`
        : `<!doctype html><meta charset="utf-8"><title>Req-Graph</title><script>` +
          `var ok=${refs},d=${JSON.stringify(destino.ref)},r=null;try{r=localStorage.getItem("req.proyecto")}catch(e){}` +
          `location.replace("/p/"+(ok.indexOf(r)>=0?r:d)+"/"+location.search)</script>${noscript}`;
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    return json({ error: "no encontrado" }, 404);
  };
}

export function servirWorkspace(port: number, auth = new AuthStore(rutaAuth())) {
  const app = protegido(auth, crearManejadorWorkspace());
  const server = Bun.serve({ port, hostname: HOST, fetch: (req, srv) => app(req, srv.requestIP(req)?.address ?? null) });
  console.log(`req-graph: visor en http://localhost:${server.port}  (workspace: ${W.home()})`);
  for (const p of W.listarProyectos()) console.log(`  http://localhost:${server.port}/p/${p.ref}/`);
  avisoAcceso(auth);
}
