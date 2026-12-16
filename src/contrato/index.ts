// El contrato de la API: los tipos que comparten el servidor y el visor. El visor importa de aquí y de ningún otro
// archivo del backend.

export type {
  Anotacion,
  Atributos,
  Baseline,
  Changeset,
  DecisionIncorporada,
  Fuente,
  ReferenciaVista,
  Nodo,
  Nota,
  OpNombre,
  Rol,
  ValorAtributo,
} from "../dominio/modelo.ts";
export type { CambioCampo, EntradaDiff, EntradaHistorial } from "../dominio/consultas.ts";
