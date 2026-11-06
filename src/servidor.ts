// Visor web de solo lectura: API JSON + página estática.

import { join } from "node:path";
import { Store } from "./db.ts";
import { buscar, diferencias, grafoEn, historial } from "./consultas.ts";

const WEB = join(import.meta.dir, "..", "web", "index.html");

export function crearManejador(store: Store) {
  const json = (datos: unknown, status = 200) =>
    new Response(JSON.stringify(datos), {
      status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const p = url.pathname;
    if (req.method !== "GET") return json({ error: "solo lectura" }, 405);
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
          baselines: store.baselines(),
          changesets: store.changesets().map((c) => ({ ...c, eventos: conteo.get(c.id) ?? 0 })),
        });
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
  const server = Bun.serve({ port, fetch: crearManejador(store) });
  console.log(`req-graph: visor en http://localhost:${server.port}  (base: ${dbPath})`);
}
