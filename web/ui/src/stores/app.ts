// Arranque de la aplicación: proyecto de la URL, tema, sesión, datos y actualización en vivo.

import { configurarCliente } from "@/api/client";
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
  void workspace.cargar().then(() => {
    const nombre = workspace.actual?.nombre;
    if (nombre) document.title = `${nombre} · Req-Graph`;
  });
  useGraph().observarMomento();
  useSelection().observar();
  return iniciarSondeo();
}
