// Lo común de los comandos de la CLI: análisis de argumentos, elección del proyecto y salida.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { comoTexto } from "../../dominio/enlaces.ts";
import { Proyecto } from "../../servicios/proyecto.ts";
import * as W from "../../workspace/workspace.ts";

const BOOLEANOS = new Set(["json", "dry-run", "deleted", "help", "cascada", "stdout", "todas", "forzar", "crudo", "pdf"]);

export interface Args {
  pos: string[];
  flags: Record<string, string | boolean>;
}

export function parsear(argv: string[]): Args {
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

export function fallar(msg: string, codigo = 1): never {
  console.error(`req: ${msg}`);
  process.exit(codigo);
}

/** Las referencias del proyecto abierto: en la salida de texto, cada texto que las nombra las escribe como «13.20». */
let referencias = new Map<string, { ref: string; cita: string; ruta: string }>();

/** Dentro de un JSON, la referencia se escribe con su etiqueta, escapada. */
const escapar = (r?: { ref: string; cita: string; ruta: string }) => (r ? { ...r, ref: JSON.stringify(r.ref).slice(1, -1) } : undefined);

export function salida(json: boolean, datos: unknown, texto: () => string) {
  const salidaJson = json ? JSON.stringify(datos, null, 2) : null;
  console.log(salidaJson !== null ? comoTexto(salidaJson, (c) => escapar(referencias.get(c))) : comoTexto(texto(), (c) => referencias.get(c)));
}

export async function leerEntrada(origen: string | undefined): Promise<string> {
  if (!origen || origen === "-") {
    if (process.stdin.isTTY) fallar("apply: pasa un archivo JSON o envía el JSON por stdin (req apply - <<'EOF' ... EOF)");
    return await Bun.stdin.text();
  }
  if (origen.trim().startsWith("{")) return origen; // JSON en línea
  if (!existsSync(origen)) fallar(`apply: no existe el archivo ${origen}`);
  return readFileSync(origen, "utf8").replace(/^﻿/, ""); // PowerShell y algunos editores agregan BOM
}

/** Los argumentos de una ejecución y el proyecto que eligen. */
export class Contexto {
  readonly pos: string[];
  readonly flags: Args["flags"];
  readonly json: boolean;
  private abiertos: Proyecto[] = [];

  constructor(args: Args) {
    this.pos = args.pos;
    this.flags = args.flags;
    this.json = !!args.flags.json;
  }

  /**
   * Elige la base, en este orden: --db, $REQ_DB, -p/--proyecto, $REQ_PROYECTO,
   * req-graph.db en el directorio actual o sus padres, y el proyecto activo del workspace.
   */
  rutaDb(): string | null {
    const flags = this.flags;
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
      const p = join(dir, W.NOMBRE_DB);
      if (existsSync(p)) return p;
      const arriba = dirname(dir);
      if (arriba === dir) break;
      dir = arriba;
    }
    const activo = W.proyectoActivo();
    return activo ? W.infoProyecto(activo)!.db : null;
  }

  abrir(): Proyecto {
    const p = this.rutaDb();
    if (!p) {
      fallar(
        `no hay proyecto. Usa -p cliente/proyecto, \`req proyecto usar cliente/proyecto\`, ejecuta desde la carpeta de un proyecto, o crea uno con \`req proyecto crear cliente/proyecto\``,
      );
    }
    if (!existsSync(p)) fallar(`no existe la base ${p}. Ejecuta \`req init --db ${p}\``);
    let proyecto: Proyecto;
    try {
      proyecto = Proyecto.abrir(p);
      referencias = new Map(proyecto.referencias().map((r) => [String(r.id), r]));
    } catch (e) {
      fallar((e as Error).message);
    }
    this.abiertos.push(proyecto);
    return proyecto;
  }

  /** Carpeta del proyecto: la que contiene la base (e imports/ y exports/). */
  dir(): string {
    const p = this.rutaDb();
    if (!p || !existsSync(p)) fallar("no hay proyecto. Usa -p cliente/proyecto o `req proyecto usar cliente/proyecto`");
    return dirname(p);
  }

  cerrar() {
    for (const p of this.abiertos) p.close();
  }
}
