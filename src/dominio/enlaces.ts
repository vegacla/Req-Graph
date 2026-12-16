// Texto con referencias. En el JSON de entrada, un texto es un string o una lista de tramos: strings y {"ref": alias}.
//
//   ["¿Es el mismo informe que el ", {"ref": "13.20"}, "?"]
//
// Por dentro se guarda como un string con marcas que no pueden aparecer en un texto normal: ⟦@alias⟧ mientras se valida
// y ⟦id⟧ una vez que la referencia está guardada. Es un formato de almacenamiento, no una convención que escriba nadie:
// el único lugar que lo parte es este módulo, y la API entrega los textos ya resueltos. Puro.

export const ABRE = "⟦";
export const CIERRA = "⟧";

export type Tramo = string | { ref: string };
export type TextoEntrada = string | Tramo[];

/** Un trozo de un texto guardado: texto, o la clave de una referencia (`@alias` o el id). */
export type Trozo = string | { clave: string };

const MARCA = new RegExp(`${ABRE}([^${ABRE}${CIERRA}]*)${CIERRA}`, "g");

export const marca = (clave: string | number) => `${ABRE}${clave}${CIERRA}`;

/** Parte un texto guardado en trozos de texto y claves de referencia. */
export function partir(guardado: string): Trozo[] {
  const out: Trozo[] = [];
  let desde = 0;
  for (const m of guardado.matchAll(MARCA)) {
    if (m.index! > desde) out.push(guardado.slice(desde, m.index));
    out.push({ clave: m[1]! });
    desde = m.index! + m[0].length;
  }
  if (desde < guardado.length) out.push(guardado.slice(desde));
  return out;
}

/** El texto sin marcas: cada referencia se escribe con la etiqueta que da `etiqueta`. */
export function plano(guardado: string, etiqueta: (clave: string) => string): string {
  return partir(guardado)
    .map((t) => (typeof t === "string" ? t : etiqueta(t.clave)))
    .join("");
}

/** Lo que hace falta saber de una referencia para escribirla en un texto. */
export interface ParaTexto {
  ref: string;
  cita: string;
  ruta: string;
}

/** El texto guardado como texto corriente: cada referencia es su `ref` («13.20»). */
export const comoTexto = (guardado: string, buscar: (clave: string) => ParaTexto | undefined): string =>
  plano(guardado, (c) => buscar(c)?.ref ?? "");

/** El texto guardado como Markdown: cada referencia es un enlace cuyo texto al pasar el mouse es el original. */
export function comoMarkdown(guardado: string, buscar: (clave: string) => ParaTexto | undefined): string {
  const titulo = (s: string) => s.replace(/\s+/g, " ").replace(/"/g, "'").replace(/[\[\]]/g, "").trim();
  return plano(guardado, (c) => {
    const r = buscar(c);
    return r ? `[${r.ref}](#ref-${c} "${titulo(`${r.cita} (${r.ruta})`)}")` : "";
  });
}

/** Cambia las claves de referencia de un texto guardado (p. ej. `@alias` → id). Una clave sin cambio queda igual. */
export function reemplazar(guardado: string, nueva: (clave: string) => string | number | null): string {
  return guardado.replace(MARCA, (m, clave: string) => {
    const n = nueva(clave);
    return n === null ? m : marca(n);
  });
}

/** Valida un texto de entrada y lo deja guardado con marcas `⟦@alias⟧`. Devuelve null si hay errores (ya informados). */
export function guardarEntrada(
  valor: unknown,
  campo: string,
  conocidas: ReadonlySet<string>,
  err: (mensaje: string) => void,
  usadas?: Set<string>,
): string | null {
  const tramos = typeof valor === "string" ? [valor] : valor;
  if (!Array.isArray(tramos) || tramos.length === 0) {
    err(`${campo} debe ser un texto o una lista de tramos (textos y {"ref": "alias"})`);
    return null;
  }
  let out = "";
  let ok = true;
  tramos.forEach((t: unknown, i) => {
    if (typeof t === "string") {
      if (t.includes(ABRE) || t.includes(CIERRA)) {
        err(`${campo}: el texto no puede contener los caracteres ${ABRE} ni ${CIERRA}`);
        ok = false;
      } else out += t;
      return;
    }
    const o = t as Record<string, unknown> | null;
    const claves = o && typeof o === "object" && !Array.isArray(o) ? Object.keys(o) : [];
    if (claves.length !== 1 || claves[0] !== "ref" || typeof o!.ref !== "string") {
      err(`${campo}[${i}]: cada tramo es un texto o un objeto {"ref": "alias"}`);
      ok = false;
      return;
    }
    const alias = o!.ref as string;
    if (!conocidas.has(alias)) {
      err(`${campo}[${i}]: la referencia "${alias}" no está en "referencias"; definidas: ${[...conocidas].join(", ") || "ninguna"}`);
      ok = false;
      return;
    }
    usadas?.add(alias);
    out += marca(`@${alias}`);
  });
  return ok ? out : null;
}

/** El texto guardado como lo escribió el agente: string, o lista de tramos con los alias que da `aliasDe`. */
export function aEntrada(guardado: string, aliasDe: (clave: string) => string): TextoEntrada {
  const trozos = partir(guardado);
  if (trozos.every((t) => typeof t === "string")) return guardado;
  return trozos.map((t) => (typeof t === "string" ? t : { ref: aliasDe(t.clave) }));
}
