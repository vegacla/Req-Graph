// Un proyecto abierto: la fachada que usan la CLI y el servidor. Esconde la base y reúne los casos de uso, así las
// interfaces no tocan la capa de datos y las dos ven siempre las mismas reglas.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { carpetaProyecto, fuentes as fuentesDe, registrarFuente, tipoDeRuta } from "../datos/fuentes.ts";
import { Store } from "../datos/store.ts";
import type { EntradaHistorial } from "../dominio/consultas.ts";
import type { Anotacion, Baseline, Changeset, DecisionIncorporada, Fuente, Rol } from "../dominio/modelo.ts";
import type { Propuesta, VistaPregunta } from "../dominio/propuesta.ts";
import { fase, vistaPreguntas } from "../dominio/propuesta.ts";
import { importarArchivo, nombreDeProyecto, type TipoImport } from "../workspace/workspace.ts";
import { aplicar, type OpcionesEscribir } from "./aplicar.ts";
import { grafoEn, historial, resolverMomento } from "./consultas.ts";
import * as PR from "./propuestas.ts";

export class Proyecto {
  private constructor(private readonly store: Store) {}

  /** Abre (y crea, si no existe) la base del proyecto en `rutaDb`. */
  static abrir(rutaDb: string): Proyecto {
    return new Proyecto(new Store(rutaDb));
  }

  /** Envuelve un store ya abierto (para pruebas y servicios que ya lo tienen). */
  static sobre(store: Store): Proyecto {
    return new Proyecto(store);
  }

  /** Abre una base que ya existe, sin crear ni modificar nada. */
  static soloLectura(rutaDb: string): Proyecto {
    return new Proyecto(new Store(rutaDb, { soloLectura: true }));
  }

  static enMemoria(): Proyecto {
    return new Proyecto(new Store(":memory:"));
  }

  close() {
    this.store.close();
  }

  /** Carpeta del proyecto (la de la base); null si es en memoria. */
  get dir(): string | null {
    return carpetaProyecto(this.store);
  }

  /** Nombre del proyecto según su proyecto.json. */
  get titulo(): string {
    return this.dir ? nombreDeProyecto(this.dir) : "";
  }

  // ---------------------------------------------------------------- lectura del grafo

  momento = (at?: string | null) => resolverMomento(this.store, at);
  grafoEn = (at?: string | null) => grafoEn(this.store, at);
  historial = (id: string): EntradaHistorial[] => historial(this.store, id);
  ultimoChangeset = (): number => this.store.ultimoChangeset();
  ultimoSeq = (): number => this.store.ultimoSeq();
  changesets = (): Changeset[] => this.store.changesets();
  changeset = (id: number): Changeset | null => this.store.changeset(id);
  baselines = (): Baseline[] => this.store.baselines();
  decisionesDe = (changeset: number): DecisionIncorporada[] => this.store.decisionesDe(changeset);
  fuentes = (): Fuente[] => fuentesDe(this.store);

  /** Cuántos eventos tiene cada changeset. */
  conteoEventos(): Map<number, number> {
    const m = new Map<number, number>();
    for (const r of this.store.db.query("SELECT changeset, COUNT(*) AS n FROM eventos GROUP BY changeset").all() as { changeset: number; n: number }[]) m.set(r.changeset, r.n);
    return m;
  }

  crearBaseline(nombre: string, descripcion: string | null): Baseline {
    return this.store.crearBaseline(nombre, descripcion, new Date().toISOString());
  }

  // ---------------------------------------------------------------- escritura del grafo

  aplicar = (input: unknown, opts: OpcionesEscribir = {}) => aplicar(this.store, input, opts);

  // ---------------------------------------------------------------- propuestas

  propuestas = (): Propuesta[] => [...this.pendientes(), ...this.procesadas()];
  pendientes = (): Propuesta[] => PR.pendientes(this.store);
  procesadas = (): Propuesta[] => PR.procesadas(this.store);
  buscarPropuesta = (ref: string): Propuesta | null => PR.buscarPropuesta(this.store, ref);
  anotaciones = (propuesta?: string): Anotacion[] => this.store.anotaciones(propuesta);

  vistaPreguntas = (p: Propuesta): VistaPregunta[] => vistaPreguntas(p, this.store.anotaciones(p.id));
  fase = (p: Propuesta) => fase(p, this.store.anotaciones(p.id));

  crearPropuesta = (entrada: unknown, autor?: string, opts: { reemplaza?: string } = {}) => PR.crearPropuesta(this.store, entrada, autor, opts);
  responder = (p: Propuesta, qid: string, r: { opcion?: string; texto?: string }, autor: string | null, rol: Rol) => PR.responder(this.store, p, qid, r, autor, rol);
  comentar = (p: Propuesta, qid: string | null, texto: string, autor: string | null, rol: Rol) => PR.comentar(this.store, p, qid, texto, autor, rol);
  redirigir = (p: Propuesta, qid: string, a: Rol, nota: string | null, autor: string | null) => PR.redirigir(this.store, p, qid, a, nota, autor);
  revisar = (p: Propuesta) => PR.revisar(this.store, p);
  paqueteRevision = (p: Propuesta) => PR.paqueteRevision(this.store, p);
  desactualizada = (p: Propuesta) => PR.desactualizada(this.store, p);
  aprobarPropuesta = (p: Propuesta, por: string | null, opts: { forzar?: boolean } = {}) => PR.aprobarPropuesta(this.store, p, por, opts);
  rechazarPropuesta = (p: Propuesta, razon: string, por: string | null) => PR.rechazarPropuesta(this.store, p, razon, por);

  // ---------------------------------------------------------------- fuentes

  /** Copia un archivo a imports/<tipo>/ y lo registra como fuente, con su hash. Devuelve la ruta relativa al proyecto. */
  importar(origen: string, tipo: TipoImport, nombre?: string): string {
    const dir = this.dir;
    if (!dir) throw new Error("importar: el proyecto no está en una carpeta");
    const rel = importarArchivo(dir, origen, tipo, nombre);
    registrarFuente(this.store, rel, tipoDeRuta(rel), readFileSync(join(dir, rel)));
    return rel;
  }
}
