// Intérprete de los flujos de contenido de una página: solo lo que hace falta para sacar el texto y su posición.
// Respeta lo que el propio documento declara como no-contenido (marcas /Artifact: encabezados y pies de página).

import { Fuente } from "./fuentes.ts";
import { Documento, esFlujo } from "./objetos.ts";
import { Cad, leerValor, Nom, Op, saltar, type Dic, type Valor } from "./sintaxis.ts";

/** Un tramo de texto de la página, con su posición (y crece hacia abajo: menor y = más arriba). */
export interface Pieza {
  x0: number;
  x1: number;
  y: number;
  tam: number;
  texto: string;
  negrita: boolean;
}

/** Los bordes dibujados en la página (rellenos finos o trazos): las columnas y filas de una tabla con bordes. */
export interface Bordes {
  v: { x: number; y0: number; y1: number }[];
  h: { y: number; x0: number; x1: number }[];
}

export interface ResultadoPagina {
  piezas: Pieza[];
  bordes: Bordes;
  desconocidos: number;
}

type M = [number, number, number, number, number, number];
const ID: M = [1, 0, 0, 1, 0, 0];
// producto: aplicar `a` primero y luego `b`
const mult = (a: M, b: M): M => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];

interface Texto {
  fuente: Fuente | null;
  tam: number;
  tc: number;
  tw: number;
  th: number;
  tl: number;
}

