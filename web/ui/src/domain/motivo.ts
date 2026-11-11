// Estructura el motivo de un changeset para mostrarlo en el historial. Puro.
//
// El motivo es texto libre, salvo el bloque que escribe `req propuesta aplicar` al incorporar decisiones:
//   Decisiones incorporadas:
//   - Q1 (P-0003): b) Opción elegida — comentario del admin — autor
// Una decisión puede ocupar varias líneas (el comentario puede tener saltos), así que una línea que no empieza con
// «- Qn (…):» continúa la decisión anterior.

import type { DecisionMotivo, MotivoPartes } from "@/ui/types";

const ENCABEZADO = /^decisiones incorporadas:?$/i;
const INICIO_DECISION = /^- (Q\d+) \(([^)]+)\): ?([\s\S]*)$/;

function decision(pregunta: string, desde: string, cuerpo: string): DecisionMotivo {
  let resto = cuerpo.trim();
  let autor: string | null = null;
  const conAutor = /^([\s\S]*) — (\S+)$/.exec(resto);
  if (conAutor) {
    resto = conAutor[1]!.trim();
    autor = conAutor[2]!;
  }
  const conOpcion = /^([a-z])\) ([\s\S]*)$/.exec(resto);
  if (!conOpcion) return { pregunta, desde, opcion: null, nota: resto || null, autor };
  const [texto, ...nota] = conOpcion[2]!.split(" — ");
  return {
    pregunta,
    desde,
    opcion: { letra: conOpcion[1]!, texto: texto!.trim() },
    nota: nota.join(" — ").trim() || null,
    autor,
  };
}

export function partirMotivo(motivo: string): MotivoPartes {
  const parrafos: string[] = [];
  const decisiones: DecisionMotivo[] = [];
  let enDecisiones = false;
  let actual: { pregunta: string; desde: string; cuerpo: string } | null = null;
  const cerrar = () => {
    if (actual) decisiones.push(decision(actual.pregunta, actual.desde, actual.cuerpo));
    actual = null;
  };
  for (const cruda of motivo.split(/\r?\n/)) {
    const linea = cruda.trim();
    if (ENCABEZADO.test(linea)) {
      cerrar();
      enDecisiones = true;
      continue;
    }
    const inicio = enDecisiones ? INICIO_DECISION.exec(linea) : null;
    if (inicio) {
      cerrar();
      actual = { pregunta: inicio[1]!, desde: inicio[2]!, cuerpo: inicio[3]! };
    } else if (actual) {
      if (linea) (actual as { cuerpo: string }).cuerpo += `\n${linea}`;
    } else if (linea) {
      parrafos.push(linea);
    }
  }
  cerrar();
  return { parrafos, decisiones };
}
