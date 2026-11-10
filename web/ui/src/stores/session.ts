import { reactive } from "vue";
import { api } from "@/api/endpoints";
import { configurarCliente } from "@/api/client";
import type { Rol } from "@/api/types";
import { navegar } from "./navegacion";
import { almacen } from "./storage";

const estado = reactive({
  cargado: false,
  rol: "admin" as Rol,
  nombre: null as string | null,
  csrf: "",
  abierto: true, // sin usuarios configurados: acceso local de confianza
  autor: almacen.get("autor") ?? "", // solo cuenta en el acceso local: con sesión firma el usuario
});

export function useSession() {
  return {
    estado,
    get esAdmin() {
      return estado.rol === "admin";
    },
    /** Pregunta al servidor quién es el usuario. Con un 401, el cliente HTTP lleva al login. */
    async cargar(): Promise<boolean> {
      configurarCliente({ alNoAutorizado: () => navegar.ir("/login") });
      const yo = await api.yo();
      Object.assign(estado, {
        rol: yo.rol,
        nombre: yo.nombre,
        csrf: yo.csrf,
        abierto: yo.abierto,
        cargado: true,
      });
      configurarCliente({ csrf: yo.csrf });
      return true;
    },
    firmar(autor: string) {
      estado.autor = autor.trim();
      almacen.set("autor", estado.autor);
    },
    async salir() {
      await api.logout().catch(() => {});
      navegar.ir("/login");
    },
  };
}
