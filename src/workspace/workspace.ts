// Espacio de trabajo: varios clientes, cada uno con varios proyectos, y cada proyecto con su
// propia base, su carpeta de imports y su carpeta de exports.
//
//   <home>/clientes/<cliente>/<proyecto>/req-graph.db
//                                       proyecto.json
//                                       imports/{transcripciones,correos,documentos,normalizados,propuestas}/
//                                       exports/{informes,specs,csv}/

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import type { DefinicionAtributos, TipoAtributo } from "../dominio/modelo.ts";

export const NOMBRE_DB = "req-graph.db";
export const IMPORTS = {
  transcripcion: "transcripciones",
  correo: "correos",
  documento: "documentos",
} as const;
export type TipoImport = keyof typeof IMPORTS;
export const EXPORTS = ["informes", "specs", "csv"] as const;
/** El material normalizado a Markdown (lo único que lee el agente) vive aparte de los originales. */
export const NORMALIZADOS = "normalizados";

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;

export interface InfoProyecto {
  ref: string; // "cliente/proyecto"
  cliente: string;
  proyecto: string;
  dir: string;
  db: string;
  nombre: string;
  clienteNombre: string;
  descripcion: string;
  creado: string;
}

export interface ResumenProyecto extends InfoProyecto {
  modulos: number;
  tareas: number;
  eliminados: number;
  changesets: number;
  ultimoCambio: string | null;
}

/** Por defecto el workspace es la carpeta `workspace/` del propio repositorio (se versiona junto con el código). */
export function home(): string {
  return process.env.REQ_HOME ? process.env.REQ_HOME : join(import.meta.dir, "..", "..", "workspace");
}

/** ¿Hay un repositorio git en esta carpeta o en alguna superior? */
function dentroDeGit(dir: string): boolean {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, ".git"))) return true;
    if (dirname(d) === d) return false;
  }
}

function leerJson<T>(ruta: string, defecto: T): T {
  try {
    return JSON.parse(readFileSync(ruta, "utf8")) as T;
  } catch {
    return defecto;
  }
}

function escribirJson(ruta: string, datos: unknown) {
  writeFileSync(ruta, JSON.stringify(datos, null, 2) + "\n", "utf8");
}

export function validarSlug(valor: string, que: string): string {
  if (!SLUG.test(valor)) {
    throw new Error(`${que} "${valor}" no es válido: usa minúsculas, números y guiones (p. ej. "acme", "portal-web")`);
  }
  return valor;
}

export function partesRef(ref: string): { cliente: string; proyecto: string } {
  const p = ref.split("/");
  if (p.length !== 2) throw new Error(`proyecto "${ref}": usa el formato cliente/proyecto (p. ej. acme/portal-web)`);
  return { cliente: validarSlug(p[0]!, "cliente"), proyecto: validarSlug(p[1]!, "proyecto") };
}

/** Prepara el espacio de trabajo: carpeta, .gitignore y repositorio git (si git está disponible). */
export function iniciarWorkspace(): { ruta: string; creado: boolean; git: boolean } {
  const ruta = home();
  const creado = !existsSync(join(ruta, "workspace.json"));
  mkdirSync(join(ruta, "clientes"), { recursive: true });
  if (creado) {
    escribirJson(join(ruta, "workspace.json"), { version: 1, creado: new Date().toISOString() });
    writeFileSync(
      join(ruta, ".gitignore"),
      ["# Archivos temporales de SQLite (el .db se versiona)", "*.db-wal", "*.db-shm", "*.db-journal", ".req/", ""].join("\n"),
      "utf8",
    );
    writeFileSync(
      join(ruta, "README.md"),
      [
        "# Requerimientos",
        "",
        "Espacio de trabajo de [Req-Graph](https://github.com/vegacla/req-graph). Cada proyecto vive en `clientes/<cliente>/<proyecto>/`.",
        "",
        "- `req-graph.db`: grafo con todo su historial (append-only).",
        "- `imports/`: material que entró (transcripciones, correos, documentos y changesets aplicados).",
        "- `exports/`: informes, especificaciones y CSV generados.",
        "",
        "Contiene información de clientes: el repositorio que la versiona debe ser privado.",
        "",
      ].join("\n"),
      "utf8",
    );
  }
  // Si ya está dentro de un repositorio (el de Req-Graph), se versiona con él: no se crea uno anidado.
  let git = dentroDeGit(ruta);
  if (!git) {
    try {
      git = Bun.spawnSync(["git", "init", "-q"], { cwd: ruta }).exitCode === 0;
    } catch {
      git = false;
    }
  }
  return { ruta, creado, git };
}

