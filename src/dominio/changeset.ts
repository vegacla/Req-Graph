// Validación de changesets contra un grafo en memoria. Puro: no escribe nada; devuelve el resultado y, si procede,
// lo que hay que escribir. Quien persiste es `aplicar` (src/aplicar.ts).

import { Grafo } from "./grafo.ts";
import { guardarEntrada, plano } from "./enlaces.ts";
import { errorDeFrase, LIMITES } from "./limites.ts";
import { CAMPOS_EDITABLES, TIPOS, type Atributos, type ChangesetInput, type DefinicionAtributos, type Nodo, type Nota, type OpNombre, type ReferenciaPlan, type Tipo } from "./modelo.ts";
import { similitud } from "./texto.ts";

export interface Mensaje {
  op: number | null; // índice de la op (0-based) o null si es del changeset
  mensaje: string;
  /** Solo en los avisos de parecido: el nodo que se crea y el nodo existente al que se parece. */
  nodo?: string;
  otro?: string;
}

export interface Cambio {
  op: number;
  accion: "crear" | "editar" | "mover" | "eliminar" | "restaurar";
  id: string;
  titulo: string;
  detalle: string;
}

export interface Resultado {
  ok: boolean;
  aplicado: boolean;
  dryRun: boolean;
  changeset: number | null;
  errores: Mensaje[];
  advertencias: Mensaje[];
  cambios: Cambio[];
  refs: Record<string, string>;
  /** Lo que se validó del changeset y hay que guardar aparte: la nota y las referencias ya comprobadas contra el archivo. */
  nota: Nota | null;
  referencias: ReferenciaPlan[];
}

export interface OpcionesAplicar {
  dryRun?: boolean;
  fecha?: string;
  autor?: string;
  /** Umbral de similitud de títulos para advertir posibles duplicados. */
  umbralDuplicado?: number;
  /** Atributos declarados por el proyecto (proyecto.json). Si se dan, los atributos de los nodos se validan contra ellos. */
  atributos?: DefinicionAtributos;
  /** Resuelve la ruta de un archivo de entrada a su id en `fuentes` (la persistencia la pone quien llama). */
  resolverFuente?: (ruta: string) => number | null;
  /**
   * Lee las líneas `desde`-`hasta` (y, si se pide, la `celda`) de un archivo normalizado: devuelve su id en `fuentes` y
   * el texto literal, o el motivo por el que no se puede. La lectura la pone quien llama (el dominio no toca archivos).
   */
  citar?: (ruta: string, desde: number, hasta: number, celda?: number) => { fuente: number; texto: string } | { error: string };
  /** Alias de `referencias` que se usan fuera del changeset (en las preguntas de una propuesta), para no avisar de que sobran. */
  referenciasUsadas?: Iterable<string>;
}

export const CLAVES_OPERACION: Record<string, string[]> = {
  crear: ["op", "ref", "id", "padre", "tipo", "titulo", "descripcion", "estado", "criterios", "etiquetas", "atributos", "fuentes"],
  editar: ["op", "id", "titulo", "descripcion", "tipo", "estado", "criterios", "etiquetas", "atributos", "fuentes"],
  mover: ["op", "id", "padre"],
  eliminar: ["op", "id", "razon", "cascada"],
  restaurar: ["op", "id", "padre", "cascada"],
};

const ID_VALIDO = /^[A-Z][A-Z0-9_-]{0,39}$/;
const CLAVE_ATRIBUTO = /^[a-z][a-z0-9_-]*$/;

/** Lo que hay que escribir si el changeset es válido y no es un dry-run. */
export interface Escritura {
  changeset: { motivo: string; nota: Nota | null; origen: string | null; fuente: number | null; autor: string | null; fecha: string };
  eventos: { nodo: string; op: OpNombre; datos: Record<string, unknown> }[];
  /** Las referencias que el changeset define; los eventos y la nota las nombran con marcas `@alias` que quien escribe cambia por su id. */
  referencias: ReferenciaPlan[];
}

export interface Plan {
  res: Resultado;
  escribir: Escritura | null;
}

/** Valida el changeset contra `grafoBase` (el estado actual) sin escribir nada. */
/** Contexto para validar los textos con referencias de un changeset o de una propuesta. */
export interface ContextoTextos {
  /** Los alias definidos en `referencias`. */
  conocidas: ReadonlySet<string>;
  /** Se anotan aquí los alias que algún texto usa. */
  usadas: Set<string>;
  /** Cómo se escribe una referencia (su `ref`) para medir el largo del texto. */
  etiqueta: (alias: string) => string;
}

