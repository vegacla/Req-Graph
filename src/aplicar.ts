// Aplicación de changesets: valida con el dominio y, si procede, escribe. Todo o nada.

import type { Store } from "./datos/store.ts";
import { planificar, type OpcionesAplicar, type Resultado } from "./dominio/changeset.ts";
import { Grafo } from "./dominio/grafo.ts";

export function aplicar(store: Store, input: unknown, opts: OpcionesAplicar = {}): Resultado {
  const plan = planificar(Grafo.desdeEventos(store.eventos()), store.ultimoChangeset(), input, opts);
  if (plan.escribir) {
    plan.res.changeset = store.escribir(plan.escribir.changeset, plan.escribir.eventos);
    plan.res.aplicado = true;
  }
  return plan.res;
}