export function dirProyecto(ref: string): string {
  const { cliente, proyecto } = partesRef(ref);
  return join(home(), "clientes", cliente, proyecto);
}

export function crearProyecto(
  ref: string,
  opts: { nombre?: string; cliente?: string; descripcion?: string } = {},
): { info: InfoProyecto; nuevo: boolean } {
  const { cliente, proyecto } = partesRef(ref);
  iniciarWorkspace();
  const dir = dirProyecto(ref);
  const nuevo = !existsSync(join(dir, "proyecto.json"));
  if (!nuevo) return { info: infoProyecto(ref)!, nuevo: false };

  const dirCliente = join(home(), "clientes", cliente);
  mkdirSync(dir, { recursive: true });
  const fCliente = join(dirCliente, "cliente.json");
  if (!existsSync(fCliente) || opts.cliente) {
    escribirJson(fCliente, { nombre: opts.cliente ?? leerJson<any>(fCliente, {}).nombre ?? cliente });
  }
  escribirJson(join(dir, "proyecto.json"), {
    nombre: opts.nombre ?? proyecto,
    descripcion: opts.descripcion ?? "",
    creado: new Date().toISOString(),
  });
  for (const sub of Object.values(IMPORTS)) mantener(join(dir, "imports", sub));
  mantener(join(dir, "imports", "propuestas"));
  mantener(join(dir, "imports", NORMALIZADOS));
  for (const sub of EXPORTS) mantener(join(dir, "exports", sub));
  return { info: infoProyecto(ref)!, nuevo: true };
}

/** Crea la carpeta con un .gitkeep para que git la conserve aunque esté vacía. */
function mantener(dir: string) {
  mkdirSync(dir, { recursive: true });
  const k = join(dir, ".gitkeep");
  if (!existsSync(k)) writeFileSync(k, "", "utf8");
}

export function infoProyecto(ref: string): InfoProyecto | null {
  const { cliente, proyecto } = partesRef(ref);
  const dir = join(home(), "clientes", cliente, proyecto);
  const f = join(dir, "proyecto.json");
  if (!existsSync(f)) return null;
  const meta = leerJson<any>(f, {});
  const cli = leerJson<any>(join(home(), "clientes", cliente, "cliente.json"), {});
  return {
    ref: `${cliente}/${proyecto}`,
    cliente,
    proyecto,
    dir,
    db: join(dir, NOMBRE_DB),
    nombre: meta.nombre ?? proyecto,
    clienteNombre: cli.nombre ?? cliente,
    descripcion: meta.descripcion ?? "",
    creado: meta.creado ?? "",
  };
}

export function listarProyectos(): InfoProyecto[] {
  const raiz = join(home(), "clientes");
  if (!existsSync(raiz)) return [];
  const out: InfoProyecto[] = [];
  for (const c of readdirSync(raiz, { withFileTypes: true })) {
    if (!c.isDirectory()) continue;
    for (const p of readdirSync(join(raiz, c.name), { withFileTypes: true })) {
      if (!p.isDirectory()) continue;
      const info = SLUG.test(c.name) && SLUG.test(p.name) ? infoProyecto(`${c.name}/${p.name}`) : null;
      if (info) out.push(info);
    }
  }
  return out.sort((a, b) => a.ref.localeCompare(b.ref));
}

/** Resuelve un nombre de proyecto: "cliente/proyecto" o solo "proyecto" si es único. */
export function resolverProyecto(nombre: string): InfoProyecto {
  if (nombre.includes("/")) {
    const i = infoProyecto(nombre);
    if (!i) throw new Error(`no existe el proyecto ${nombre}. Proyectos: ${nombres()}. Créalo con \`req proyecto crear ${nombre}\``);
    return i;
  }
  const coincide = listarProyectos().filter((p) => p.proyecto === nombre);
  if (coincide.length === 1) return coincide[0]!;
  if (coincide.length > 1) throw new Error(`"${nombre}" es ambiguo: ${coincide.map((p) => p.ref).join(", ")}. Usa cliente/proyecto`);
  throw new Error(`no existe el proyecto ${nombre}. Proyectos: ${nombres()}`);
}

