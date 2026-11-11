// Validación de changesets contra un grafo en memoria. Puro: no escribe nada; devuelve el resultado y, si procede,
// lo que hay que escribir. Quien persiste es `aplicar` (src/aplicar.ts).

import { Grafo } from "./grafo.ts";
import { TIPOS, type ChangesetInput, type Nodo, type OpNombre, type Tipo } from "./modelo.ts";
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
}

export interface OpcionesAplicar {
  dryRun?: boolean;
  fecha?: string;
  autor?: string;
  /** Umbral de similitud de títulos para advertir posibles duplicados. */
  umbralDuplicado?: number;
}

const CLAVES: Record<string, string[]> = {
  crear: ["op", "ref", "id", "padre", "tipo", "titulo", "descripcion", "estado", "criterios", "etiquetas"],
  editar: ["op", "id", "titulo", "descripcion", "tipo", "estado", "criterios", "etiquetas"],
  mover: ["op", "id", "padre"],
  eliminar: ["op", "id", "razon", "cascada"],
  restaurar: ["op", "id", "padre", "cascada"],
};

const ID_VALIDO = /^[A-Z][A-Z0-9_-]{0,39}$/;

/** Lo que hay que escribir si el changeset es válido y no es un dry-run. */
export interface Escritura {
  changeset: { motivo: string; origen: string | null; autor: string | null; fecha: string };
  eventos: { nodo: string; op: OpNombre; datos: Record<string, unknown> }[];
}

export interface Plan {
  res: Resultado;
  escribir: Escritura | null;
}

/** Valida el changeset contra `grafoBase` (el estado actual) sin escribir nada. */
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
  if (!Array.isArray(cs.ops) || cs.ops.length === 0) err(null, '"ops" debe ser una lista no vacía de operaciones');
  for (const k of Object.keys(cs)) {
    if (!["motivo", "origen", "autor", "ops"].includes(k)) err(null, `clave desconocida en el changeset: "${k}"`);
  }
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

  cs.ops!.forEach((raw, i) => {
    const o = raw as any;
    if (!o || typeof o !== "object" || typeof o.op !== "string" || !CLAVES[o.op]) {
      err(i, `op inválida; usa una de: ${Object.keys(CLAVES).join(", ")}`);
      return;
    }
    const desconocidas = Object.keys(o).filter((k) => !CLAVES[o.op]!.includes(k));
    if (desconocidas.length) {
      err(i, `${o.op}: claves desconocidas ${desconocidas.map((k) => `"${k}"`).join(", ")}; válidas: ${CLAVES[o.op]!.slice(1).join(", ")}`);
      return;
    }
    const nErr = res.errores.length;
    const validarCampos = () => {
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
        for (const k of ["titulo", "descripcion", "tipo", "estado", "criterios", "etiquetas"] as const) {
          if (o[k] === undefined) continue;
          if (JSON.stringify((n as any)[k]) === JSON.stringify(o[k])) continue;
          datos[k] = o[k];
          partes.push(k === "tipo" || k === "estado" ? `${k}: ${(n as any)[k]} → ${o[k]}` : k);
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
  if (!eventos.length) {
    adv(null, "el changeset no produce cambios; no se escribió nada");
    return { res, escribir: null };
  }
  if (opts.dryRun) return { res, escribir: null };

  return {
    res,
    escribir: {
      changeset: { motivo: cs.motivo!.trim(), origen: cs.origen ?? null, autor: cs.autor ?? opts.autor ?? null, fecha },
      eventos,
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
