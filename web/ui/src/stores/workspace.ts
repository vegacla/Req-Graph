import { reactive } from "vue";
import { api } from "@/api/endpoints";
import type { ResumenProyecto } from "@/api/types";
import { navegar } from "./navegacion";
import { almacen } from "./storage";

const estado = reactive({ ref: "", proyectos: [] as ResumenProyecto[], cargado: false });

export function useWorkspace() {
  return {
    estado,
    get actual(): ResumenProyecto | undefined {
      return estado.proyectos.find((p) => p.ref === estado.ref);
    },
    iniciar(ref: string) {
      estado.ref = ref;
    },
    async cargar() {
      if (!estado.ref) return; // base suelta: no hay selector de proyecto
      const r = await api.proyectos();
      estado.proyectos = r.proyectos;
      estado.cargado = true;
      almacen.set("proyecto", estado.ref); // la raíz «/» reabre este proyecto
    },
    cambiar(ref: string) {
      almacen.set("proyecto", ref);
      navegar.ir(`/p/${ref}/`);
    },
  };
}
