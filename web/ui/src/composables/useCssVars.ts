// Único lugar donde se escriben valores dinámicos de estilo: como variables CSS, nunca como `style` en las plantillas.
// La CSP no bloquea `style.setProperty`, y las reglas que usan esas variables están en styles/.

import { posicionFlotante } from "@/domain/geometry";

export function fijarVariables(el: HTMLElement | null | undefined, variables: Record<string, string | number>): void {
  if (!el) return;
  for (const [k, v] of Object.entries(variables)) el.style.setProperty(k, String(v));
}

/** Posiciona un elemento flotante junto a su ancla escribiendo --float-x y --float-y. */
export function posicionarFlotante(flotante: HTMLElement | null, ancla: HTMLElement | null): void {
  if (!flotante || !ancla) return;
  const { x, y } = posicionFlotante(
    ancla.getBoundingClientRect(),
    { ancho: flotante.offsetWidth, alto: flotante.offsetHeight },
    { ancho: window.innerWidth, alto: window.innerHeight },
  );
  fijarVariables(flotante, { "--float-x": `${x}px`, "--float-y": `${y}px` });
}