function nombres(): string {
  return listarProyectos().map((p) => p.ref).join(", ") || "ninguno";
}

// ---- proyecto activo ----

const archivoActivo = () => join(home(), ".req", "activo");

export function proyectoActivo(): string | null {
  try {
    const v = readFileSync(archivoActivo(), "utf8").trim();
    return v && infoProyecto(v) ? v : null;
  } catch {
    return null;
  }
}

export function fijarActivo(ref: string) {
  mkdirSync(join(home(), ".req"), { recursive: true });
  writeFileSync(archivoActivo(), ref + "\n", "utf8");
}

/** Nombre del proyecto según su proyecto.json (vacío si no lo tiene). */
export function nombreDeProyecto(dirProy: string): string {
  return leerJson<any>(join(dirProy, "proyecto.json"), {}).nombre ?? "";
}

// ---- imports / exports ----

export function inferirTipoImport(archivo: string): TipoImport {
  const e = extname(archivo).toLowerCase();
  if (e === ".eml" || e === ".msg") return "correo";
  if ([".md", ".txt", ".vtt", ".srt"].includes(e)) return "transcripcion";
  return "documento";
}

export function fechaHoy(): string {
  return new Date().toISOString().slice(0, 10);
}

export function nombreSeguro(nombre: string): string {
  return nombre.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "") || "archivo";
}

/** Ruta libre dentro de `dir`: agrega -2, -3… si el nombre ya existe. */
export function rutaLibre(dir: string, nombre: string): string {
  mkdirSync(dir, { recursive: true });
  const ext = extname(nombre);
  const base = basename(nombre, ext);
  let ruta = join(dir, nombre);
  for (let i = 2; existsSync(ruta); i++) ruta = join(dir, `${base}-${i}${ext}`);
  return ruta;
}

/** Copia un archivo a imports/<tipo>/ del proyecto, con prefijo de fecha. Devuelve la ruta relativa al proyecto. */
export function importarArchivo(dirProy: string, origen: string, tipo: TipoImport, nombre?: string): string {
  const destino = rutaLibre(join(dirProy, "imports", IMPORTS[tipo]), `${fechaHoy()}-${nombreSeguro(nombre ?? basename(origen))}`);
  copyFileSync(origen, destino);
  return relativo(dirProy, destino);
}

export function relativo(dirProy: string, ruta: string): string {
  return relative(dirProy, ruta).replace(/\\/g, "/");
}

const TIPOS_ATRIBUTO: TipoAtributo[] = ["texto", "numero", "booleano", "opcion"];

/**
 * Atributos que declara el proyecto en proyecto.json (`atributos`): para cada clave, su tipo y, si es una opción, los
 * valores permitidos. Si no declara ninguno, los atributos son libres. Una declaración mal formada es un error.
 */
export function atributosDeclarados(dirProy: string): DefinicionAtributos | undefined {
  const bruto = leerJson<any>(join(dirProy, "proyecto.json"), {}).atributos;
  if (bruto === undefined) return undefined;
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) throw new Error('proyecto.json: "atributos" debe ser un objeto {clave: {tipo, valores?}}');
  const def: DefinicionAtributos = {};
  for (const [k, v] of Object.entries<any>(bruto)) {
    if (!TIPOS_ATRIBUTO.includes(v?.tipo)) throw new Error(`proyecto.json: el atributo "${k}" necesita un "tipo" (${TIPOS_ATRIBUTO.join(", ")})`);
    if (v.tipo === "opcion" && (!Array.isArray(v.valores) || !v.valores.length || v.valores.some((x: unknown) => typeof x !== "string")))
      throw new Error(`proyecto.json: el atributo "${k}" es una opción y necesita "valores": una lista de textos`);
    def[k] = v.tipo === "opcion" ? { tipo: v.tipo, valores: v.valores } : { tipo: v.tipo };
  }
  return def;
}
