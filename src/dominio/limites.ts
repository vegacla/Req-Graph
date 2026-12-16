// Límites de los textos que escribe el agente. Un texto largo mezcla cosas que tienen su propio lugar (el titular, el
// resumen, los criterios, las fuentes, los datos calculados), así que se pide una frase en cada campo. Puro.

export const LIMITES = {
  motivo: 140, // el titular del changeset o de la propuesta
  resumen: 400, // qué se hizo, en una o dos frases
  itemNota: 300, // cada criterio o pendiente de la nota
  pregunta: 400, // el texto de una pregunta
  opcion: 200, // el texto de una opción de respuesta
  cita: 1200, // el texto original que copia una referencia
  contexto: 200, // el contexto de una pregunta
  razon: 200, // por qué se elimina un nodo
  notaTriage: 200, // el porqué de un veredicto de triage
} as const;

/** Un error accionable si `texto` no es una sola línea de hasta `max` caracteres; null si está bien. */
export function errorDeFrase(campo: string, texto: string, max: number, donde: string): string | null {
  if (/[\r\n]/.test(texto)) return `${campo} debe ser una sola línea (tiene saltos de línea). ${donde}`;
  if (texto.length > max) return `${campo} tiene ${texto.length} caracteres y el máximo es ${max}. ${donde}`;
  return null;
}
