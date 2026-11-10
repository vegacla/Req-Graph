import { reactive } from "vue";
import type { Tema } from "@/ui/labels";
import { almacen } from "./storage";

const VALIDOS: Tema[] = ["auto", "claro", "oscuro"];

function leer(): Tema {
  const v = almacen.get("tema") as Tema | null;
  return v && VALIDOS.includes(v) ? v : "auto";
}

/** `auto` deja sin atributo el <html>, y entonces manda la preferencia del sistema. */
export function aplicarTema(tema: Tema): void {
  const raiz = document.documentElement;
  if (tema === "claro") raiz.dataset.theme = "light";
  else if (tema === "oscuro") raiz.dataset.theme = "dark";
  else delete raiz.dataset.theme;
}

const estado = reactive({ tema: leer() });

export function useTheme() {
  return {
    estado,
    fijar(tema: Tema) {
      estado.tema = tema;
      almacen.set("tema", tema);
      aplicarTema(tema);
    },
    iniciar() {
      estado.tema = leer();
      aplicarTema(estado.tema);
    },
  };
}
