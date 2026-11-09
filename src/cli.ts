#!/usr/bin/env bun
// CLI `req`: herramientas para que un LLM (o una persona) construya y consulte el grafo.

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { aplicar } from "./aplicar.ts";
import { Store } from "./db.ts";
import { buscar, diferencias, grafoEn, historial } from "./consultas.ts";
import { csvNodos, informeMarkdown, specMarkdown } from "./exportar.ts";
import * as F from "./formato.ts";
import * as PR from "./propuestas.ts";
import * as W from "./workspace.ts";
import { AYUDA, AYUDA_APPLY } from "./ayuda.ts";

const NOMBRE_DB = W.NOMBRE_DB;
const BOOLEANOS = new Set(["json", "dry-run", "deleted", "help", "cascada", "stdout", "todas"]);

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
    else if (a === "-p" && i + 1 < argv.length) flags.proyecto = argv[++i]!;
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

/**
 * Elige la base, en este orden: --db, $REQ_DB, -p/--proyecto, $REQ_PROYECTO,
 * req-graph.db en el directorio actual o sus padres, y el proyecto activo del workspace.
 */
function rutaDb(flags: Args["flags"]): string | null {
  if (typeof flags.db === "string") return resolve(flags.db);
  if (process.env.REQ_DB) return resolve(process.env.REQ_DB);
  const nombre = typeof flags.proyecto === "string" ? flags.proyecto : process.env.REQ_PROYECTO;
  if (nombre) {
    try {
      return W.resolverProyecto(nombre).db;
    } catch (e) {
      fallar((e as Error).message);
    }
  }
  let dir = process.cwd();
  while (true) {
    const p = join(dir, NOMBRE_DB);
    if (existsSync(p)) return p;
    const arriba = dirname(dir);
    if (arriba === dir) break;
    dir = arriba;
  }
  const activo = W.proyectoActivo();
  return activo ? W.infoProyecto(activo)!.db : null;
}

const abiertos: Store[] = [];

function abrir(flags: Args["flags"]): Store {
  const p = rutaDb(flags);
  if (!p) {
    fallar(
      `no hay proyecto. Usa -p cliente/proyecto, \`req proyecto usar cliente/proyecto\`, ejecuta desde la carpeta de un proyecto, o crea uno con \`req proyecto crear cliente/proyecto\``,
    );
  }
  if (!existsSync(p)) fallar(`no existe la base ${p}. Ejecuta \`req init --db ${p}\``);
  const s = new Store(p);
  abiertos.push(s);
  return s;
}

/** Carpeta del proyecto: la que contiene la base (e imports/ y exports/). */
function dirDelProyecto(flags: Args["flags"]): string {
  const p = rutaDb(flags);
  if (!p || !existsSync(p)) fallar("no hay proyecto. Usa -p cliente/proyecto o `req proyecto usar cliente/proyecto`");
  return dirname(p);
}