/** El largo de un texto guardado con marcas, contando cada referencia como la etiqueta con que se escribe. */
export const largoPlano = (guardado: string, ctx: ContextoTextos): string => plano(guardado, (c) => ctx.etiqueta(c.replace(/^@/, "")));

/** Valida un texto (string o tramos) con su tope y lo deja guardado con marcas. */
export function validarTexto(valor: unknown, campo: string, max: number, donde: string, ctx: ContextoTextos, err: (m: string) => void): string | null {
  const g = guardarEntrada(valor, campo, ctx.conocidas, err, ctx.usadas);
  if (g === null) return null;
  const e = errorDeFrase(campo, largoPlano(g, ctx), max, donde);
  if (e) {
    err(e);
    return null;
  }
  return g;
}

/**
 * La nota de un changeset: `resumen` (una o dos frases), `criterios` y `pendientes` (listas de una frase cada una); cada
 * texto puede nombrar referencias. Devuelve la nota normalizada (sin campos vacíos) o null si no dice nada.
 */
export function normalizarNota(raw: unknown, err: (mensaje: string) => void, ctx: ContextoTextos): Nota | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    err('"nota" debe ser un objeto {"resumen": "…", "criterios": ["…"], "pendientes": ["…"]}');
    return null;
  }
  const o = raw as Record<string, unknown>;
  const desconocidas = Object.keys(o).filter((k) => !["resumen", "criterios", "pendientes"].includes(k));
  if (desconocidas.length) err(`clave desconocida en "nota": ${desconocidas.map((k) => `"${k}"`).join(", ")}; válidas: resumen, criterios, pendientes`);
  const nota: Nota = { criterios: [], pendientes: [] };
  if (o.resumen !== undefined && !(typeof o.resumen === "string" && !o.resumen.trim())) {
    const g = validarTexto(typeof o.resumen === "string" ? o.resumen.trim() : o.resumen, '"nota.resumen"', LIMITES.resumen, "Resúmelo en una o dos frases; los criterios y lo pendiente van en sus listas.", ctx, err);
    if (g) nota.resumen = g;
  }
  for (const k of ["criterios", "pendientes"] as const) {
    const v = o[k];
    if (v === undefined) continue;
    if (!Array.isArray(v)) {
      err(`"nota.${k}" debe ser una lista de textos`);
      continue;
    }
    v.forEach((x: unknown, j: number) => {
      if (typeof x === "string" && !x.trim()) return;
      const g = validarTexto(typeof x === "string" ? x.trim() : x, `"nota.${k}[${j}]"`, LIMITES.itemNota, "Una frase por elemento: divide la lista en más elementos.", ctx, err);
      if (g) nota[k].push(g);
    });
  }
  return nota.resumen || nota.criterios.length || nota.pendientes.length ? nota : null;
}

const espacios = (t: string) => t.replace(/\s+/g, " ").trim();

