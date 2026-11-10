// Generador de design tokens: tokens.json (fuente única) → CSS con variables para el tema claro y el oscuro.
// Sin dependencias de Bun ni de Vue: lo usan el script de build y los tests.

export interface Tokens {
  primitive: Record<string, unknown>;
  shared: Record<string, unknown>;
  semantic: { light: Record<string, string>; dark: Record<string, string> };
  contrast: [string, string, number][];
}

/** {a: {b: "x"}} → {"a.b": "x"} */
export function aplanar(obj: Record<string, unknown>, prefijo = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const clave = prefijo ? `${prefijo}.${k}` : k;
    if (v !== null && typeof v === "object") Object.assign(out, aplanar(v as Record<string, unknown>, clave));
    else out[clave] = String(v);
  }
  return out;
}

/** Resuelve referencias {ruta} contra primitivos y contra los demás tokens semánticos del mismo tema. */
export function resolverTema(tema: Record<string, string>, primitivos: Record<string, string>): Record<string, string> {
  const resolver = (valor: string, pila: string[]): string =>
    valor.replace(/\{([^}]+)\}/g, (_m, ref: string) => {
      if (pila.includes(ref)) throw new Error(`referencia circular: ${[...pila, ref].join(" → ")}`);
      const destino = tema[ref] ?? primitivos[ref];
      if (destino === undefined) throw new Error(`token inexistente: {${ref}}`);
      return resolver(destino, [...pila, ref]);
    });
  return Object.fromEntries(Object.entries(tema).map(([k, v]) => [k, resolver(v, [k])]));
}

export const nombreVariable = (clave: string) => `--${clave.replaceAll(".", "-")}`;

export function resolverTokens(t: Tokens) {
  const primitivos = aplanar(t.primitive);
  return {
    light: resolverTema(t.semantic.light, primitivos),
    dark: resolverTema(t.semantic.dark, primitivos),
    shared: aplanar(t.shared),
  };
}

const decl = (tema: Record<string, string>, sangria: string) =>
  Object.entries(tema)
    .map(([k, v]) => `${sangria}${nombreVariable(k)}: ${v};`)
    .join("\n");

export function generarCss(t: Tokens): string {
  const { light, dark, shared } = resolverTokens(t);
  return `/* Generado por scripts/build-tokens.ts desde tokens/tokens.json. No editar a mano. */
@layer tokens {
  :root,
  [data-theme="light"] {
    color-scheme: light;
${decl(shared, "    ")}
${decl(light, "    ")}
  }

  [data-theme="dark"] {
    color-scheme: dark;
${decl(dark, "    ")}
  }

  /* Modo automático: sin data-theme manda la preferencia del sistema */
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme]) {
      color-scheme: dark;
${decl(dark, "      ")}
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :root {
      --motion-duration-fast: 0ms;
      --motion-duration-base: 0ms;
    }
  }
}
`;
}

// ---------------------------------------------------------------- contraste WCAG

function canal(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Color #rrggbb o rgba(r, g, b, a) → [r, g, b]. */
export function rgb(valor: string): [number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(valor.trim());
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const f = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(valor.trim());
  if (f) return [Number(f[1]), Number(f[2]), Number(f[3])];
  throw new Error(`color no reconocido: ${valor}`);
}

const luminancia = (v: string) => {
  const [r, g, b] = rgb(v);
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
};

export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