export function extraerPagina(doc: Documento, contenido: string, recursos: Dic | null): ResultadoPagina {
  const piezas: Pieza[] = [];
  const bordes: Bordes = { v: [], h: [] };
  let desconocidos = 0;
  const cacheFuentes = new Map<Dic, Fuente>();

  const fuentesDe = (rec: Dic | null) => {
    const fd = rec ? doc.dic(rec.get("Font")) : null;
    return (nombre: string): Fuente | null => {
      const d = fd ? doc.dic(fd.get(nombre)) : null;
      if (!d) return null;
      let f = cacheFuentes.get(d);
      if (!f) cacheFuentes.set(d, (f = new Fuente(doc, d)));
      return f;
    };
  };

  function interpretar(s: string, rec: Dic | null, ctmInicial: M, profundidad: number) {
    const buscarFuente = fuentesDe(rec);
    let ctm = ctmInicial;
    const pilaCtm: M[] = [];
    let tm: M = ID;
    let tlm: M = ID;
    const t: Texto = { fuente: null, tam: 0, tc: 0, tw: 0, th: 1, tl: 0 };
    const marcas: boolean[] = []; // pila de contenido marcado: ¿es un artefacto?
    const enArtefacto = () => marcas.includes(true);
    const operandos: Valor[] = [];
    // el trazado en construcción: rectángulos y segmentos, en coordenadas de la página
    let rectangulos: { x0: number; x1: number; y0: number; y1: number }[] = [];
    let segmentos: { x: number; y: number }[][] = [];
    const punto = (x: number, y: number) => {
      const p = mult([1, 0, 0, 1, x, y], ctm);
      return { x: p[4], y: ctm[3] >= 0 ? -p[5] : p[5] };
    };
    const rellenar = () => {
      for (const r of rectangulos) {
        const ancho = r.x1 - r.x0;
        const alto = r.y1 - r.y0;
        if (ancho < 2.5 && alto >= 6) bordes.v.push({ x: (r.x0 + r.x1) / 2, y0: r.y0, y1: r.y1 });
        else if (alto < 2.5 && ancho >= 6) bordes.h.push({ y: (r.y0 + r.y1) / 2, x0: r.x0, x1: r.x1 });
      }
    };
    const trazar = () => {
      for (const s of segmentos) {
        for (let k = 1; k < s.length; k++) {
          const a = s[k - 1]!;
          const b = s[k]!;
          if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) >= 6) bordes.v.push({ x: a.x, y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) });
          else if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) >= 6) bordes.h.push({ y: a.y, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x) });
        }
      }
    };
    const limpiarTrazado = () => {
      rectangulos = [];
      segmentos = [];
    };

    const mostrar = (cadena: Cad) => {
      const f = t.fuente;
      if (!f) return;
      const glifos = f.glifos(cadena);
      const inicio = mult(tm, ctm);
      let texto = "";
      for (const g of glifos) {
        texto += g.texto;
        if (g.desconocido) desconocidos++;
        const tx = ((g.ancho / 1000) * t.tam + t.tc + (g.espacio ? t.tw : 0)) * t.th;
        tm = mult([1, 0, 0, 1, tx, 0], tm);
      }
      if (enArtefacto() || !texto) return;
      const fin = mult(tm, ctm);
      const escalaY = Math.hypot(inicio[2], inicio[3]) || 1;
      const arriba = inicio[3] >= 0; // y crece hacia arriba (lo normal): se invierte para que menor y sea más arriba
      piezas.push({
        x0: inicio[4],
        x1: fin[4],
        y: arriba ? -inicio[5] : inicio[5],
        tam: t.tam * escalaY,
        texto,
        negrita: f.negrita,
      });
    };

    const ajustar = (n: number) => {
      tm = mult([1, 0, 0, 1, (-n / 1000) * t.tam * t.th, 0], tm);
    };

    let i = 0;
    while (i < s.length) {
      i = saltar(s, i);
      if (i >= s.length) break;
      const [v, j] = leerValor(s, i, true);
      i = j;
      if (!(v instanceof Op)) {
        operandos.push(v);
        continue;
      }
      const num = (k: number) => (typeof operandos[operandos.length - k] === "number" ? (operandos[operandos.length - k] as number) : 0);
      switch (v.op) {
        case "q":
          pilaCtm.push(ctm);
          break;
        case "Q":
          ctm = pilaCtm.pop() ?? ctm;
          break;
        case "cm":
          ctm = mult([num(6), num(5), num(4), num(3), num(2), num(1)], ctm);
          break;
        case "re": {
          const x = num(4);
          const y = num(3);
          const w = num(2);
          const h = num(1);
          const a = punto(x, y);
          const b = punto(x + w, y + h);
          rectangulos.push({ x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) });
          break;
        }
        case "m":
          segmentos.push([punto(num(2), num(1))]);
          break;
        case "l":
          segmentos.at(-1)?.push(punto(num(2), num(1)));
          break;
        case "f":
        case "F":
        case "f*":
        case "B":
        case "B*":
          rellenar();
          limpiarTrazado();
          break;
        case "S":
        case "s":
          trazar();
          limpiarTrazado();
          break;
        case "n":
          limpiarTrazado();
          break;
        case "BT":
          tm = tlm = ID;
          break;
        case "Tf": {
          const n = operandos[operandos.length - 2];
          t.fuente = n instanceof Nom ? buscarFuente(n.n) : null;
          t.tam = num(1);
          break;
        }
        case "Tc":
          t.tc = num(1);
          break;
        case "Tw":
          t.tw = num(1);
          break;
        case "Tz":
          t.th = num(1) / 100;
          break;
        case "TL":
          t.tl = num(1);
          break;
        case "Td":
          tlm = tm = mult([1, 0, 0, 1, num(2), num(1)], tlm);
          break;
        case "TD":
          t.tl = -num(1);
          tlm = tm = mult([1, 0, 0, 1, num(2), num(1)], tlm);
          break;
        case "Tm":
          tm = tlm = [num(6), num(5), num(4), num(3), num(2), num(1)];
          break;
        case "T*":
          tlm = tm = mult([1, 0, 0, 1, 0, -t.tl], tlm);
          break;
        case "Tj":
          if (operandos.at(-1) instanceof Cad) mostrar(operandos.at(-1) as Cad);
          break;
        case "'":
          tlm = tm = mult([1, 0, 0, 1, 0, -t.tl], tlm);
          if (operandos.at(-1) instanceof Cad) mostrar(operandos.at(-1) as Cad);
          break;
        case '"':
          t.tw = num(3);
          t.tc = num(2);
          tlm = tm = mult([1, 0, 0, 1, 0, -t.tl], tlm);
          if (operandos.at(-1) instanceof Cad) mostrar(operandos.at(-1) as Cad);
          break;
        case "TJ": {
          const a = operandos.at(-1);
          if (Array.isArray(a)) {
            for (const e of a) {
              if (e instanceof Cad) mostrar(e);
              else if (typeof e === "number") ajustar(e);
            }
          }
          break;
        }
        case "BMC": {
          const etiqueta = operandos.at(-1);
          marcas.push(etiqueta instanceof Nom && etiqueta.n === "Artifact");
          break;
        }
        case "BDC": {
          const etiqueta = operandos[operandos.length - 2];
          marcas.push(etiqueta instanceof Nom && etiqueta.n === "Artifact");
          break;
        }
        case "EMC":
          marcas.pop();
          break;
        case "Do": {
          const n = operandos.at(-1);
          const xo = rec ? doc.dic(rec.get("XObject")) : null;
          const obj = n instanceof Nom && xo ? doc.resolver(xo.get(n.n)) : null;
          if (esFlujo(obj) && doc.nombre(obj.dic.get("Subtype")) === "Form" && profundidad < 5 && !enArtefacto()) {
            const mat = (doc.lista(obj.dic.get("Matrix")) ?? []).map((x) => doc.numero(x));
            const m: M = mat.length === 6 ? (mat as M) : ID;
            interpretar(doc.datos(obj).toString("latin1"), doc.dic(obj.dic.get("Resources")) ?? rec, mult(m, ctm), profundidad + 1);
          }
          break;
        }
        case "BI": {
          // imagen en línea: se salta hasta «EI»
          const fin = s.indexOf("EI", i);
          i = fin < 0 ? s.length : fin + 2;
          break;
        }
      }
      operandos.length = 0;
    }
  }

  interpretar(contenido, recursos, ID, 0);
  return { piezas, bordes, desconocidos };
}
