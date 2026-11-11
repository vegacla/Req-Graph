// Maqueta: de los tramos de texto con posición a líneas de Markdown. Determinista: el mismo PDF da siempre las mismas
// líneas. Un bloque por línea (párrafo, título en negrita, fila de tabla), separados por una línea en blanco.
//
//  · Tablas con bordes: los bordes dibujados dan las columnas (verticales) y las filas (horizontales); cada celda reúne
//    el texto que cae dentro. Una tabla que sigue en la página siguiente con las mismas columnas continúa la anterior, y
//    una fila que empieza con la primera celda vacía continúa a la fila de arriba.
//  · Tablas sin bordes: las columnas salen de la alineación (el inicio de los segmentos que se repite en varias líneas).
//  · El resto son párrafos: las líneas seguidas, sin un hueco vertical mayor al interlineado, se unen en una sola. Una
//    línea toda en negrita es un bloque aparte.

import type { Bordes, Pieza } from "./contenido.ts";

interface Segmento {
  x0: number;
  x1: number;
  texto: string;
  negrita: boolean;
}

interface Linea {
  pagina: number;
  y: number;
  tam: number;
  segmentos: Segmento[];
}

export interface Pagina {
  numero: number;
  piezas: Pieza[];
  bordes: Bordes;
}

export interface Maquetado {
  lineas: string[];
  /** Para cada página, el rango de líneas del Markdown donde está su contenido. */
  paginas: { numero: number; desde: number; hasta: number }[];
  tablas: number;
  /** Lo que se descartó o no se pudo resolver, para que quien normaliza lo sepa. */
  advertencias: string[];
}

const HUECO_SEGMENTO = 0.8; // en múltiplos del tamaño de letra: más que esto separa celdas
const HUECO_PALABRA = 0.25;
const TOLERANCIA_COLUMNA = 2.5;
const INTERLINEADO_MAX = 1.6;
const TOL_BORDE = 2.5;

// ---------------------------------------------------------------- líneas

function armarLineas(numero: number, todas: Pieza[]): Linea[] {
  const lineas: { y: number; tam: number; ps: Pieza[] }[] = [];
  const piezas = todas.filter((p) => p.texto !== "");
  for (const p of [...piezas].sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    const l = lineas.find((l) => Math.abs(l.y - p.y) < Math.max(p.tam, l.tam) * 0.4);
    if (l) l.ps.push(p);
    else lineas.push({ y: p.y, tam: p.tam, ps: [p] });
  }
  const out: Linea[] = [];
  for (const l of lineas.sort((a, b) => a.y - b.y)) {
    const ps = l.ps.sort((a, b) => a.x0 - b.x0);
    const segmentos: Segmento[] = [];
    let actual: Segmento | null = null;
    const cerrar = () => {
      if (actual) segmentos.push({ ...actual, texto: actual.texto.trim() });
    };
    for (const p of ps) {
      const hueco = actual ? p.x0 - actual.x1 : 0;
      if (!actual || hueco > HUECO_SEGMENTO * p.tam) {
        cerrar();
        actual = { x0: p.x0, x1: p.x1, texto: p.texto, negrita: p.negrita };
      } else {
        const conEspacio = hueco > HUECO_PALABRA * p.tam && !/\s$/.test(actual.texto) && !/^\s/.test(p.texto);
        actual.texto += (conEspacio ? " " : "") + p.texto;
        actual.x1 = Math.max(actual.x1, p.x1);
        if (p.texto.trim()) actual.negrita = actual.negrita && p.negrita;
      }
    }
    cerrar();
    const con = segmentos.filter((s) => s.texto !== "");
    if (con.length) out.push({ pagina: numero, y: l.y, tam: l.tam, segmentos: con });
  }
  return out;
}

const mediana = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]! : 0);
const escapar = (t: string) => t.replace(/\|/g, "\\|");
const unir = (a: string, b: string) => (a ? `${a} ${b}` : b);
const textoDeLinea = (l: Linea) => l.segmentos.map((s) => s.texto).join(" ");

// ---------------------------------------------------------------- tablas con bordes

interface TablaBordes {
  xs: number[]; // límites de columna
  region: { x0: number; x1: number; y0: number; y1: number };
  filas: string[][];
}

