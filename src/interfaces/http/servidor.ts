// Arranque del visor: un proyecto suelto o todo el workspace, con sesiones.

import { existsSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { Proyecto } from "../../servicios/proyecto.ts";
import { resumenProyecto } from "../../servicios/resumen.ts";
import { AuthStore, rutaAuth } from "../../workspace/auth.ts";
import * as W from "../../workspace/workspace.ts";
import { hayDist, MENSAJE_SIN_BUILD, sinBuild } from "./estaticos.ts";
import { crearManejador } from "./proyecto.ts";
import { LOCAL, puedeAbrir, type Identidad } from "./politica.ts";
import { json } from "./respuestas.ts";
import { protegido } from "./sesion.ts";
import type { Manejador } from "./tipos.ts";

export { crearManejador } from "./proyecto.ts";
export { protegido } from "./sesion.ts";
export { LOCAL, type Identidad } from "./politica.ts";
export { MENSAJE_SIN_BUILD } from "./estaticos.ts";

// ---------------------------------------------------------------- arranque

/** Escucha solo en 127.0.0.1: para abrirlo a otras personas va detrás de un proxy HTTPS (ver README). */
const HOST = "127.0.0.1";

export function servir(dbPath: string, port: number, auth = new AuthStore(rutaAuth())) {
  const proyecto = Proyecto.abrir(dbPath);
  // si la base está dentro del workspace sabemos su cliente/proyecto, y con él qué clientes pueden abrirla
  const rel = relative(resolve(W.home(), "clientes"), dirname(resolve(dbPath))).split(sep);
  const ref = rel.length === 2 && !rel[0]!.startsWith("..") ? rel.join("/") : null;
  const app = protegido(auth, crearManejador(proyecto, ref));
  const server = Bun.serve({ port, hostname: HOST, fetch: (req, srv) => app(req, srv.requestIP(req)?.address ?? null) });
  console.log(`req-graph: visor en http://localhost:${server.port}  (base: ${dbPath})`);
  avisoAcceso(auth);
}

function avisoAcceso(auth: AuthStore) {
  if (!hayDist()) console.log(`  AVISO: ${MENSAJE_SIN_BUILD}`);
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
    const visibles = () => W.listarProyectos().filter((p) => puedeAbrir(yo, p.ref));
    if (url.pathname === "/api/proyectos") {
      const activo = W.proyectoActivo();
      return json({ activo: visibles().some((p) => p.ref === activo) ? activo : null, proyectos: visibles().map(resumenProyecto) });
    }
    const m = /^\/p\/([^/]+)\/([^/]+)(\/.*)?$/.exec(url.pathname);
    if (m) {
      const ref = `${m[1]}/${m[2]}`;
      if (!m[3]) return Response.redirect(`${url.origin}/p/${ref}/`, 302);
      const info = /^[a-z0-9-]+$/.test(m[1]!) && /^[a-z0-9-]+$/.test(m[2]!) ? W.infoProyecto(ref) : null;
      // para quien no tiene acceso, un proyecto ajeno es indistinguible de uno que no existe
      if (!info || !existsSync(info.db) || !puedeAbrir(yo, ref)) return json({ error: `no existe el proyecto ${ref}` }, 404);
      if (!manejadores.has(ref)) {
        // una base que no se puede abrir (p. ej. con otro esquema) se informa como JSON, para que el visor lo muestre
        try {
          manejadores.set(ref, crearManejador(Proyecto.abrir(info.db), ref));
        } catch (e) {
          return json({ error: `no se pudo abrir el proyecto ${ref}: ${(e as Error).message}` }, 500);
        }
      }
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
      if (!hayDist()) return sinBuild();
      // La CSP no admite scripts incrustados: los destinos van en un bloque JSON (que no se ejecuta) y los lee /root.js.
      const html =
        `<!doctype html><meta charset="utf-8"><title>Req-Graph</title>` +
        `<script type="application/json" id="req-destinos">${JSON.stringify({ ok: visibles().map((p) => p.ref), d: destino.ref })}</script>` +
        `<script src="/root.js"></script><noscript><a href="/p/${destino.ref}/">Abrir ${destino.ref}</a></noscript>`;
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