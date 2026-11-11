// Exports del grafo: informe de cambios (Markdown), especificación (Markdown) y CSV.

import type { Store } from "./datos/store.ts";
import { grafoEn, historial } from "./consultas.ts";
import { diferencias, type EntradaDiff } from "./dominio/consultas.ts";
import type { Grafo } from "./dominio/grafo.ts";
import type { Nodo } from "./dominio/modelo.ts";

const lista = (v: unknown): string => (Array.isArray(v) ? v.join("; ") : String(v ?? ""));
const fecha = (iso: string) => iso.slice(0, 10);

/** Informe de cambios entre dos momentos, pensado para mostrar al cliente. */
export function informeMarkdown(store: Store, desde: string, hasta = "actual", titulo = ""): string {
  const a = grafoEn(store, desde);
  const b = grafoEn(store, hasta);
  const d = diferencias(a.grafo, b.grafo);
  const cuenta = (t: string) => d.filter((x) => x.tipo === t).length;
  const grupo = (tipo: EntradaDiff["tipo"], cab: string): string[] => {
    const xs = d.filter((x) => x.tipo === tipo);
    if (!xs.length) return [];
    const l = [`## ${cab} (${xs.length})`, ""];
    for (const x of xs) {
      const ruta = b.grafo.get(x.id) ? b.grafo.ruta(x.id).map((n) => n.titulo) : a.grafo.ruta(x.id).map((n) => n.titulo);
      l.push(`- **${x.titulo}** \`${x.id}\` — ${x.nodoTipo}${ruta.length ? ` en ${ruta.join(" › ")}` : ""}`);
      if (x.movido) l.push(`  - Movido de ${x.movido.desde ?? "raíz"} a ${x.movido.hacia ?? "raíz"}`);
      for (const c of x.campos) l.push(`  - ${c.campo}: ~~${lista(c.antes) || "—"}~~ → ${lista(c.despues) || "—"}`);
      for (const h of historial(store, x.id)) {
        if (h.changeset > a.momento.changeset && h.changeset <= b.momento.changeset) {
          l.push(`  - _${fecha(h.fecha)} · #${h.changeset}: ${h.motivo}${h.razon ? ` (${h.razon})` : ""}_`);
        }
      }
    }
    return [...l, ""];
  };
  return [
    `# ${titulo || "Informe de cambios de alcance"}`,
    "",
    `**De:** ${a.momento.etiqueta} · **A:** ${b.momento.etiqueta}`,
    "",
    `| Nuevos | Restaurados | Modificados | Eliminados |`,
    `| ---: | ---: | ---: | ---: |`,
    `| ${cuenta("creado")} | ${cuenta("restaurado")} | ${cuenta("modificado")} | ${cuenta("eliminado")} |`,
    "",
    ...(d.length ? [] : ["Sin cambios entre ambos momentos.", ""]),
    ...grupo("creado", "Nuevos"),
    ...grupo("restaurado", "Restaurados"),
    ...grupo("modificado", "Modificados"),
    ...grupo("eliminado", "Eliminados"),
  ].join("\n");
}

/** Documento de especificación: el árbol completo con descripciones y criterios. */
export function specMarkdown(store: Store, at?: string, titulo = ""): string {
  const { grafo, momento } = grafoEn(store, at);
  const l = [`# ${titulo || "Especificación de requerimientos"}`, "", `_Alcance: ${momento.etiqueta}_`, ""];
  const recorrer = (n: Nodo, prof: number) => {
    const h = Math.min(prof + 2, 6);
    l.push(`${"#".repeat(h)} ${n.titulo} \`${n.id}\``, "");
    const meta = [n.tipo, n.estado, ...n.etiquetas.map((e) => `#${e}`)];
    l.push(`_${meta.join(" · ")}_`, "");
    if (n.descripcion) l.push(n.descripcion, "");
    if (n.criterios.length) l.push("**Criterios de aceptación**", "", ...n.criterios.map((c) => `- ${c}`), "");
    for (const hijo of grafo.hijos(n.id)) recorrer(hijo, prof + 1);
  };
  for (const r of grafo.raices()) recorrer(r, 0);
  return l.join("\n");
}

const csvCelda = (v: unknown): string => {
  const s = lista(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV de los nodos vivos (o todos con `incluirEliminados`). */
export function csvNodos(store: Store, at?: string, incluirEliminados = false): string {
  const { grafo } = grafoEn(store, at);
  const cab = ["id", "tipo", "titulo", "padre", "ruta", "estado", "etiquetas", "descripcion", "criterios", "eliminado", "version", "creado", "modificado"];
  const filas: string[] = [cab.join(",")];
  const recorrer = (g: Grafo, id: string | null) => {
    for (const n of g.hijos(id, incluirEliminados)) {
      filas.push(
        [
          n.id,
          n.tipo,
          n.titulo,
          n.padre ?? "",
          g.ruta(n.id).map((x) => x.titulo).join(" > "),
          n.estado,
          n.etiquetas,
          n.descripcion,
          n.criterios,
          n.eliminado ? "si" : "no",
          n.version,
          n.creado,
          n.modificado,
        ]
          .map(csvCelda)
          .join(","),
      );
      recorrer(g, n.id);
    }
  };
  recorrer(grafo, null);
  return "﻿" + filas.join("\r\n") + "\r\n"; // BOM para que Excel respete UTF-8
}
