// Confirmaciones y peticiones de texto propias, con API de promesas: `if (await confirmar({ … })) { … }`.
// Reemplazan a los diálogos del navegador. Las dibuja FeedbackHost; si ya hay una abierta, las demás esperan turno.

import { reactive } from "vue";

export interface OpcionesConfirmar {
  titulo: string;
  mensaje: string;
  confirmar?: string;
  cancelar?: string;
  variante?: "normal" | "destructiva";
}

export interface OpcionesTexto {
  titulo: string;
  mensaje?: string;
  etiqueta: string;
  placeholder?: string;
  confirmar?: string;
  cancelar?: string;
}

export type SolicitudDialogo =
  | { tipo: "confirmar"; opciones: Required<OpcionesConfirmar>; resolver: (v: boolean) => void }
  | {
      tipo: "texto";
      opciones: Required<Omit<OpcionesTexto, "mensaje" | "placeholder">> &
        Pick<OpcionesTexto, "mensaje" | "placeholder">;
      resolver: (v: string | null) => void;
    };

const estado = reactive({ actual: null as SolicitudDialogo | null });
const espera: (() => void)[] = [];

function abrir(solicitud: SolicitudDialogo): void {
  if (estado.actual) espera.push(() => (estado.actual = solicitud));
  else estado.actual = solicitud;
}

function cerrar(): void {
  estado.actual = null;
  espera.shift()?.();
}

export function useConfirm() {
  return {
    estado,
    confirmar(o: OpcionesConfirmar): Promise<boolean> {
      return new Promise((resolve) =>
        abrir({
          tipo: "confirmar",
          opciones: { confirmar: "Confirmar", cancelar: "Cancelar", variante: "normal", ...o },
          resolver: (v) => {
            cerrar();
            resolve(v);
          },
        }),
      );
    },
    pedirTexto(o: OpcionesTexto): Promise<string | null> {
      return new Promise((resolve) =>
        abrir({
          tipo: "texto",
          opciones: { confirmar: "Aceptar", cancelar: "Cancelar", ...o },
          resolver: (v) => {
            cerrar();
            resolve(v);
          },
        }),
      );
    },
  };
}