function agrupar(valores: number[], tol: number): number[][] {
  const o = [...valores].sort((a, b) => a - b);
  const g: number[][] = [];
  for (const v of o) {
    const u = g[g.length - 1];
    if (u && v - u[u.length - 1]! <= tol) u.push(v);
    else g.push([v]);
  }
  return g;
}

/** Las tablas con bordes de una página y las piezas que quedan fuera de ellas. */
export function tablasConBordes(p: Pagina): { tablas: TablaBordes[]; resto: Pieza[] } {
  const tam = mediana(p.piezas.map((x) => x.tam)) || 10;
  // columnas candidatas: verticales con suficiente longitud acumulada
  const porX = agrupar(p.bordes.v.map((v) => v.x), TOL_BORDE);
  const verticales = porX
    .map((g) => {
      const x = g.reduce((a, b) => a + b, 0) / g.length;
      const trazos = p.bordes.v.filter((v) => Math.abs(v.x - x) <= TOL_BORDE);
      return { x, y0: Math.min(...trazos.map((t) => t.y0)), y1: Math.max(...trazos.map((t) => t.y1)), largo: trazos.reduce((a, t) => a + (t.y1 - t.y0), 0) };
    })
    .filter((v) => v.largo >= 3 * tam)
    .sort((a, b) => a.y0 - b.y0);
  // una región por conjunto de verticales que comparten altura
  const regiones: { vs: typeof verticales; y0: number; y1: number }[] = [];
  for (const v of verticales) {
    const r = regiones.find((r) => v.y0 <= r.y1 && v.y1 >= r.y0);
    if (r) {
      r.vs.push(v);
      r.y0 = Math.min(r.y0, v.y0);
      r.y1 = Math.max(r.y1, v.y1);
    } else regiones.push({ vs: [v], y0: v.y0, y1: v.y1 });
  }
  const tablas: TablaBordes[] = [];
  const dentro = new Set<Pieza>();
  for (const r of regiones) {
    const xs = r.vs.map((v) => v.x).sort((a, b) => a - b);
    if (xs.length < 3) continue; // menos de dos columnas: es un recuadro
    const region = { x0: xs[0]! - TOL_BORDE, x1: xs[xs.length - 1]! + TOL_BORDE, y0: r.y0 - TOL_BORDE, y1: r.y1 + TOL_BORDE };
    const ancho = xs[xs.length - 1]! - xs[0]!;
    // los bordes horizontales suelen venir en trazos por columna: se agrupan por altura y se suma lo que cubren
    const enRegion = p.bordes.h.filter((h) => h.y >= region.y0 && h.y <= region.y1 && h.x1 > region.x0 && h.x0 < region.x1);
    const interiores: number[] = [];
    for (const g of agrupar(enRegion.map((h) => h.y), TOL_BORDE)) {
      const media = g.reduce((a, b) => a + b, 0) / g.length;
      const trazos = enRegion.filter((h) => Math.abs(h.y - media) <= TOL_BORDE).sort((a, b) => a.x0 - b.x0);
      let cubierto = 0;
      let hasta = -Infinity;
      for (const t of trazos) {
        const desde = Math.max(t.x0, hasta);
        if (t.x1 > desde) cubierto += t.x1 - desde;
        hasta = Math.max(hasta, t.x1);
      }
      if (cubierto >= ancho * 0.35) interiores.push(media);
    }
    let limites: number[];
    if (interiores.length >= 2) limites = [region.y0, ...interiores, region.y1].sort((a, b) => a - b);
    else {
      // sin líneas entre filas: una fila empieza donde la primera columna tiene texto
      const enPrimera = p.piezas.filter((x) => x.texto.trim() !== "" && x.x0 >= xs[0]! - TOL_BORDE && x.x0 < xs[1]! - 0.5 && x.y >= region.y0 && x.y <= region.y1);
      const inicios = agrupar(enPrimera.map((x) => x.y), tam * 0.4).map((g) => Math.min(...g));
      limites = [region.y0, ...inicios.slice(1).map((y) => y - tam * 0.6), region.y1];
    }
    const filas = limites.slice(0, -1).map(() => xs.slice(0, -1).map(() => [] as Pieza[]));
    for (const pz of p.piezas) {
      const cx = (pz.x0 + pz.x1) / 2;
      if (cx < region.x0 || cx > region.x1 || pz.y < region.y0 || pz.y > region.y1) continue;
      let f = limites.findIndex((l, i) => i < limites.length - 1 && pz.y >= l && pz.y < limites[i + 1]!);
      if (f < 0) f = limites.length - 2;
      let c = xs.findIndex((x, i) => i < xs.length - 1 && pz.x0 + 0.5 >= x - TOL_BORDE && pz.x0 < xs[i + 1]! - 0.5);
      if (c < 0) c = xs.findIndex((x, i) => i < xs.length - 1 && cx >= x && cx < xs[i + 1]!);
      if (c < 0) continue;
      filas[f]![c]!.push(pz);
      dentro.add(pz);
    }
    const celdas = filas
      .map((fila) => fila.map((ps) => armarLineas(p.numero, ps).map(textoDeLinea).join(" ").trim()))
      .filter((f) => f.some((c) => c !== ""));
    if (celdas.length) tablas.push({ xs, region, filas: celdas });
  }
  return { tablas, resto: p.piezas.filter((x) => !dentro.has(x)) };
}

