// Comandos de lectura del grafo: tree, show, history, search, diff, log y baseline.

import { buscar, diferencias } from "../../../dominio/consultas.ts";
import * as F from "../formato.ts";
import { fallar, salida, type Contexto } from "../contexto.ts";

export async function tree(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const s = ctx.abrir();
  const { grafo, momento } = s.grafoEn(flags.at as string);
  let diff: Map<string, any> | undefined;
  if (typeof flags.since === "string") {
    const { grafo: antes } = s.grafoEn(flags.since);
    diff = new Map(diferencias(antes, grafo).map((d) => [d.id, d]));
  }
  const raiz = typeof flags.root === "string" ? flags.root.toUpperCase() : undefined;
  const profundidad = flags.depth ? Number(flags.depth) : undefined;
  if (json) {
    const construir = (id: string | null): any[] =>
      grafo.hijos(id, !!flags.deleted).map((n) => ({ ...n, hijos: construir(n.id) }));
    const datos = raiz ? { ...grafo.get(raiz), hijos: construir(raiz) } : construir(null);
    return salida(true, { momento, nodos: datos }, () => "");
  }
  const cab = momento.etiqueta === "actual" ? "" : `(${momento.etiqueta})\n`;
  const leyenda = diff ? `Marcas desde ${flags.since}: + nuevo · ~ modificado · ↷ movido · ✗ eliminado\n` : "";
  console.log(
    cab + leyenda + F.arbol(grafo, { raiz, profundidad, incluirEliminados: !!flags.deleted, diff }) + `\n— ${F.resumenGrafo(grafo)}`,
  );
  return;
}

export async function show(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const ids = pos.slice(1);
  if (!ids.length) fallar("uso: req show ID [ID...]");
  const s = ctx.abrir();
  const { grafo } = s.grafoEn(flags.at as string);
  const out: any[] = [];
  const textos: string[] = [];
  for (const raw of ids) {
    const n = grafo.get(raw.toUpperCase());
    if (!n) {
      textos.push(`no existe ${raw.toUpperCase()}`);
      out.push({ id: raw.toUpperCase(), error: "no existe" });
      continue;
    }
    out.push({ ...n, ruta: grafo.ruta(n.id).map((r) => r.id), hijos: grafo.hijos(n.id).map((h) => h.id) });
    textos.push(F.detalle(grafo, n, (id) => s.changeset(id), (id) => s.fuentes().find((f) => f.id === id)?.ruta ?? null));
  }
  return salida(json, out.length === 1 ? out[0] : out, () => textos.join("\n\n"));
}

export async function history(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const id = pos[1]?.toUpperCase();
  if (!id) fallar("uso: req history ID");
  const s = ctx.abrir();
  const h = s.historial(id);
  return salida(json, h, () => F.historialTexto(id, h));
}

export async function search(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const q = pos.slice(1).join(" ");
  if (!q) fallar('uso: req search "texto" [--deleted] [--tipo modulo|tarea]');
  const s = ctx.abrir();
  const { grafo } = s.grafoEn(flags.at as string);
  const r = buscar(grafo, q, {
    incluirEliminados: !!flags.deleted,
    tipo: flags.tipo as string,
    limite: flags.limit ? Number(flags.limit) : undefined,
  });
  return salida(
    json,
    r.map((x) => ({ ...x.nodo, ruta: x.ruta.map((n) => n.id), puntaje: x.puntaje })),
    () => F.busquedaTexto(r),
  );
}

export async function diff(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const desde = pos[1];
  if (!desde) fallar("uso: req diff DESDE [HASTA]   (baseline, cs:N o fecha; HASTA por defecto = actual)");
  const hasta = pos[2] ?? "actual";
  const s = ctx.abrir();
  const a = s.grafoEn(desde);
  const b = s.grafoEn(hasta);
  const d = diferencias(a.grafo, b.grafo);
  return salida(json, { desde: a.momento, hasta: b.momento, cambios: d }, () => F.diffTexto(a.momento.etiqueta, b.momento.etiqueta, d));
}

export async function log(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const s = ctx.abrir();
  const cs = s.changesets();
  const lim = flags.limit ? Number(flags.limit) : 20;
  const conteo = s.conteoEventos();
  const ultimos = cs.slice(-lim).reverse();
  return salida(json, ultimos.map((c) => ({ ...c, eventos: conteo.get(c.id) ?? 0 })), () => F.logTexto(ultimos, conteo, s.baselines()));
}

export async function baseline(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const sub = pos[1];
  const s = ctx.abrir();
  if (sub === "crear" || sub === "create") {
    const nombre = pos[2];
    if (!nombre) fallar('uso: req baseline crear NOMBRE [--desc "texto"]');
    try {
      const b = s.crearBaseline(nombre, (flags.desc as string) ?? null);
      return salida(json, b, () => `baseline "${b.nombre}" creada en changeset #${b.changeset}`);
    } catch (e) {
      fallar((e as Error).message);
    }
  }
  if (!sub || sub === "list" || sub === "listar") {
    const bs = s.baselines();
    return salida(json, bs, () =>
      bs.length
        ? bs.map((b) => `${b.nombre}  #${b.changeset}  ${F.fechaCorta(b.fecha)}${b.descripcion ? `  ${b.descripcion}` : ""}`).join("\n")
        : "sin baselines",
    );
  }
  fallar("uso: req baseline [listar | crear NOMBRE]");
}