function tituloDelProyecto(dir: string): string {
  try {
    return JSON.parse(readFileSync(join(dir, "proyecto.json"), "utf8")).nombre ?? "";
  } catch {
    return "";
  }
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
  return readFileSync(origen, "utf8").replace(/^﻿/, ""); // PowerShell y algunos editores agregan BOM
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
      // Si el proyecto tiene carpeta imports/, guarda el changeset aplicado ahí (trazabilidad del origen).
      let archivo: string | null = null;
      if (r.aplicado && r.changeset) {
        const dir = dirname(s.db.filename);
        const yaDentro = pos[1] && !pos[1].trim().startsWith("{") && pos[1] !== "-" && resolve(pos[1]).startsWith(join(dir, "imports", W.IMPORTS.changeset) + sep);
        if (!yaDentro) archivo = W.archivarChangeset(dir, r.changeset, input);
      }
      salida(json, archivo ? { ...r, archivo } : r, () => F.resultadoTexto(r) + (archivo ? `\nChangeset guardado en ${archivo}` : ""));
      if (!r.ok) process.exit(2);
      return;
    }

    case "proyecto":
    case "proyectos": {
      const sub = pos[1] ?? "listar";
      try {
        if (sub === "crear") {
          const ref = pos[2];
          if (!ref) fallar('uso: req proyecto crear cliente/proyecto [--nombre "…"] [--cliente "…"] [--desc "…"]');
          const { info, nuevo } = W.crearProyecto(ref, {
            nombre: flags.nombre as string | undefined,
            cliente: flags.cliente as string | undefined,
            descripcion: flags.desc as string | undefined,
          });
          new Store(info.db).close();
          if (!W.proyectoActivo()) W.fijarActivo(info.ref);
          return salida(json, { ...info, nuevo }, () =>
            `${nuevo ? "creado" : "ya existía"} ${info.ref}  (${info.dir})${W.proyectoActivo() === info.ref ? "\nproyecto activo: " + info.ref : ""}`,
          );
        }
        if (sub === "usar") {
          const ref = pos[2];
          if (!ref) fallar("uso: req proyecto usar cliente/proyecto");
          const info = W.resolverProyecto(ref);
          W.fijarActivo(info.ref);
          return salida(json, info, () => `proyecto activo: ${info.ref}`);
        }
        if (sub === "info") {
          const info = pos[2] ? W.resolverProyecto(pos[2]) : (() => {
            const a = W.proyectoActivo();
            if (!a) fallar("no hay proyecto activo");
            return W.infoProyecto(a)!;
          })();
          const r = W.resumenProyecto(info);
          return salida(json, r, () =>
            [`${r.ref}  ${r.nombre}  (cliente: ${r.clienteNombre})`, r.dir, `${r.modulos} módulos · ${r.tareas} tareas · ${r.eliminados} eliminados · ${r.changesets} changesets`].join("\n"),
          );
        }
        if (sub === "listar" || sub === "list") {
          const activo = W.proyectoActivo();
          const rs = W.listarProyectos().map(W.resumenProyecto);
          return salida(json, { workspace: W.home(), activo, proyectos: rs }, () =>
            rs.length
              ? rs
                  .map((r) => `${r.ref === activo ? "*" : " "} ${r.ref.padEnd(28)} ${String(r.modulos).padStart(3)} mód · ${String(r.tareas).padStart(3)} tareas · ${String(r.changesets).padStart(3)} cs   ${r.nombre}`)
                  .join("\n") + `\n(workspace: ${W.home()}; * = activo)`
              : `sin proyectos en ${W.home()}. Crea uno con \`req proyecto crear cliente/proyecto\``,
          );
        }
      } catch (e) {
        fallar((e as Error).message);
      }
      fallar("uso: req proyecto [listar | crear cliente/proyecto | usar cliente/proyecto | info [cliente/proyecto]]");
    }

    case "propuesta":
    case "propuestas": {
      const sub = pos[1] ?? "listar";
      const dir = dirDelProyecto(flags);
      const s = abrir(flags);
      const autor = (flags.autor as string) ?? process.env.REQ_AUTOR ?? null;
      const buscarP = (ref: string | undefined) => {
        if (!ref) fallar(`uso: req propuesta ${sub} ID   (p. ej. P-0001)`);
        const p = PR.buscarPropuesta(dir, ref);
        if (!p) fallar(`no existe la propuesta ${ref}. Mira las pendientes con \`req propuesta\``);
        return p;
      };
      const resumen = (p: PR.Propuesta) => {
        const cs = p.changeset;
        const rev = p.estado === "pendiente" ? PR.revisar(s, p) : null;
        const marca = p.estado !== "pendiente" ? ` [${p.estado}${p.resolucion?.changeset ? ` → #${p.resolucion.changeset}` : ""}]` : PR.desactualizada(s, p) ? " [grafo cambió desde la propuesta]" : "";
        return `${p.id}  ${cs.motivo}${marca}\n    ${(cs.ops ?? []).length} ops${cs.origen ? ` · origen: ${cs.origen}` : ""} · ${F.fechaCorta(p.creada)}${rev && !rev.ok ? " · ya no se puede aplicar" : ""}`;
      };

      if (sub === "crear") {
        const texto = await leerEntrada(pos[2]);
        let input: any;
        try {
          input = JSON.parse(texto);
        } catch (e) {
          fallar(`propuesta crear: JSON inválido: ${(e as Error).message}`);
        }
        const r = PR.crearPropuesta(s, dir, input, autor ?? undefined);
        if (!r.ok) {
          salida(json, r.resultado, () => `No se guardó la propuesta: el changeset tiene errores.\n` + F.resultadoTexto(r.resultado));
          process.exit(2);
        }
        const rel = W.relativo(dir, r.propuesta.archivo);
        return salida(json, { id: r.propuesta.id, archivo: rel, resultado: r.resultado }, () =>
          `Propuesta ${r.propuesta.id} guardada en ${rel} (pendiente de revisión)\n` +
          F.resultadoTexto(r.resultado) +
          `\n\nRevisa con \`req propuesta ver ${r.propuesta.id}\`; aplica con \`req propuesta aplicar ${r.propuesta.id}\` o descarta con \`req propuesta rechazar ${r.propuesta.id} --razon "…"\`.`,
        );
      }
      if (sub === "listar" || sub === "list") {
        const pend = PR.pendientes(dir);
        const todas = flags.todas ? PR.procesadas(dir) : [];
        const lista = [...pend, ...todas];
        return salida(
          json,
          lista.map((p) => ({ id: p.id, estado: p.estado, motivo: p.changeset.motivo, origen: p.changeset.origen ?? null, ops: (p.changeset.ops ?? []).length, creada: p.creada, desactualizada: PR.desactualizada(s, p), resolucion: p.resolucion ?? null })),
          () => (lista.length ? lista.map(resumen).join("\n") : "sin propuestas pendientes"),
        );
      }
      if (sub === "ver") {
        const p = buscarP(pos[2]);
        const rev = p.estado === "pendiente" ? PR.revisar(s, p) : null;
        return salida(json, { ...p, revision: rev }, () =>
          resumen(p) + (rev ? "\n\n" + F.resultadoTexto(rev) : p.resolucion?.razon ? `\n    razón: ${p.resolucion.razon}` : ""),
        );
      }
      if (sub === "aplicar") {
        const p = buscarP(pos[2]);
        if (p.estado !== "pendiente") fallar(`la propuesta ${p.id} ya está ${p.estado}`);
        const { resultado, archivo } = PR.aprobarPropuesta(s, dir, p, autor);
        salida(json, { ...resultado, archivo }, () =>
          F.resultadoTexto(resultado) + (resultado.ok ? `\nPropuesta ${p.id} aplicada${archivo ? `; changeset guardado en ${archivo}` : ""}` : `\nLa propuesta ${p.id} sigue pendiente: corrígela o recházala.`),
        );
        if (!resultado.ok) process.exit(2);
        return;
      }
      if (sub === "rechazar") {
        const p = buscarP(pos[2]);
        if (p.estado !== "pendiente") fallar(`la propuesta ${p.id} ya está ${p.estado}`);
        const razon = flags.razon as string;
        if (!razon || razon === "true") fallar('uso: req propuesta rechazar ID --razon "por qué se descarta"');
        PR.rechazarPropuesta(dir, p, razon, autor);
        return salida(json, { id: p.id, estado: "rechazada", razon }, () => `Propuesta ${p.id} rechazada (se conserva en imports/propuestas/procesadas/)`);
      }
      fallar("uso: req propuesta [listar [--todas] | crear ARCHIVO|- | ver ID | aplicar ID | rechazar ID --razon …]");
    }

    case "importar": {
      const origen = pos[1];
      if (!origen) fallar("uso: req importar ARCHIVO [--tipo transcripcion|correo|documento|changeset] [--nombre NOMBRE]");
      const dir = dirDelProyecto(flags);
      let ruta = origen;
      let nombre = flags.nombre as string | undefined;
      if (origen === "-") {
        if (!nombre) fallar("importar: con stdin indica --nombre (p. ej. --nombre reunion-kickoff.md)");
        const tmp = join(dir, ".importando.tmp");
        writeFileSync(tmp, await Bun.stdin.text());
        ruta = tmp;
      } else if (!existsSync(origen)) fallar(`importar: no existe ${origen}`);
      const tipo = (flags.tipo as W.TipoImport | undefined) ?? W.inferirTipoImport(nombre ?? origen);
      if (!(tipo in W.IMPORTS)) fallar(`importar: tipo "${tipo}" no válido. Usa ${Object.keys(W.IMPORTS).join(", ")}`);
      const rel = W.importarArchivo(dir, ruta, tipo, nombre);
      if (origen === "-") unlinkSync(ruta);
      return salida(json, { tipo, ruta: rel, absoluta: join(dir, rel) }, () => `${rel}\n(úsalo como "origen" del changeset)`);
    }

    case "exportar": {
      const que = pos[1];
      const dir = dirDelProyecto(flags);
      const s = abrir(flags);
      const titulo = tituloDelProyecto(dir);
      let contenido: string;
      let sub: string;
      let nombre: string;
      const hoy = W.fechaHoy();
      if (que === "informe") {
        const desde = (flags.desde as string) ?? pos[2];
        if (!desde) fallar("uso: req exportar informe --desde BASELINE|cs:N|fecha [--hasta M]");
        const hasta = (flags.hasta as string) ?? "actual";
        contenido = informeMarkdown(s, desde, hasta, titulo ? `Cambios de alcance — ${titulo}` : "");
        sub = "informes";
        nombre = `${hoy}-${W.nombreSeguro(desde)}-a-${W.nombreSeguro(hasta)}.md`;
      } else if (que === "spec") {
        contenido = specMarkdown(s, flags.at as string, titulo ? `Especificación — ${titulo}` : "");
        sub = "specs";
        nombre = `${hoy}-spec-${W.nombreSeguro((flags.at as string) ?? "actual")}.md`;
      } else if (que === "csv") {
        contenido = csvNodos(s, flags.at as string, !!flags.deleted);
        sub = "csv";
        nombre = `${hoy}-nodos-${W.nombreSeguro((flags.at as string) ?? "actual")}.csv`;
      } else fallar("uso: req exportar informe|spec|csv  (ver `req help`)");
      if (flags.stdout) return void process.stdout.write(contenido);
      mkdirSync(join(dir, "exports", sub), { recursive: true });
      const destino = W.rutaLibre(join(dir, "exports", sub), nombre);
      writeFileSync(destino, contenido, "utf8");
      const rel = W.relativo(dir, destino);
      return salida(json, { ruta: rel, absoluta: destino }, () => `generado ${rel}`);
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
      const { servir, servirWorkspace } = await import("./servidor.ts");
      const puerto = flags.port ? Number(flags.port) : 3000;
      const explicito = flags.db || process.env.REQ_DB || flags.proyecto || process.env.REQ_PROYECTO;
      const p = explicito ? rutaDb(flags) : null;
      if (p) {
        if (!existsSync(p)) fallar(`no existe la base ${p}`);
        servir(p, puerto);
      } else if (W.listarProyectos().length) {
        servirWorkspace(puerto);
      } else {
        const local = rutaDb(flags);
        if (!local || !existsSync(local)) fallar(`no hay proyectos. Crea uno con \`req proyecto crear cliente/proyecto\``);
        servir(local, puerto);
      }
      return;
    }

    default:
      fallar(`comando desconocido "${cmd}". Usa \`req help\``);
  }
}

main()
  .then(() => {
    // `serve` mantiene el proceso vivo; el resto cierra las bases volcando el WAL al .db
    for (const s of abiertos) s.close();
  })
  .catch((e) => fallar(e instanceof Error ? e.message : String(e)));