export function planificar(grafoBase: Grafo, ultimoChangeset: number, input: unknown, opts: OpcionesAplicar = {}): Plan {
  const fecha = opts.fecha ?? new Date().toISOString();
  const umbral = opts.umbralDuplicado ?? 0.6;
  const res: Resultado = {
    ok: false,
    aplicado: false,
    dryRun: !!opts.dryRun,
    changeset: null,
    errores: [],
    advertencias: [],
    cambios: [],
    refs: {},
    nota: null,
    referencias: [],
  };
  const err = (op: number | null, m: string) => res.errores.push({ op, mensaje: m });
  const adv = (op: number | null, m: string, par?: { nodo: string; otro: string }) => res.advertencias.push({ op, mensaje: m, ...par });

  // ---- forma general ----
  const cs = input as Partial<ChangesetInput>;
  if (!cs || typeof cs !== "object" || Array.isArray(cs)) {
    err(null, 'la entrada debe ser un objeto JSON {"motivo": ..., "ops": [...]}');
    return { res, escribir: null };
  }
  if (typeof cs.motivo !== "string" || !cs.motivo.trim())
    err(null, '"motivo" es obligatorio: explica por qué se hace el cambio (p. ej. "Reunión 6-nov: cliente pidió X")');
  else {
    const e = errorDeFrase('"motivo"', cs.motivo.trim(), LIMITES.motivo, 'Deja aquí el titular y mueve el detalle a "nota": {"resumen": "…", "criterios": ["…"], "pendientes": ["…"]}');
    if (e) err(null, e);
  }
  if (!Array.isArray(cs.ops) || cs.ops.length === 0) err(null, '"ops" debe ser una lista no vacía de operaciones');
  for (const k of Object.keys(cs)) {
    if (!["motivo", "nota", "origen", "fuente", "referencias", "autor", "ops"].includes(k)) err(null, `clave desconocida en el changeset: "${k}"`);
  }
  // la fuente del changeset: el archivo del que se extrajo
  let fuenteCs: number | null = null;
  if (cs.fuente !== undefined) {
    fuenteCs = typeof cs.fuente === "string" ? (opts.resolverFuente?.(cs.fuente) ?? null) : null;
    if (fuenteCs === null) err(null, `"fuente" (${JSON.stringify(cs.fuente)}) no está registrada ni existe en el proyecto; normalízala con \`req normalizar\``);
  }

  // ---- referencias: partes citadas del archivo normalizado; el sistema copia el texto literal ----
  const catalogo = new Map<string, ReferenciaPlan>();
  const conocidas = new Set<string>();
  const usadas = new Set<string>(opts.referenciasUsadas ?? []);
  if (cs.referencias !== undefined) {
    const bruto = cs.referencias as unknown;
    if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) err(null, '"referencias" debe ser un objeto {"alias": {"lineas": [desde, hasta]}}');
    else {
      for (const [alias, e] of Object.entries(bruto as Record<string, any>)) {
        conocidas.add(alias);
        const donde = `referencias["${alias}"]`;
        if (!e || typeof e !== "object" || Array.isArray(e)) {
          err(null, `${donde} debe ser un objeto {"lineas": [desde, hasta]}`);
          continue;
        }
        const extra = Object.keys(e).filter((k) => !["fuente", "ref", "lineas", "celda", "cita"].includes(k));
        if (extra.length) {
          err(null, `${donde}: claves desconocidas ${extra.map((k) => `"${k}"`).join(", ")}; válidas: fuente, ref, lineas, celda, cita`);
          continue;
        }
        const ls = e.lineas;
        if (!Array.isArray(ls) || ls.length < 1 || ls.length > 2 || ls.some((n: unknown) => !Number.isInteger(n) || (n as number) < 1)) {
          err(null, `${donde}: "lineas" debe ser [desde] o [desde, hasta], con enteros desde 1 (los números de línea del archivo normalizado)`);
          continue;
        }
        const desde = ls[0] as number;
        const hasta = (ls[1] ?? ls[0]) as number;
        if (hasta < desde) {
          err(null, `${donde}: "lineas" va de menor a mayor`);
          continue;
        }
        if (e.celda !== undefined && (!Number.isInteger(e.celda) || e.celda < 1)) {
          err(null, `${donde}: "celda" es la columna de la fila de tabla, desde 1`);
          continue;
        }
        if (e.ref !== undefined && (typeof e.ref !== "string" || !e.ref.trim())) {
          err(null, `${donde}: "ref" debe ser texto (cómo nombra el documento esa parte, p. ej. "10.9")`);
          continue;
        }
        if (e.cita !== undefined && typeof e.cita !== "string") {
          err(null, `${donde}: "cita" debe ser texto`);
          continue;
        }
        const ruta = e.fuente !== undefined ? e.fuente : cs.fuente;
        if (typeof ruta !== "string" || !ruta.trim()) {
          err(null, `${donde}: falta la fuente; indica "fuente" en el changeset o en la referencia`);
          continue;
        }
        if (!opts.citar) {
          err(null, `${donde}: las referencias solo se pueden comprobar en un proyecto con carpeta`);
          continue;
        }
        const r = opts.citar(ruta, desde, hasta, e.celda);
        if ("error" in r) {
          err(null, `${donde}: ${r.error}`);
          continue;
        }
        if (e.cita !== undefined && espacios(e.cita) !== espacios(r.texto)) {
          err(null, `${donde}: la cita no coincide con las líneas ${desde}-${hasta}; el texto ahí es: «${r.texto}». Quita "cita": el sistema copia el texto`);
          continue;
        }
        catalogo.set(alias, { alias, fuente: r.fuente, ref: (e.ref ?? alias).trim(), desde, hasta, celda: e.celda ?? null, cita: r.texto });
      }
    }
  }
  const ctxTextos: ContextoTextos = { conocidas, usadas, etiqueta: (a) => catalogo.get(a)?.ref ?? a };
  const nota = normalizarNota(cs.nota, (m) => err(null, m), ctxTextos);
  res.nota = nota;
  res.referencias = [...catalogo.values()];
  if (res.errores.length) return { res, escribir: null };

  const base = grafoBase;
  const g = base.clonar();
  const csId = ultimoChangeset + 1;
  const eventos: Escritura["eventos"] = [];
  const emitir = (nodo: string, op: OpNombre, datos: Record<string, unknown>) => {
    eventos.push({ nodo, op, datos });
    g.aplicar({ nodo, op, datos, fecha, changeset: csId });
  };

  const refs = res.refs;
  const contadores = contadoresIniciales(base);

  /** Resuelve "$ref" o un ID (insensible a mayúsculas). */
  const resolver = (i: number, valor: unknown, campo: string): string | null | undefined => {
    if (valor === null) return null;
    if (typeof valor !== "string" || !valor.trim()) {
      err(i, `"${campo}" debe ser un ID o una $referencia`);
      return undefined;
    }
    if (valor.startsWith("$")) {
      const r = refs[valor];
      if (!r) err(i, `referencia ${valor} no definida (las refs deben crearse en una op anterior del mismo lote)`);
      return r;
    }
    const id = valor.trim().toUpperCase();
    if (!g.get(id)) {
      err(i, `no existe el nodo ${id}${sugerirId(g, id)}`);
      return undefined;
    }
    return id;
  };

  const validarPadre = (i: number, padre: string | null | undefined, tipo: Tipo, campo = "padre"): boolean => {
    if (padre === undefined) return false;
    if (padre === null) {
      if (tipo === "tarea") {
        err(i, `una tarea necesita "${campo}" (un módulo). Solo los módulos pueden estar en la raíz`);
        return false;
      }
      return true;
    }
    const p = g.get(padre)!;
    if (p.eliminado) {
      err(i, `el padre ${padre} está eliminado; restáuralo primero o elige otro padre`);
      return false;
    }
    if (p.tipo !== "modulo") {
      err(
        i,
        `${padre} ("${p.titulo}") es una tarea y no puede tener hijos. ` +
          `Si debe desglosarse, conviértelo primero: {"op":"editar","id":"${padre}","tipo":"modulo"}`,
      );
      return false;
    }
    return true;
  };

  /** Atributos: objeto de clave y valor (texto, número o booleano). Las claves se ordenan para comparar por igualdad. */
  const normalizarAtributos = (i: number, v: unknown): Atributos | undefined => {
    if (v === undefined) return undefined;
    if (!v || typeof v !== "object" || Array.isArray(v)) {
      err(i, '"atributos" debe ser un objeto {"clave": valor}');
      return undefined;
    }
    const def = opts.atributos;
    const out: Atributos = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (!CLAVE_ATRIBUTO.test(k)) {
        err(i, `atributo "${k}": la clave usa minúsculas, números y guiones`);
        continue;
      }
      const valido = (typeof x === "string" && x.trim() !== "") || typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x));
      if (!valido) {
        err(i, `atributo "${k}": el valor debe ser texto no vacío, número o booleano`);
        continue;
      }
      if (def) {
        const d = def[k];
        if (!d) {
          err(i, `atributo "${k}" no está declarado en el proyecto; declarados: ${Object.keys(def).join(", ") || "ninguno"}`);
          continue;
        }
        const esperado = d.tipo === "numero" ? "number" : d.tipo === "booleano" ? "boolean" : "string";
        if (typeof x !== esperado) {
          err(i, `atributo "${k}": debe ser de tipo ${d.tipo}`);
          continue;
        }
        if (d.tipo === "opcion" && d.valores && !d.valores.includes(x as string)) {
          err(i, `atributo "${k}": "${x}" no es válido; usa: ${d.valores.join(", ")}`);
          continue;
        }
      }
      out[k] = typeof x === "string" ? x.trim() : (x as number | boolean);
    }
    return out;
  };

  /** Las referencias que cita un nodo: alias de `referencias`. Se guardan con la marca `@alias` hasta que se les da su id. */
  const normalizarFuentes = (i: number, v: unknown): string[] | undefined => {
    if (v === undefined) return undefined;
    if (!Array.isArray(v) || v.some((a) => typeof a !== "string")) {
      err(i, '"fuentes" debe ser una lista de alias de "referencias", p. ej. ["10.9", "13.20"]');
      return undefined;
    }
    const out: string[] = [];
    for (const alias of v as string[]) {
      if (!conocidas.has(alias)) {
        err(i, `fuentes: la referencia "${alias}" no está en "referencias"; definidas: ${[...conocidas].join(", ") || "ninguna"}`);
        continue;
      }
      usadas.add(alias);
      if (!out.includes(`@${alias}`)) out.push(`@${alias}`);
    }
    return out;
  };

  cs.ops!.forEach((raw, i) => {
    const o = raw as any;
    if (!o || typeof o !== "object" || typeof o.op !== "string" || !CLAVES_OPERACION[o.op]) {
      err(i, `op inválida; usa una de: ${Object.keys(CLAVES_OPERACION).join(", ")}`);
      return;
    }
    const desconocidas = Object.keys(o).filter((k) => !CLAVES_OPERACION[o.op]!.includes(k));
    if (desconocidas.length) {
      err(i, `${o.op}: claves desconocidas ${desconocidas.map((k) => `"${k}"`).join(", ")}; válidas: ${CLAVES_OPERACION[o.op]!.slice(1).join(", ")}`);
      return;
    }
    const nErr = res.errores.length;
    let atr: Atributos | undefined;
    let fue: string[] | undefined;
    const validarCampos = () => {
      atr = normalizarAtributos(i, o.atributos);
      fue = normalizarFuentes(i, o.fuentes);
      if (o.titulo !== undefined && (typeof o.titulo !== "string" || !o.titulo.trim())) err(i, '"titulo" debe ser texto no vacío');
      if (o.descripcion !== undefined && typeof o.descripcion !== "string") err(i, '"descripcion" debe ser texto');
      if (o.estado !== undefined && (typeof o.estado !== "string" || !o.estado.trim())) err(i, '"estado" debe ser texto no vacío');
      for (const k of ["criterios", "etiquetas"]) {
        if (o[k] !== undefined && (!Array.isArray(o[k]) || o[k].some((x: unknown) => typeof x !== "string")))
          err(i, `"${k}" debe ser una lista de textos`);
      }
      if (o.tipo !== undefined && !TIPOS.includes(o.tipo)) err(i, `"tipo" debe ser "modulo" o "tarea"`);
    };

    switch (o.op) {
      case "crear": {
        validarCampos();
        if (o.tipo === undefined) err(i, 'crear: falta "tipo" ("modulo" o "tarea")');
        if (o.titulo === undefined) err(i, 'crear: falta "titulo"');
        if (o.ref !== undefined && (typeof o.ref !== "string" || !/^\$[\w-]+$/.test(o.ref)))
          err(i, '"ref" debe tener la forma "$nombre"');
        if (o.ref && refs[o.ref]) err(i, `la referencia ${o.ref} ya se usó en este lote`);
        let id: string | undefined;
        if (o.id !== undefined) {
          id = String(o.id).trim().toUpperCase();
          if (!ID_VALIDO.test(id)) err(i, `ID "${o.id}" inválido: usa mayúsculas, números y guiones (p. ej. M-REPORTES)`);
          else if (g.get(id)) err(i, `el ID ${id} ya existe${g.get(id)!.eliminado ? " (eliminado; usa restaurar)" : ""}`);
        }
        const padre = o.padre === undefined ? null : resolver(i, o.padre, "padre");
        if (res.errores.length > nErr) return;
        if (!validarPadre(i, padre, o.tipo)) return;
        id ??= siguienteId(o.tipo, contadores, g);
        // Posibles duplicados (incluye eliminados: suele ser algo que se descartó antes).
        const parecidos = [...g.nodos.values()]
          .map((n) => ({ n, s: similitud(o.titulo, n.titulo) }))
          .filter((x) => x.s >= umbral)
          .sort((a, b) => b.s - a.s)
          .slice(0, 3);
        for (const { n, s } of parecidos) {
          adv(
            i,
            `"${o.titulo}" se parece a ${n.id} "${n.titulo}"` +
              `${n.eliminado ? ` (ELIMINADO el ${n.modificado.slice(0, 10)}; revisa \`req history ${n.id}\` antes de recrearlo)` : ` (en ${rutaTexto(g, n)})`}` +
              ` · similitud ${Math.round(s * 100)}%`,
            { nodo: id, otro: n.id },
          );
        }
        const datos: Record<string, unknown> = { tipo: o.tipo, titulo: o.titulo.trim(), padre };
        if (o.descripcion) datos.descripcion = o.descripcion;
        if (o.estado) datos.estado = o.estado;
        if (o.criterios?.length) datos.criterios = o.criterios;
        if (o.etiquetas?.length) datos.etiquetas = o.etiquetas;
        if (atr && Object.keys(atr).length) datos.atributos = atr;
        if (fue?.length) datos.fuentes = fue;
        emitir(id, "crear", datos);
        if (o.ref) refs[o.ref] = id;
        res.cambios.push({ op: i, accion: "crear", id, titulo: o.titulo, detalle: `${o.tipo} en ${padre ?? "(raíz)"}` });
        return;
      }

      case "editar": {
        validarCampos();
        const id = resolver(i, o.id, "id");
        if (res.errores.length > nErr || !id) return;
        const n = g.get(id)!;
        if (n.eliminado) return err(i, `${id} está eliminado; usa {"op":"restaurar","id":"${id}"} antes de editarlo`);
        const datos: Record<string, unknown> = {};
        const partes: string[] = [];
        for (const k of CAMPOS_EDITABLES) {
          const nuevo = k === "atributos" ? atr : k === "fuentes" ? fue : o[k];
          if (nuevo === undefined) continue;
          if (JSON.stringify((n as any)[k]) === JSON.stringify(nuevo)) continue;
          datos[k] = nuevo;
          partes.push(k === "tipo" || k === "estado" ? `${k}: ${(n as any)[k]} → ${nuevo}` : k);
        }
        if (!Object.keys(datos).length) {
          adv(i, `editar ${id}: no hay cambios respecto al estado actual; se omite`);
          return;
        }
        if (datos.tipo === "tarea" && g.hijos(id).length)
          return err(i, `${id} tiene ${g.hijos(id).length} hijos vivos; no puede convertirse en tarea`);
        if (datos.tipo === "tarea" && n.padre === null)
          return err(i, `${id} está en la raíz; una tarea necesita un módulo padre (muévelo primero)`);
        emitir(id, "editar", datos);
        res.cambios.push({ op: i, accion: "editar", id, titulo: n.titulo, detalle: partes.join(", ") });
        return;
      }

      case "mover": {
        if (!("padre" in o)) return err(i, 'mover: falta "padre" (ID, $ref o null para la raíz)');
        const id = resolver(i, o.id, "id");
        const padre = resolver(i, o.padre, "padre");
        if (res.errores.length > nErr || !id || padre === undefined) return;
        const n = g.get(id)!;
        if (n.eliminado) return err(i, `${id} está eliminado; usa restaurar (puede llevar "padre")`);
        if (n.padre === padre) {
          adv(i, `mover ${id}: ya está en ${padre ?? "la raíz"}; se omite`);
          return;
        }
        if (padre && g.esDescendiente(padre, id)) return err(i, `no se puede mover ${id} dentro de sí mismo o de un descendiente (${padre})`);
        if (!validarPadre(i, padre, n.tipo)) return;
        const desde = n.padre;
        emitir(id, "mover", { padre, desde });
        res.cambios.push({ op: i, accion: "mover", id, titulo: n.titulo, detalle: `${desde ?? "(raíz)"} → ${padre ?? "(raíz)"}` });
        return;
      }

      case "eliminar": {
        const id = resolver(i, o.id, "id");
        if (res.errores.length > nErr || !id) return;
        if (o.razon !== undefined && typeof o.razon !== "string") return err(i, '"razon" debe ser texto');
        if (typeof o.razon === "string") {
          const e = errorDeFrase('"razon"', o.razon, LIMITES.razon, "Resúmela en una frase: el detalle va en la nota del changeset.");
          if (e) return err(i, e);
        }
        const n = g.get(id)!;
        if (n.eliminado) {
          adv(i, `${id} ya estaba eliminado; se omite`);
          return;
        }
        const desc = g.descendientes(id);
        if (desc.length && !o.cascada)
          return err(
            i,
            `${id} tiene ${desc.length} descendientes vivos (${desc.slice(0, 5).map((d) => d.id).join(", ")}${desc.length > 5 ? ", …" : ""}). ` +
              `Muévelos a otro módulo antes, o usa "cascada": true para eliminarlos también`,
          );
        // Primero los descendientes (de hojas hacia arriba), luego el nodo.
        for (const d of desc.reverse()) emitir(d.id, "eliminar", { razon: o.razon ?? null, cascadaDesde: id });
        emitir(id, "eliminar", { razon: o.razon ?? null });
        res.cambios.push({
          op: i,
          accion: "eliminar",
          id,
          titulo: n.titulo,
          detalle: (o.razon ?? "") + (desc.length ? ` (+${desc.length} descendientes)` : ""),
        });
        return;
      }

      case "restaurar": {
        const id = resolver(i, o.id, "id");
        const padreNuevo = "padre" in o ? resolver(i, o.padre, "padre") : undefined;
        if (res.errores.length > nErr || !id) return;
        const n = g.get(id)!;
        if (!n.eliminado) {
          adv(i, `${id} no está eliminado; se omite`);
          return;
        }
        const padre = padreNuevo === undefined ? n.padre : padreNuevo;
        if (padre === undefined) return;
        if (padre !== n.padre && padre && g.esDescendiente(padre, id)) return err(i, `no se puede restaurar ${id} dentro de un descendiente`);
        if (!validarPadre(i, padre, n.tipo)) {
          if (padre && padreNuevo === undefined)
            err(i, `para restaurar ${id} indica otro "padre", o restaura antes ${padre}`);
          return;
        }
        const cambiaPadre = padre !== n.padre;
        if (cambiaPadre) emitir(id, "mover", { padre, desde: n.padre });
        emitir(id, "restaurar", {});
        let extra = 0;
        if (o.cascada) {
          const desc = g.descendientes(id, true).filter((d) => d.eliminado);
          for (const d of desc) {
            if (g.vivo(d.padre)) {
              emitir(d.id, "restaurar", {});
              extra++;
            }
          }
        }
        res.cambios.push({
          op: i,
          accion: "restaurar",
          id,
          titulo: n.titulo,
          detalle: (cambiaPadre ? `en ${padre ?? "(raíz)"}` : "") + (extra ? ` (+${extra} descendientes)` : ""),
        });
        return;
      }
    }
  });

  if (res.errores.length) return { res, escribir: null };
  res.ok = true;
  for (const alias of conocidas) if (!usadas.has(alias)) adv(null, `la referencia "${alias}" se define pero no se usa en ningún nodo ni texto`);
  if (!eventos.length) {
    adv(null, "el changeset no produce cambios; no se escribió nada");
    return { res, escribir: null };
  }
  if (opts.dryRun) return { res, escribir: null };

  return {
    res,
    escribir: {
      changeset: { motivo: cs.motivo!.trim(), nota, origen: cs.origen ?? null, fuente: fuenteCs, autor: cs.autor ?? opts.autor ?? null, fecha },
      eventos,
      referencias: res.referencias,
    },
  };
}

// ---- helpers ----

function contadoresIniciales(g: Grafo): Record<Tipo, number> {
  const c: Record<Tipo, number> = { modulo: 0, tarea: 0 };
  for (const id of g.nodos.keys()) {
    const m = /^([MT])-(\d+)$/.exec(id);
    if (!m) continue;
    const t: Tipo = m[1] === "M" ? "modulo" : "tarea";
    c[t] = Math.max(c[t], Number(m[2]));
  }
  return c;
}

function siguienteId(tipo: Tipo, c: Record<Tipo, number>, g: Grafo): string {
  const pref = tipo === "modulo" ? "M" : "T";
  let id: string;
  do id = `${pref}-${String(++c[tipo]).padStart(4, "0")}`;
  while (g.get(id));
  return id;
}

function rutaTexto(g: Grafo, n: Nodo): string {
  const r = g.ruta(n.id);
  return r.length ? r.map((x) => x.id).join(" › ") : "raíz";
}

function sugerirId(g: Grafo, id: string): string {
  const num = /(\d+)$/.exec(id)?.[1];
  const cand = [...g.nodos.keys()].filter((k) => (num && k.endsWith(num)) || k.includes(id) || id.includes(k)).slice(0, 3);
  return cand.length ? `; ¿quisiste decir ${cand.map((c) => `${c} "${g.get(c)!.titulo}"`).join(" o ")}?` : "";
}
