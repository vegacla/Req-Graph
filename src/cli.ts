#!/usr/bin/env bun
// CLI `req`: herramientas para que un LLM (o una persona) construya y consulte el grafo.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { aplicar } from "./aplicar.ts";
import { Store } from "./db.ts";
import { buscar, diferencias, grafoEn, historial } from "./consultas.ts";
import * as F from "./formato.ts";
import { AYUDA, AYUDA_APPLY } from "./ayuda.ts";

const NOMBRE_DB = "req-graph.db";
const BOOLEANOS = new Set(["json", "dry-run", "deleted", "help", "cascada"]);

interface Args {
  pos: string[];
  flags: Record<string, string | boolean>;
}

function parsear(argv: string[]): Args {
  const pos: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-h") flags.help = true;
    else if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=", 2) as [string, string | undefined];
      if (v !== undefined) flags[k] = v;
      else if (BOOLEANOS.has(k)) flags[k] = true;
      else if (i + 1 < argv.length && !argv[i + 1]!.startsWith("--")) flags[k] = argv[++i]!;
      else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}

/** Busca la base: --db, $REQ_DB, o req-graph.db en el directorio actual o sus padres. */
function rutaDb(flags: Args["flags"]): string | null {
  if (typeof flags.db === "string") return resolve(flags.db);
  if (process.env.REQ_DB) return resolve(process.env.REQ_DB);
  let dir = process.cwd();
  while (true) {
    const p = join(dir, NOMBRE_DB);
    if (existsSync(p)) return p;
    const arriba = dirname(dir);
    if (arriba === dir) return null;
    dir = arriba;
  }
}

function abrir(flags: Args["flags"]): Store {
  const p = rutaDb(flags);
  if (!p || (!existsSync(p) && !flags.db && !process.env.REQ_DB)) {
    fallar(`no se encontró ${NOMBRE_DB} aquí ni en directorios padres. Ejecuta \`req init\` o usa --db RUTA / REQ_DB`);
  }
  if (!existsSync(p!)) fallar(`no existe la base ${p}. Ejecuta \`req init --db ${p}\``);
  return new Store(p!);
}

function fallar(msg: string, codigo = 1): never {
  console.error(`req: ${msg}`);
  process.exit(codigo);
}

function salida(json: boolean, datos: unknown, texto: () => string) {
  console.log(json ? JSON.stringify(datos, null, 2) : texto());
}

async function leerEntrada(origen: string | undefined): Promise<string> {
  if (!origen || origen === "-") {
    if (process.stdin.isTTY) fallar("apply: pasa un archivo JSON o envía el JSON por stdin (req apply - <<'EOF' ... EOF)");
    return await Bun.stdin.text();
  }
  if (origen.trim().startsWith("{")) return origen; // JSON en línea
  if (!existsSync(origen)) fallar(`apply: no existe el archivo ${origen}`);
  return readFileSync(origen, "utf8");
}

async function main() {
  const { pos, flags } = parsear(process.argv.slice(2));
  const cmd = pos[0];
  const json = !!flags.json;

  if (!cmd || cmd === "help" || (flags.help && !cmd)) {
    console.log(pos[1] === "apply" ? AYUDA_APPLY : AYUDA);
    return;
  }
  if (flags.help && cmd === "apply") return console.log(AYUDA_APPLY);
  if (flags.help) return console.log(AYUDA);

  switch (cmd) {
    case "init": {
      const p = typeof flags.db === "string" ? resolve(flags.db) : process.env.REQ_DB ? resolve(process.env.REQ_DB) : resolve(NOMBRE_DB);
      const existia = existsSync(p);
      new Store(p).close();
      console.log(existia ? `ya existía ${p}` : `creado ${p}`);
      return;
    }

    case "tree": {
      const s = abrir(flags);
      const { grafo, momento } = grafoEn(s, flags.at as string);
      let diff: Map<string, any> | undefined;
      if (typeof flags.since === "string") {
        const { grafo: antes } = grafoEn(s, flags.since);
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

    case "show": {
      const ids = pos.slice(1);
      if (!ids.length) fallar("uso: req show ID [ID...]");
      const s = abrir(flags);
      const { grafo } = grafoEn(s, flags.at as string);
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
        textos.push(F.detalle(grafo, n, (id) => s.changeset(id)));
      }
      return salida(json, out.length === 1 ? out[0] : out, () => textos.join("\n\n"));
    }

    case "history": {
      const id = pos[1]?.toUpperCase();
      if (!id) fallar("uso: req history ID");
      const s = abrir(flags);
      const h = historial(s, id);
      return salida(json, h, () => F.historialTexto(id, h));
    }

    case "search": {
      const q = pos.slice(1).join(" ");
      if (!q) fallar('uso: req search "texto" [--deleted] [--tipo modulo|tarea]');
      const s = abrir(flags);
      const { grafo } = grafoEn(s, flags.at as string);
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

    case "diff": {
      const desde = pos[1];
      if (!desde) fallar("uso: req diff DESDE [HASTA]   (baseline, cs:N o fecha; HASTA por defecto = actual)");
      const hasta = pos[2] ?? "actual";
      const s = abrir(flags);
      const a = grafoEn(s, desde);
      const b = grafoEn(s, hasta);
      const d = diferencias(a.grafo, b.grafo);
      return salida(json, { desde: a.momento, hasta: b.momento, cambios: d }, () => F.diffTexto(a.momento.etiqueta, b.momento.etiqueta, d));
    }

    case "apply": {
      const texto = await leerEntrada(pos[1]);
      let input: unknown;
      try {
        input = JSON.parse(texto);
      } catch (e) {
        fallar(`apply: JSON inválido: ${(e as Error).message}`);
      }
      const s = abrir(flags);
      const r = aplicar(s, input, {
        dryRun: !!flags["dry-run"],
        autor: (flags.autor as string) ?? process.env.REQ_AUTOR,
      });
      salida(json, r, () => F.resultadoTexto(r));
      if (!r.ok) process.exit(2);
      return;
    }

    case "baseline": {
      const sub = pos[1];
      const s = abrir(flags);
      if (sub === "crear" || sub === "create") {
        const nombre = pos[2];
        if (!nombre) fallar('uso: req baseline crear NOMBRE [--desc "texto"]');
        try {
          const b = s.crearBaseline(nombre, (flags.desc as string) ?? null, new Date().toISOString());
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

    case "log": {
      const s = abrir(flags);
      const cs = s.changesets();
      const lim = flags.limit ? Number(flags.limit) : 20;
      const conteo = new Map<number, number>();
      for (const e of s.eventos()) conteo.set(e.changeset, (conteo.get(e.changeset) ?? 0) + 1);
      const ultimos = cs.slice(-lim).reverse();
      return salida(json, ultimos.map((c) => ({ ...c, eventos: conteo.get(c.id) ?? 0 })), () => F.logTexto(ultimos, conteo, s.baselines()));
    }

    case "serve": {
      const p = rutaDb(flags);
      if (!p || !existsSync(p)) fallar(`no se encontró ${NOMBRE_DB}; ejecuta \`req init\` o usa --db`);
      const { servir } = await import("./servidor.ts");
      servir(p!, flags.port ? Number(flags.port) : 3000);
      return;
    }

    default:
      fallar(`comando desconocido "${cmd}". Usa \`req help\``);
  }
}

main().catch((e) => fallar(e instanceof Error ? e.message : String(e)));