// ---------------------------------------------------------------- tablas por alineación

function columnasPorAlineacion(lineas: Linea[], tam: number): number[] {
  const xs: number[] = [];
  for (const l of lineas) if (l.segmentos.length >= 2) for (const s of l.segmentos) xs.push(s.x0);
  const cols: number[] = [];
  for (const g of agrupar(xs, TOLERANCIA_COLUMNA * tam * 0.8)) if (g.length >= 3) cols.push(Math.min(...g));
  return cols.length >= 2 ? cols : [];
}

function columnaDe(s: Segmento, cols: number[], tam: number): number {
  let mejor = -1;
  for (let i = 0; i < cols.length; i++) if (cols[i]! <= s.x0 + 0.6 * tam) mejor = i;
  if (mejor < 0) return -1;
  return s.x0 - cols[mejor]! <= TOLERANCIA_COLUMNA * tam ? mejor : -1;
}

// ---------------------------------------------------------------- maqueta

type Item = { pagina: number; y: number; lineas: string[]; paginasLinea?: number[] };

function bloquesDeLineas(lineas: Linea[], contarTablas: () => void): Item[] {
  const tam = mediana(lineas.map((l) => l.tam)) || 10;
  const cols = columnasPorAlineacion(lineas, tam);
  const columnasDe = lineas.map((l) => {
    if (!cols.length) return null;
    const cs = l.segmentos.map((s) => columnaDe(s, cols, tam));
    return cs.every((c) => c >= 0) ? cs : null;
  });
  const items: Item[] = [];
  let i = 0;
  while (i < lineas.length) {
    if (columnasDe[i]) {
      let j = i;
      while (j < lineas.length && columnasDe[j] && lineas[j]!.pagina === lineas[i]!.pagina) j++;
      const filas: string[][] = [];
      for (let k = i; k < j; k++) {
        const c = columnasDe[k]!;
        if (c.includes(0) || !filas.length) filas.push(new Array(cols.length).fill(""));
        const fila = filas[filas.length - 1]!;
        lineas[k]!.segmentos.forEach((s, n) => (fila[c[n]!] = unir(fila[c[n]!]!, s.texto)));
      }
      if (filas.length >= 2) {
        contarTablas();
        items.push({ pagina: lineas[i]!.pagina, y: lineas[i]!.y, lineas: tablaMd(filas) });
        i = j;
        continue;
      }
    }
    const l = lineas[i]!;
    if (l.segmentos.every((s) => s.negrita)) {
      items.push({ pagina: l.pagina, y: l.y, lineas: [`**${textoDeLinea(l)}**`] });
      i++;
      continue;
    }
    let parrafo = textoDeLinea(l);
    let k = i + 1;
    while (k < lineas.length && !columnasDe[k]) {
      const sig = lineas[k]!;
      const ant = lineas[k - 1]!;
      if (sig.pagina !== ant.pagina || sig.y - ant.y > INTERLINEADO_MAX * Math.max(sig.tam, l.tam)) break;
      if (sig.segmentos.every((s) => s.negrita)) break;
      parrafo += " " + textoDeLinea(sig);
      k++;
    }
    items.push({ pagina: l.pagina, y: l.y, lineas: [parrafo] });
    i = k;
  }
  return items;
}

