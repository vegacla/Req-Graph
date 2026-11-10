import { MENSAJES } from "@/ui/labels";
import { useConfirm } from "./confirm";
import { useProposals } from "./proposals";
import { useSession } from "./session";

/** Salir de la sesión; si quedan respuestas escritas sin enviar, antes se pide confirmación. */
export async function salirConConfirmacion(): Promise<void> {
  if (useProposals().hayBorradores && !(await useConfirm().confirmar(MENSAJES.confirmarSalir))) return;
  await useSession().salir();
}
