// El contrato del JSON que escribe el agente: JSON Schema y ejemplo. Se genera de las mismas constantes que usa el
// validador (límites, tipos, claves de las operaciones, atributos del proyecto), así que lo que `req formato` muestra
// es lo que se valida. Puro.

import { CLAVES_OPERACION } from "../dominio/changeset.ts";
import { LIMITES } from "../dominio/limites.ts";
import { TIPOS, type DefinicionAtributos } from "../dominio/modelo.ts";

const texto = (max: number, descripcion: string) => ({
  description: `${descripcion} Un texto, o una lista de tramos: textos y {"ref": "alias"}.`,
  oneOf: [
    { type: "string", minLength: 1, maxLength: max },
    {
      type: "array",
      minItems: 1,
      items: { oneOf: [{ type: "string" }, { type: "object", properties: { ref: { type: "string" } }, required: ["ref"], additionalProperties: false }] },
    },
  ],
  "x-largo-maximo": `${max} caracteres, contando cada referencia como su etiqueta; una sola línea`,
});

function atributosSchema(declarados?: DefinicionAtributos) {
  if (!declarados || !Object.keys(declarados).length) {
    return { type: "object", description: "Campos propios del proyecto: clave en minúsculas; valor texto, número o booleano.", additionalProperties: { type: ["string", "number", "boolean"] } };
  }
  const props: Record<string, unknown> = {};
  for (const [k, d] of Object.entries(declarados)) {
    props[k] = d.tipo === "numero" ? { type: "number" } : d.tipo === "booleano" ? { type: "boolean" } : d.tipo === "opcion" ? { enum: d.valores ?? [] } : { type: "string" };
  }
  return { type: "object", description: "Atributos que declara el proyecto (proyecto.json).", properties: props, additionalProperties: false };
}

/** JSON Schema de la entrada de `req apply` y `req propuesta crear`. */
export function esquemaChangeset(atributos?: DefinicionAtributos) {
  const clave = (op: string) => CLAVES_OPERACION[op]!.filter((k) => k !== "op");
  const nodo: Record<string, unknown> = {
    ref: { type: "string", description: "Referencia temporal «$nombre» para usar el nodo como padre en ops posteriores del lote." },
    id: { type: "string", description: "ID explícito opcional (p. ej. M-PAGOS)." },
    padre: { type: ["string", "null"], description: "ID, $ref o null. Obligatorio para tareas; solo los módulos van en la raíz." },
    tipo: { enum: TIPOS },
    titulo: { type: "string", minLength: 1 },
    descripcion: { type: "string", description: "Contexto en tus palabras: qué es y por qué importa. No copies el texto del documento: eso lo hace la referencia." },
    estado: { type: "string" },
    criterios: { type: "array", items: { type: "string" } },
    etiquetas: { type: "array", items: { type: "string" } },
    atributos: atributosSchema(atributos),
    fuentes: { type: "array", items: { type: "string" }, description: 'Alias de "referencias" que respaldan el nodo.' },
  };
  const op = (nombre: string, requeridas: string[], extra: Record<string, unknown> = {}) => {
    const todo = { ...nodo, ...extra };
    return {
      type: "object",
      properties: { op: { const: nombre }, ...Object.fromEntries(clave(nombre).filter((k) => k in todo).map((k) => [k, todo[k]])) },
      required: ["op", ...requeridas],
      additionalProperties: false,
    };
  };
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Changeset de Req-Graph",
    type: "object",
    properties: {
      motivo: { type: "string", minLength: 1, maxLength: LIMITES.motivo, description: "El titular, una sola línea." },
      nota: {
        type: "object",
        description: "El detalle del motivo. Cada texto puede nombrar referencias.",
        properties: {
          resumen: texto(LIMITES.resumen, "Qué se hizo, en una o dos frases."),
          criterios: { type: "array", items: texto(LIMITES.itemNota, "Cómo resolviste lo ambiguo.") },
          pendientes: { type: "array", items: texto(LIMITES.itemNota, "Lo que queda sin resolver.") },
        },
        additionalProperties: false,
      },
      origen: { type: "string", description: "Etiqueta libre de dónde viene (asunto de un correo, ticket)." },
      fuente: { type: "string", description: "Ruta del archivo NORMALIZADO del que se extrajo: imports/normalizados/….md (se genera con `req normalizar`)." },
      referencias: {
        type: "object",
        description: `Las partes citadas del archivo normalizado, cada una con un alias. El sistema copia el texto original de esas líneas (máx. ${LIMITES.cita} caracteres).`,
        additionalProperties: {
          type: "object",
          properties: {
            fuente: { type: "string", description: "Otro archivo normalizado; por defecto, el del changeset." },
            ref: { type: "string", description: "Cómo la nombra el documento («10.9»). Por defecto, el alias." },
            lineas: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1, maxItems: 2, description: "[desde, hasta] o [línea] del archivo normalizado." },
            celda: { type: "integer", minimum: 1, description: "Columna, si la línea es una fila de tabla y se cita una sola celda." },
            cita: { type: "string", description: "Opcional: si la escribes, debe coincidir con el texto de esas líneas." },
          },
          required: ["lineas"],
          additionalProperties: false,
        },
      },
      autor: { type: "string" },
      ops: {
        type: "array",
        minItems: 1,
        items: {
          oneOf: [
            op("crear", ["tipo", "titulo"]),
            op("editar", ["id"], { id: { type: "string" } }),
            op("mover", ["id", "padre"], { id: { type: "string" } }),
            op("eliminar", ["id"], { id: { type: "string" }, razon: { type: "string", maxLength: LIMITES.razon }, cascada: { type: "boolean" } }),
            op("restaurar", ["id"], { id: { type: "string" }, cascada: { type: "boolean" } }),
          ],
        },
      },
      preguntas: {
        type: "array",
        description: "Solo en `req propuesta crear`: lo que el admin debe decidir.",
        items: {
          type: "object",
          properties: {
            id: { type: "string", pattern: "^Q\\d+$" },
            texto: texto(LIMITES.pregunta, "La pregunta."),
            contexto: texto(LIMITES.contexto, "Una frase de contexto."),
            opciones: { type: "array", minItems: 2, items: { type: "object", properties: { id: { type: "string" }, texto: texto(LIMITES.opcion, "La opción.") }, required: ["texto"] } },
            libre: { type: "boolean" },
          },
          required: ["texto"],
        },
      },
    },
    required: ["motivo", "ops"],
    additionalProperties: false,
  };
}

/** Un changeset completo de ejemplo, con referencias y un texto con tramos. */
export const EJEMPLO = {
  motivo: "Extracción del anexo técnico",
  nota: { resumen: "Se extraen los requisitos del anexo.", criterios: ["Los informes de gasto se unifican según ", { ref: "13.20" }] },
  fuente: "imports/normalizados/2026-11-07-anexo-tecnico.md",
  referencias: { "10.9": { lineas: [42] }, "13.20": { lineas: [57], celda: 2 } },
  ops: [
    { op: "crear", ref: "$inf", tipo: "modulo", titulo: "Informes", padre: null },
    { op: "crear", tipo: "tarea", titulo: "Informe configurable de gastos", padre: "$inf", descripcion: "El hospital necesita ver el gasto por unidad con filtros propios.", fuentes: ["10.9", "13.20"] },
  ],
  preguntas: [{ id: "Q1", texto: ["¿Es el mismo informe que el ", { ref: "13.20" }, "?"], opciones: [{ texto: "Sí" }, { texto: "No" }] }],
};
