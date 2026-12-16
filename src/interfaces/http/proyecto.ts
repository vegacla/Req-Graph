// La API de un proyecto: solo lectura, salvo las anotaciones de las propuestas (respuestas, decisiones, comentarios y
// redirecciones). El grafo solo cambia por la CLI.

import { buscar, diferencias } from "../../dominio/consultas.ts";
import { fase } from "../../dominio/propuesta.ts";
import type { Proyecto } from "../../servicios/proyecto.ts";
import { hayDist, pagina, sinBuild } from "./estaticos.ts";
import { esAdmin, LOCAL, puedeAbrir, type Identidad } from "./politica.ts";
import { json } from "./respuestas.ts";
import { vistaPropuestas } from "./vistas.ts";

type Accion = "responder" | "comentar" | "redirigir";

/**
 * @param ref "cliente/proyecto" de esta base, para decidir si un cliente puede abrirla. Una base suelta (sin ref)
 *            solo la ven los admin.
 */
export function crearManejador(proyecto: Proyecto, ref: string | null = null) {
  /**
   * Escritura desde el visor: solo respuestas, decisiones, comentarios y redirecciones (anotaciones append-only).
   * Aprobar o rechazar propuestas sigue siendo cosa de la CLI. El rol y el autor salen de la sesión, nunca de la petición.
   * Además se exige JSON del mismo origen, para que otra página abierta en el navegador no pueda escribir.
   */
  const anotar = async (req: Request, id: string, accion: Accion, yo: Identidad): Promise<Response> => {
    const origen = req.headers.get("origin");
    if (origen && new URL(origen).host !== new URL(req.url).host) return json({ error: "origen no permitido" }, 403);
    if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "se espera JSON" }, 415);
    let b: any;
    try {
      b = await req.json();
    } catch {
      return json({ error: "JSON inválido" }, 400);
    }
    const prop = proyecto.buscarPropuesta(id);
    if (!prop) return json({ error: `no existe la propuesta ${id}` }, 404);
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const rol = yo.rol;
    const autor = yo.nombre ?? str(b?.autor) ?? null; // con sesión manda el usuario; el acceso local sin usuarios puede firmar a mano
    const q = str(b?.pregunta);
    let r;
    if (accion === "responder") {
      if (!q) return json({ error: "falta la pregunta" }, 400);
      r = proyecto.responder(prop, q, { opcion: str(b?.opcion), texto: str(b?.texto) }, autor, rol);
    } else if (accion === "comentar") {
      r = proyecto.comentar(prop, q ?? null, str(b?.texto) ?? "", autor, rol);
    } else {
      if (!esAdmin(yo)) return json({ error: "solo el admin redirige preguntas" }, 403);
      if (!q) return json({ error: "falta la pregunta" }, 400);
      const a = b?.a === "admin" ? "admin" : b?.a === "cliente" ? "cliente" : null;
      if (!a) return json({ error: '"a" debe ser "cliente" o "admin"' }, 400);
      r = proyecto.redirigir(prop, q, a, str(b?.nota) ?? null, autor);
    }
    if (!r.ok) return json({ error: r.error }, 400);
    return json({ ok: true, id: r.id, fase: fase(prop, proyecto.anotaciones(prop.id)) });
  };

  return async (req: Request, yo: Identidad = LOCAL): Promise<Response> => {
    const url = new URL(req.url);
    const p = url.pathname;
    if (!puedeAbrir(yo, ref)) return json({ error: "no tienes acceso a este proyecto" }, 403);
    const mp = /^\/api\/propuestas\/([^/]+)\/(responder|comentar|redirigir)$/.exec(p);
    if (req.method === "POST" && mp) return anotar(req, decodeURIComponent(mp[1]!), mp[2]! as Accion, yo);
    if (req.method !== "GET") return json({ error: "solo lectura (salvo responder, comentar y redirigir propuestas)" }, 405);
    try {
      if (p === "/" || p === "/index.html") {
        if (!hayDist()) return sinBuild();
        return new Response(Bun.file(pagina("index")), { headers: { "content-type": "text/html; charset=utf-8" } });
      }
      if (p === "/api/estado") {
        const conteo = proyecto.conteoEventos();
        return json({
          ultimoSeq: proyecto.ultimoSeq(),
          ultimoChangeset: proyecto.ultimoChangeset(),
          anotaciones: proyecto.anotaciones().length,
          propuestas: vistaPropuestas(proyecto, yo).length,
          baselines: proyecto.baselines(),
          fuentes: proyecto.fuentes().map((f) => ({ id: f.id, ruta: f.ruta, tipo: f.tipo })),
          referencias: proyecto.referencias(),
          changesets: proyecto.changesets().map((c) => ({ ...c, eventos: conteo.get(c.id) ?? 0 })),
        });
      }
      if (p === "/api/propuestas") return json(vistaPropuestas(proyecto, yo));
      if (p === "/api/grafo") {
        const at = url.searchParams.get("at");
        const since = url.searchParams.get("since");
        const { grafo, momento } = proyecto.grafoEn(at);
        const diff = since ? diferencias(proyecto.grafoEn(since).grafo, grafo) : null;
        return json({ momento, nodos: [...grafo.nodos.values()], diff });
      }
      const mh = /^\/api\/nodo\/([^/]+)\/historial$/.exec(p);
      if (mh) return json(proyecto.historial(decodeURIComponent(mh[1]!)));
      if (p === "/api/buscar") {
        const q = url.searchParams.get("q") ?? "";
        const { grafo } = proyecto.grafoEn(url.searchParams.get("at"));
        const r = buscar(grafo, q, { incluirEliminados: url.searchParams.get("deleted") === "1", limite: 50 });
        return json(r.map((x) => ({ id: x.nodo.id, titulo: x.nodo.titulo, tipo: x.nodo.tipo, eliminado: x.nodo.eliminado, ruta: x.ruta.map((n) => n.titulo) })));
      }
      return json({ error: "no encontrado" }, 404);
    } catch (e) {
      return json({ error: (e as Error).message }, 400);
    }
  };
}
