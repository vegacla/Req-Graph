// Sesiones: acceso local abierto, inicio de sesión con usuario y contraseña, cookie HttpOnly, CSRF y bloqueo por intentos.

import { AuthStore } from "../../workspace/auth.ts";
import { estatico, hayDist, pagina, sinBuild } from "./estaticos.ts";
import { LOCAL, type Identidad } from "./politica.ts";
import { json } from "./respuestas.ts";
import type { Manejador } from "./tipos.ts";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const hostSolo = (h: string | null) => (h ?? "").replace(/:\d+$/, "").toLowerCase();

const CABECERAS = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
};

/** El visor no usa scripts ni estilos incrustados: la política no admite ninguno. */
const csp = () =>
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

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
      if (!hayDist()) return resp(sinBuild());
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