/** La página de cada línea de una tabla: el encabezado y su separador, y luego cada fila. */
const paginasDeTabla = (paginasFila: number[]): number[] => [paginasFila[0]!, paginasFila[0]!, ...paginasFila.slice(1)];

const tablaMd = (filas: string[][]): string[] => {
  const fila = (f: string[]) => `| ${f.map(escapar).join(" | ")} |`;
  return [fila(filas[0]!), `| ${filas[0]!.map(() => "---").join(" | ")} |`, ...filas.slice(1).map(fila)];
};

export function maquetar(paginas: Pagina[]): Maquetado {
  const advertencias: string[] = [];
  let tablas = 0;
  const items: (Item & { tabla?: TablaBordes })[] = [];

  for (const pg of paginas) {
    const { tablas: tb, resto } = tablasConBordes(pg);
    const delResto = bloquesDeLineas(armarLineas(pg.numero, resto), () => tablas++);
    const delasTablas = tb.map((t) => ({ pagina: pg.numero, y: t.region.y0, lineas: [] as string[], tabla: t }));
    items.push(...[...delResto, ...delasTablas].sort((a, b) => a.y - b.y));
  }

  // las tablas con bordes que siguen en la página siguiente (mismas columnas) forman una sola
  const bloques: Item[] = [];
  let ultima: { tabla: TablaBordes; filas: string[][]; paginas: number[]; item: Item } | null = null;
  for (let n = 0; n < items.length; n++) {
    const it = items[n]!;
    if (!it.tabla) {
      bloques.push(it);
      ultima = null;
      continue;
    }
    const t = it.tabla;
    const sigue =
      ultima &&
      ultima.tabla.xs.length === t.xs.length &&
      ultima.tabla.xs.every((x, i) => Math.abs(x - t.xs[i]!) <= 4) &&
      it.pagina === ultima.item.pagina + 1 &&
      bloques[bloques.length - 1] === ultima.item;
    if (sigue && ultima) {
      const cabecera = ultima.filas[0]!.join("\u0000");
      let primera = true; // la primera fila de datos de la página puede continuar la última de la anterior
      for (const fila of t.filas) {
        if (primera && fila.join("\u0000") === cabecera) {
          advertencias.push(`página ${it.pagina}: se omitió la fila de encabezado repetida de la tabla`);
          continue;
        }
        if (primera && fila[0] === "" && ultima.filas.length > 1) {
          // la fila de la página anterior sigue: se completan sus celdas
          const prev = ultima.filas[ultima.filas.length - 1]!;
          fila.forEach((c, i) => (prev[i] = c ? unir(prev[i]!, c) : prev[i]!));
        } else {
          ultima.filas.push(fila);
          ultima.paginas.push(it.pagina);
        }
        primera = false;
      }
      ultima.item.lineas = tablaMd(ultima.filas);
      ultima.item.paginasLinea = paginasDeTabla(ultima.paginas);
      ultima.item.pagina = ultima.paginas[0]!;
    } else {
      tablas++;
      const paginas = t.filas.map(() => it.pagina);
      const item: Item = { pagina: it.pagina, y: it.y, lineas: tablaMd(t.filas), paginasLinea: paginasDeTabla(paginas) };
      bloques.push(item);
      ultima = { tabla: t, filas: t.filas.map((f) => [...f]), paginas, item };
    }
  }

  const lineas: string[] = [];
  const rangos = new Map<number, { desde: number; hasta: number }>();
  for (const b of bloques) {
    if (lineas.length) lineas.push("");
    b.lineas.forEach((texto, k) => {
      lineas.push(texto);
      const pagina = b.paginasLinea?.[k] ?? b.pagina;
      const r = rangos.get(pagina) ?? rangos.set(pagina, { desde: lineas.length, hasta: lineas.length }).get(pagina)!;
      r.desde = Math.min(r.desde, lineas.length);
      r.hasta = Math.max(r.hasta, lineas.length);
    });
  }
  return { lineas, paginas: [...rangos].sort((a, b) => a[0] - b[0]).map(([numero, r]) => ({ numero, ...r })), tablas, advertencias };
}
