// Actualización en vivo: cada 3 s pide el estado; si cambió la base se recarga el grafo y, si hace falta, las propuestas.

import { useGraph } from "./graph";
import { useProposals } from "./proposals";

export const INTERVALO_MS = 3000;

export function iniciarSondeo(intervalo = INTERVALO_MS): () => void {
  const graph = useGraph();
  const propuestas = useProposals();
  const ronda = async () => {
    try {
      await propuestas.alEstado(await graph.sondear());
    } catch (e) {
      console.warn(e);
    }
  };
  void ronda();
  const id = setInterval(ronda, intervalo);
  return () => clearInterval(id);
}
