// Aplicación de changesets: valida con el dominio y, si procede, escribe. Todo o nada.

import { carpetaProyecto, existeFuente, resolverFuente } from "../datos/fuentes.ts";
import type { Store } from "../datos/store.ts";
import { planificar, type OpcionesAplicar, type Resultado } from "../dominio/changeset.ts";
import { Grafo } from "../dominio/grafo.ts";
import { citador } from "./citas.ts";
import { atributosDeclarados } from "../workspace/workspace.ts";

export interface OpcionesEscribir extends OpcionesAplicar {
  /** La propuesta que originó el changeset, y las decisiones (anotaciones del admin) que incorpora. */
  propuesta?: string;
  decisiones?: number[];
}

export function aplicar(store: Store, input: unknown, opts: OpcionesEscribir = {}): Resultado {
  const dir = carpetaProyecto(store);
  // En un dry-run no se escribe nada, tampoco el registro de una fuente nueva: basta comprobar que existe.
  const resolver = opts.resolverFuente ?? ((ruta: string) => (opts.dryRun ? existeFuente(store, ruta) : resolverFuente(store, ruta)));
  const plan = planificar(Grafo.desdeEventos(store.eventos()), store.ultimoChangeset(), input, {
    ...opts,
    atributos: opts.atributos ?? (dir ? atributosDeclarados(dir) : undefined),
    resolverFuente: resolver,
    citar: opts.citar ?? citador(store, !!opts.dryRun),
  });
  if (plan.escribir) {
    plan.res.changeset = store.escribir(plan.escribir.changeset, plan.escribir.eventos, { propuesta: opts.propuesta, decisiones: opts.decisiones, referencias: plan.escribir.referencias });
    plan.res.aplicado = true;
  }
  return plan.res;
}
