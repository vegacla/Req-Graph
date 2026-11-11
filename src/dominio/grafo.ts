// Proyección: reconstruye el grafo reproduciendo eventos en orden.

import { CAMPOS_EDITABLES, type Evento, type Nodo, type Tipo } from "./modelo.ts";

export class Grafo {
  readonly nodos = new Map<string, Nodo>();
  private _hijos: Map<string | null, string[]> | null = null;
  private _orden = 0;

  static desdeEventos(eventos: Evento[]): Grafo {
    const g = new Grafo();
    for (const e of eventos) g.aplicar(e);
    return g;
  }

  clonar(): Grafo {
    const g = new Grafo();
    for (const [id, n] of this.nodos) {
      g.nodos.set(id, { ...n, criterios: [...n.criterios], etiquetas: [...n.etiquetas], atributos: { ...n.atributos }, fuentes: n.fuentes.map((f) => ({ ...f })) });
    }
    g._orden = this._orden;
    return g;
  }

  aplicar(e: Pick<Evento, "nodo" | "op" | "datos" | "fecha" | "changeset">) {
    this._hijos = null;
    const d = e.datos as any;
    if (e.op === "crear") {
      this.nodos.set(e.nodo, {
        id: e.nodo,
        tipo: d.tipo as Tipo,
        titulo: d.titulo,
        descripcion: d.descripcion ?? "",
        estado: d.estado ?? "propuesto",
        criterios: d.criterios ?? [],
        etiquetas: d.etiquetas ?? [],
        atributos: d.atributos ?? {},
        fuentes: d.fuentes ?? [],
        padre: d.padre ?? null,
        eliminado: false,
        version: 1,
        creado: e.fecha,
        modificado: e.fecha,
        creadoEn: e.changeset,
        modificadoEn: e.changeset,
        orden: ++this._orden,
      });
      return;
    }
    const n = this.nodos.get(e.nodo);
    if (!n) throw new Error(`evento ${e.op} sobre nodo inexistente ${e.nodo}`);
    switch (e.op) {
      case "editar":
        for (const k of CAMPOS_EDITABLES) {
          if (k in d) (n as any)[k] = d[k];
        }
        break;
      case "mover":
        n.padre = d.padre ?? null;
        break;
      case "eliminar":
        n.eliminado = true;
        break;
      case "restaurar":
        n.eliminado = false;
        break;
    }
    n.version++;
    n.modificado = e.fecha;
    n.modificadoEn = e.changeset;
  }

  get(id: string): Nodo | undefined {
    return this.nodos.get(id);
  }

  vivo(id: string | null | undefined): boolean {
    if (!id) return false;
    const n = this.nodos.get(id);
    return !!n && !n.eliminado;
  }

  private indiceHijos(): Map<string | null, string[]> {
    if (!this._hijos) {
      const m = new Map<string | null, string[]>();
      for (const n of this.nodos.values()) {
        const k = n.padre ?? null;
        if (!m.has(k)) m.set(k, []);
        m.get(k)!.push(n.id);
      }
      for (const lista of m.values()) lista.sort(compararIds(this));
      this._hijos = m;
    }
    return this._hijos;
  }

  hijos(id: string | null, incluirEliminados = false): Nodo[] {
    const ids = this.indiceHijos().get(id) ?? [];
    return ids.map((i) => this.nodos.get(i)!).filter((n) => incluirEliminados || !n.eliminado);
  }

  raices(incluirEliminados = false): Nodo[] {
    return this.hijos(null, incluirEliminados);
  }

  /** Lista de ancestros desde la raíz hasta el padre directo. */
  ruta(id: string): Nodo[] {
    const out: Nodo[] = [];
    const vistos = new Set<string>();
    let p = this.nodos.get(id)?.padre ?? null;
    while (p && !vistos.has(p)) {
      vistos.add(p);
      const n = this.nodos.get(p);
      if (!n) break;
      out.unshift(n);
      p = n.padre;
    }
    return out;
  }

  /** ¿Es `posible` descendiente de `id` (o el mismo)? */
  esDescendiente(posible: string, id: string): boolean {
    let p: string | null = posible;
    const vistos = new Set<string>();
    while (p && !vistos.has(p)) {
      if (p === id) return true;
      vistos.add(p);
      p = this.nodos.get(p)?.padre ?? null;
    }
    return false;
  }

  descendientes(id: string, incluirEliminados = false): Nodo[] {
    const out: Nodo[] = [];
    const pila = [...this.hijos(id, incluirEliminados)];
    while (pila.length) {
      const n = pila.shift()!;
      out.push(n);
      pila.push(...this.hijos(n.id, incluirEliminados));
    }
    return out;
  }

  vivos(): Nodo[] {
    return [...this.nodos.values()].filter((n) => !n.eliminado);
  }
}

/** Ordena por orden de creación. */
function compararIds(g: Grafo) {
  return (a: string, b: string) => g.nodos.get(a)!.orden - g.nodos.get(b)!.orden;
}
