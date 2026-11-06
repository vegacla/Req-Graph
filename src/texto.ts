// Utilidades de texto: normalización, similitud y búsqueda.

const STOP = new Set(
  "a al con de del el en es la las lo los o para por que se sin su un una y the of to and or for in on with".split(" "),
);

export function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokens(s: string): string[] {
  return normalizar(s)
    .split(/[\s-]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map(raiz);
}

/** Stemming muy simple para plurales en español/inglés. */
function raiz(t: string): string {
  if (t.length > 4 && t.endsWith("es")) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("s")) return t.slice(0, -1);
  return t;
}

function trigramas(s: string): Set<string> {
  const n = ` ${normalizar(s)} `;
  const out = new Set<string>();
  for (let i = 0; i < n.length - 2; i++) out.add(n.slice(i, i + 3));
  return out;
}

function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Similitud 0..1 entre dos títulos (mezcla de tokens y trigramas). */
export function similitud(a: string, b: string): number {
  const t = jaccard(new Set(tokens(a)), new Set(tokens(b)));
  const g = jaccard(trigramas(a), trigramas(b));
  return Math.max(t, g * 0.9, (t + g) / 2);
}

/**
 * Puntaje de búsqueda de `consulta` sobre campos de un nodo.
 * Devuelve 0 si algún término no aparece en ninguna parte.
 */
export function puntaje(consulta: string, campos: { titulo: string; resto: string; id: string }): number {
  const q = normalizar(consulta);
  if (!q) return 0;
  const titulo = normalizar(campos.titulo);
  const resto = normalizar(campos.resto);
  const id = campos.id.toLowerCase();
  if (id === q) return 100;
  const terminos = q.split(" ").filter(Boolean);
  let score = 0;
  for (const t of terminos) {
    const r = raiz(t);
    if (titulo.includes(t)) score += 3;
    else if (titulo.includes(r)) score += 2.5;
    else if (resto.includes(r)) score += 1;
    else if (id.includes(t)) score += 2;
    else return 0;
  }
  if (titulo.includes(q)) score += 3;
  return score;
}
