// Formato de valores para mostrar. Puro.

export function fecha(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" }) : "";
}

export function cortar(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

export function plural(n: number, uno: string, varios: string): string {
  return n === 1 ? uno : varios;
}
