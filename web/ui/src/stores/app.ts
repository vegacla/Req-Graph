// Arranque de la aplicación: proyecto de la URL, tema, sesión, datos y actualización en vivo.

import { configurarCliente } from "@/api/client";
import { api } from "@/api/endpoints";
import { baseDeRef, refDeUrl } from "./navegacion";
import { useGraph } from "./graph";
import { usePreferences } from "./preferences";
import { useSelection } from "./selection";
import { useSession } from "./session";
import { iniciarSondeo } from "./sondeo";
import { useTheme } from "./theme";
import { useWorkspace } from "./workspace";

/** Devuelve la función que detiene el sondeo. */
export async function iniciarApp(pathname = location.pathname): Promise<() => void> {
  const ref = refDeUrl(pathname);
  configurarCliente({ base: baseDeRef(ref) });
  usePreferences(ref);
  useTheme().iniciar();
  const workspace = useWorkspace();
  workspace.iniciar(ref);

  await useSession().cargar();
  // En desarrollo Vite sirve `/` directamente, por lo que no se ejecuta el
  // root.js del backend que normalmente elige el proyecto del workspace.
  if (pathname === "/") {
    const { proyectos } = await api.proyectos();
    const destino = proyectos.length === 1
      ? proyectos[0]!.ref
      : undefined;
    if (destino) {
      location.replace(`/p/${destino}/`);
      return () => {};
    }
    if (proyectos.length > 1) {
      // Vite no ejecuta el selector de destino que el backend sirve en `/`.
      // Deja que el shell muestre el selector con la lista ya cargada.
      workspace.estado.proyectos = proyectos;
      workspace.estado.cargado = true;
      return () => {};
    }
  }
  void workspace.cargar().then(() => {
    const nombre = workspace.actual?.nombre;
    if (nombre) document.title = `${nombre} · Req-Graph`;
  });
  useGraph().observarMomento();
  useSelection().observar();
  return iniciarSondeo();
}
