// Objetos de un PDF: se recorre el archivo buscando «N G obj», sin depender de la tabla de referencias cruzadas. Si un
// objeto se define más de una vez (actualizaciones incrementales), vale el último. Los flujos de objetos (ObjStm) se
// abren. Solo se soporta el filtro Flate, que es el de los flujos de texto de los PDF que genera un procesador de texto.

import { inflateSync } from "node:zlib";
import { Cad, leerValor, Nom, Ref, saltar, type Dic, type Valor } from "./sintaxis.ts";

export interface Flujo {
  dic: Dic;
  crudo: Buffer;
}
export type Objeto = Valor | Flujo;

export const esFlujo = (o: unknown): o is Flujo => !!o && typeof o === "object" && "crudo" in (o as object) && "dic" in (o as object);
export const esDic = (o: unknown): o is Dic => o instanceof Map;

export class Documento {
  readonly objetos = new Map<number, Objeto>();

  constructor(readonly buf: Buffer) {
    this.cargar();
  }

  /** Sigue una referencia hasta el objeto. */
  resolver(v: unknown): unknown {
    for (let n = 0; v instanceof Ref && n < 20; n++) v = this.objetos.get(v.num);
    return v;
  }

  dic(v: unknown): Dic | null {
    const r = this.resolver(v);
    if (esFlujo(r)) return r.dic;
    return esDic(r) ? r : null;
  }

  lista(v: unknown): unknown[] | null {
    const r = this.resolver(v);
    return Array.isArray(r) ? r : null;
  }

  numero(v: unknown, defecto = 0): number {
    const r = this.resolver(v);
    return typeof r === "number" ? r : defecto;
  }

  nombre(v: unknown): string | null {
    const r = this.resolver(v);
    return r instanceof Nom ? r.n : null;
  }

  /** Los bytes ya descomprimidos de un flujo. */
  datos(f: Flujo): Buffer {
    const filtros = this.filtros(f.dic);
    let out = f.crudo;
    for (const nombre of filtros) {
      if (nombre === "FlateDecode" || nombre === "Fl") {
        try {
          out = inflateSync(out);
        } catch {
          // flujos con basura al final: se prueba con la parte válida
          out = inflateSync(out, { finishFlush: 2 });
        }
      } else throw new Error(`el PDF usa el filtro ${nombre}, que no se soporta (solo Flate)`);
    }
    return out;
  }

  private filtros(dic: Dic): string[] {
    const f = this.resolver(dic.get("Filter") ?? dic.get("F"));
    if (!f) return [];
    const lista = Array.isArray(f) ? f : [f];
    return lista.map((x) => (this.resolver(x) as Nom).n);
  }

  private cargar() {
    const s = this.buf.toString("latin1");
    const re = /(?:^|[\s>\]])(\d+)\s+(\d+)\s+obj\b/g;
    for (const m of s.matchAll(re)) {
      const num = Number(m[1]);
      const inicio = m.index! + m[0].length;
      const objeto = this.leerObjeto(s, inicio);
      if (objeto !== undefined) this.objetos.set(num, objeto);
    }
    // flujos de objetos: sus objetos pueden ser nuevos o reemplazar a los de arriba
    for (const o of [...this.objetos.values()]) {
      if (esFlujo(o) && this.nombre(o.dic.get("Type")) === "ObjStm") this.abrirObjStm(o);
    }
  }

  private leerObjeto(s: string, i: number): Objeto | undefined {
    const [valor, j] = leerValor(s, i);
    const k = saltar(s, j);
    if (esDic(valor) && s.startsWith("stream", k)) {
      let ini = k + 6;
      if (s[ini] === "\r") ini++;
      if (s[ini] === "\n") ini++;
      let fin = -1;
      const len = valor.get("Length");
      if (typeof len === "number" && s.startsWith("endstream", saltar(s, ini + len))) fin = ini + len;
      if (fin < 0) {
        fin = s.indexOf("endstream", ini);
        if (fin < 0) return valor;
        if (s[fin - 1] === "\n") fin--;
        if (s[fin - 1] === "\r") fin--;
      }
      return { dic: valor, crudo: this.buf.subarray(ini, fin) };
    }
    return valor;
  }

  private abrirObjStm(f: Flujo) {
    let datos: string;
    try {
      datos = this.datos(f).toString("latin1");
    } catch {
      return;
    }
    const n = this.numero(f.dic.get("N"));
    const primero = this.numero(f.dic.get("First"));
    const pares: [number, number][] = [];
    let i = 0;
    for (let k = 0; k < n; k++) {
      const [a, i1] = leerValor(datos, i);
      const [b, i2] = leerValor(datos, i1);
      pares.push([a as number, b as number]);
      i = i2;
    }
    for (const [num, off] of pares) {
      const [valor] = leerValor(datos, primero + off);
      this.objetos.set(num, valor);
    }
  }

  /** Las páginas, en orden de lectura, con los recursos que heredan. */
  paginas(): { pagina: Dic; recursos: Dic | null }[] {
    let catalogo: Dic | null = null;
    for (const o of this.objetos.values()) {
      const d = esDic(o) ? o : null;
      if (d && this.nombre(d.get("Type")) === "Catalog") catalogo = d;
    }
    const out: { pagina: Dic; recursos: Dic | null }[] = [];
    const visitadas = new Set<unknown>();
    const recorrer = (nodo: unknown, heredados: Dic | null) => {
      const d = this.dic(nodo);
      if (!d || visitadas.has(d)) return;
      visitadas.add(d);
      const recursos = this.dic(d.get("Resources")) ?? heredados;
      const hijos = this.lista(d.get("Kids"));
      if (hijos) for (const h of hijos) recorrer(h, recursos);
      else out.push({ pagina: d, recursos });
    };
    if (catalogo) recorrer(catalogo.get("Pages"), null);
    if (!out.length) {
      // sin catálogo legible: las páginas por número de objeto
      for (const [, o] of [...this.objetos].sort((a, b) => a[0] - b[0])) {
        if (esDic(o) && this.nombre(o.get("Type")) === "Page") out.push({ pagina: o, recursos: this.dic(o.get("Resources")) });
      }
    }
    return out;
  }

  /** El contenido de una página: sus flujos, ya descomprimidos y unidos. */
  contenido(pagina: Dic): string {
    const c = this.resolver(pagina.get("Contents"));
    const partes = Array.isArray(c) ? c : c ? [c] : [];
    return partes
      .map((p) => this.resolver(p))
      .filter(esFlujo)
      .map((f) => this.datos(f).toString("latin1"))
      .join("\n");
  }
}

export { Cad };
