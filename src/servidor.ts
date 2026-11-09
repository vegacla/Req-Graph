// Visor web: API JSON + página estática. Solo lectura, salvo las anotaciones de las propuestas.

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { Store } from "./db.ts";
import * as PR from "./propuestas.ts";
import * as W from "./workspace.ts";
import { buscar, diferencias, grafoEn, historial } from "./consultas.ts";

const WEB = join(import.meta.dir, "..", "web", "index.html");

export function crearManejador(store: Store) {
  /** Carpeta del proyecto (la de la base); vacía si la base es en memoria. */
  const dirProy = store.db.filename && store.db.filename !== ":memory:" ? dirname(store.db.filename) : null;
  const pendientes = () => (dirProy ? PR.pendientes(dirProy) : []);

  const json = (datos: unknown, status = 200) =>
    new Response(JSON.stringify(datos), {
      status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });

  type Accion = "responder" | "comentar" | "redirigir";

  /**
   * Escritura desde el visor: solo respuestas, decisiones, comentarios y redirecciones (anotaciones append-only).
   * Aprobar o rechazar propuestas sigue siendo cosa de la CLI. El rol viene en la petición y aún no se autentica (fase D):
   * por eso solo se exige JSON del mismo origen, para que otra página abierta en el navegador no pueda escribir.
   */
  const anotar = async (req: Request, id: string, accion: Accion): Promise<Response> => {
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
    const rol = b?.rol === "cliente" ? "cliente" : "admin";
    const autor = str(b?.autor) ?? null;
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

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const p = url.pathname;
    const mp = /^\/api\/propuestas\/([^/]+)\/(responder|comentar|redirigir)$/.exec(p);
    if (req.method === "POST" && mp) return anotar(req, decodeURIComponent(mp[1]!), mp[2]! as Accion);
    if (req.method !== "GET") return json({ error: "solo lectura (salvo responder, comentar y redirigir propuestas)" }, 405);
    try {
      if (p === "/" || p === "/index.html") {
        return new Response(Bun.file(WEB), { headers: { "content-type": "text/html; charset=utf-8" } });
      }
      if (p === "/api/estado") {
        const conteo = new Map<number, number>();
        for (const r of store.db.query("SELECT changeset, COUNT(*) AS n FROM eventos GROUP BY changeset").all() as any[])
          conteo.set(r.changeset, r.n);
        return json({
          ultimoSeq: store.ultimoSeq(),
          ultimoChangeset: store.ultimoChangeset(),
          anotaciones: store.anotaciones().length,
          propuestas: pendientes().length,
          baselines: store.baselines(),
          changesets: store.changesets().map((c) => ({ ...c, eventos: conteo.get(c.id) ?? 0 })),
        });
      }
      if (p === "/api/propuestas") {
        return json(
          pendientes().map((pr) => {
            const rev = PR.revisar(store, pr);
            return {
              id: pr.id,
              creada: pr.creada,
              motivo: pr.changeset.motivo,
              origen: pr.changeset.origen ?? null,
              autor: pr.changeset.autor ?? null,
              desactualizada: PR.desactualizada(store, pr),
              fase: PR.fase(pr, store.anotaciones(pr.id)),
              preguntas: PR.vistaPreguntas(pr, store.anotaciones(pr.id)),
              comentarios: store.anotaciones(pr.id).filter((a) => a.tipo === "comentario" && !a.pregunta),
              aplicable: rev.ok,
              errores: rev.errores,
              advertencias: rev.advertencias,
              cambios: rev.cambios,
            };
          }),
        );
      }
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

export function servir(dbPath: string, port: number) {
  const store = new Store(dbPath);
  const server = Bun.serve({ port, hostname: "localhost", fetch: crearManejador(store) });
  console.log(`req-graph: visor en http://localhost:${server.port}  (base: ${dbPath})`);
}

/**
 * Visor de todo el workspace: `/` lista los proyectos y cada uno se sirve en /p/<cliente>/<proyecto>/
 * con la misma página y la misma API (las rutas son relativas a ese prefijo).
 */
export function crearManejadorWorkspace() {
  const manejadores = new Map<string, (r: Request) => Promise<Response>>();
  const json = (datos: unknown, status = 200) =>
    new Response(JSON.stringify(datos), {
      status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    if (req.method !== "GET" && req.method !== "POST") return json({ error: "método no permitido" }, 405);
    if (req.method === "POST" && !url.pathname.startsWith("/p/")) return json({ error: "no encontrado" }, 404);
    if (url.pathname === "/api/proyectos") {
      return json({ activo: W.proyectoActivo(), proyectos: W.listarProyectos().map(W.resumenProyecto) });
    }
    const m = /^\/p\/([^/]+)\/([^/]+)(\/.*)?$/.exec(url.pathname);
    if (m) {
      const ref = `${m[1]}/${m[2]}`;
      if (!m[3]) return Response.redirect(`${url.origin}/p/${ref}/`, 302);
      const info = /^[a-z0-9-]+$/.test(m[1]!) && /^[a-z0-9-]+$/.test(m[2]!) ? W.infoProyecto(ref) : null;
      if (!info || !existsSync(info.db)) return json({ error: `no existe el proyecto ${ref}` }, 404);
      if (!manejadores.has(ref)) manejadores.set(ref, crearManejador(new Store(info.db)));
      const interno = new URL(m[3], url.origin);
      interno.search = url.search;
      return manejadores.get(ref)!(new Request(interno, req));
    }
    if (url.pathname === "/" || url.pathname === "/index.html") {
      const activo = W.proyectoActivo();
      if (activo) return Response.redirect(`${url.origin}/p/${activo}/`, 302);
      const primero = W.listarProyectos()[0];
      if (primero) return Response.redirect(`${url.origin}/p/${primero.ref}/`, 302);
    }
    return json({ error: "no encontrado" }, 404);
  };
}

export function servirWorkspace(port: number) {
  const server = Bun.serve({ port, hostname: "localhost", fetch: crearManejadorWorkspace() });
  console.log(`req-graph: visor en http://localhost:${server.port}  (workspace: ${W.home()})`);
  for (const p of W.listarProyectos()) console.log(`  http://localhost:${server.port}/p/${p.ref}/`);
}
