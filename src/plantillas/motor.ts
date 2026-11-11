// Motor de plantillas mínimo y sin lógica (un subconjunto de Mustache), sin dependencias. Una plantilla solo presenta
// un modelo de datos ya armado; las decisiones se toman al construir el modelo.
//
//   {{ruta.a.valor}}            valor (null o ausente = vacío)
//   {{.}}                       el elemento actual de una lista
//   {{#clave}}…{{/clave}}       lista: se repite por elemento; objeto o valor verdadero: una vez; vacío o falso: nada
//   {{^clave}}…{{/clave}}       al revés: solo si la clave está vacía o falsa
//   {{! comentario }}           se ignora
//
// Una línea que solo contiene una etiqueta de sección (o un comentario) se elimina entera, para que la plantilla no
// deje líneas en blanco. Un valor se busca en el elemento actual y, si no está, en los que lo contienen.

type Nodo =
  | { tipo: "texto"; texto: string }
  | { tipo: "valor"; ruta: string }
  | { tipo: "seccion"; ruta: string; invertida: boolean; hijos: Nodo[] };

const ETIQUETA = /\{\{\s*([#^/!]?)\s*([^}]*?)\s*\}\}/g;

function analizar(plantilla: string): Nodo[] {
  // las líneas con solo una etiqueta de sección o comentario desaparecen completas
  const fuente = plantilla.replace(/^[ \t]*(\{\{\s*[#^/!][^}]*\}\})[ \t]*\r?\n/gm, "$1");
  const raiz: Nodo[] = [];
  const pila: { ruta: string; hijos: Nodo[] }[] = [{ ruta: "", hijos: raiz }];
  let desde = 0;
  for (const m of fuente.matchAll(ETIQUETA)) {
    const actual = pila[pila.length - 1]!;
    if (m.index! > desde) actual.hijos.push({ tipo: "texto", texto: fuente.slice(desde, m.index) });
    desde = m.index! + m[0].length;
    const [, marca, ruta] = m;
    if (marca === "!") continue;
    if (marca === "#" || marca === "^") {
      const hijos: Nodo[] = [];
      actual.hijos.push({ tipo: "seccion", ruta: ruta!, invertida: marca === "^", hijos });
      pila.push({ ruta: ruta!, hijos });
    } else if (marca === "/") {
      if (pila.length === 1 || pila[pila.length - 1]!.ruta !== ruta) {
        const linea = fuente.slice(0, m.index).split("\n").length;
        throw new Error(`plantilla: el cierre {{/${ruta}}} de la línea ${linea} no corresponde a ninguna sección abierta`);
      }
      pila.pop();
    } else {
      actual.hijos.push({ tipo: "valor", ruta: ruta! });
    }
  }
  if (pila.length > 1) throw new Error(`plantilla: la sección {{#${pila[pila.length - 1]!.ruta}}} no se cierra`);
  if (desde < fuente.length) raiz.push({ tipo: "texto", texto: fuente.slice(desde) });
  return raiz;
}

function buscar(pila: unknown[], ruta: string): unknown {
  if (ruta === ".") return pila[pila.length - 1];
  const [primero, ...resto] = ruta.split(".");
  for (let i = pila.length - 1; i >= 0; i--) {
    const c = pila[i];
    if (c !== null && typeof c === "object" && primero! in (c as object)) {
      let v: unknown = (c as Record<string, unknown>)[primero!];
      for (const k of resto) v = v !== null && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined;
      return v;
    }
  }
  return undefined;
}

const vacio = (v: unknown) => v === undefined || v === null || v === false || v === "" || (Array.isArray(v) && v.length === 0);

function dibujar(nodos: Nodo[], pila: unknown[]): string {
  let out = "";
  for (const n of nodos) {
    if (n.tipo === "texto") out += n.texto;
    else if (n.tipo === "valor") {
      const v = buscar(pila, n.ruta);
      out += v === undefined || v === null ? "" : String(v);
    } else {
      const v = buscar(pila, n.ruta);
      if (n.invertida) {
        if (vacio(v)) out += dibujar(n.hijos, pila);
      } else if (Array.isArray(v)) {
        for (const e of v) out += dibujar(n.hijos, [...pila, e]);
      } else if (!vacio(v)) {
        out += dibujar(n.hijos, [...pila, v]);
      }
    }
  }
  return out;
}

export function renderizar(plantilla: string, modelo: unknown): string {
  return dibujar(analizar(plantilla), [modelo]);
}
