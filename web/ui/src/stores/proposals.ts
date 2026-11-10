import { computed, reactive, ref } from "vue";
import { api } from "@/api/endpoints";
import type { CuerpoAnotacion, Estado, Propuesta } from "@/api/types";
import { contarDescartados } from "@/domain/proposals";
import { MENSAJES } from "@/ui/labels";
import type { PreguntaVM, Rol } from "@/ui/types";
import { propuestaVM } from "@/viewmodels/proposals";
import { useConfirm } from "./confirm";
import { useGraph } from "./graph";
import { usePreferences } from "./preferences";
import { useSession } from "./session";
import { useToasts } from "./toasts";
import { useWorkspace } from "./workspace";

export interface Borrador {
  opcion: string | null;
  texto: string;
}

const datos = reactive({ lista: [] as Propuesta[], cargando: false, error: null as string | null });
const editando = reactive(new Set<string>());
const borradores = reactive<Record<string, Borrador>>({});
const errores = reactive<Record<string, string>>({});
const conteos = ref<{ propuestas: number; anotaciones: number } | null>(null);
let version = 0;

const borradorDe = (clave: string): Borrador => (borradores[clave] ??= { opcion: null, texto: "" });
const vacio = (b?: Borrador) => !b || (!b.opcion && !b.texto.trim());

async function cargar(): Promise<void> {
  const mia = ++version;
  datos.cargando = true;
  try {
    const l = await api.propuestas();
    if (mia !== version) return;
    datos.lista = l;
    datos.error = null;
  } catch (e) {
    if (mia === version) datos.error = (e as Error).message;
  } finally {
    if (mia === version) datos.cargando = false;
  }
}

export function useProposals() {
  const { prefs } = usePreferences();
  const session = useSession();
  const workspace = useWorkspace();
  const toasts = useToasts();
  const { confirmar, pedirTexto } = useConfirm();

  const vm = computed(() =>
    datos.lista.map((p) =>
      propuestaVM(p, {
        rol: session.estado.rol,
        editando,
        crudo: prefs.crudo,
        proyecto: workspace.estado.ref,
      }),
    ),
  );

  const autor = () => (session.estado.abierto ? session.estado.autor || undefined : undefined);

  /** Envía una anotación y refresca: éxito → toast; cualquier error del servidor o de la red → toast de error. */
  async function enviar(
    propuesta: string,
    accion: "responder" | "comentar" | "redirigir",
    cuerpo: CuerpoAnotacion,
    exito: string,
  ): Promise<boolean> {
    try {
      await api.anotar(propuesta, accion, { ...cuerpo, autor: autor() });
      toasts.exito(exito);
      const e = await useGraph().sondear();
      conteos.value = { propuestas: e.propuestas, anotaciones: e.anotaciones };
      await cargar();
      return true;
    } catch (e) {
      toasts.error((e as Error).message || MENSAJES.errorGenerico);
      return false;
    }
  }

  return {
    datos,
    vm,
    editando,
    errores,
    cargar,
    descartados: computed(() => contarDescartados(datos.lista)),
    borrador: borradorDe,
    get hayBorradores() {
      return Object.values(borradores).some((b) => !vacio(b));
    },

    /** Lo llama el sondeo con cada estado: si cambiaron las propuestas o las anotaciones y el panel está abierto, se recarga. */
    async alEstado(e: Estado): Promise<void> {
      const previo = conteos.value;
      conteos.value = { propuestas: e.propuestas, anotaciones: e.anotaciones };
      if (prefs.verProp && (!previo || previo.propuestas !== e.propuestas || previo.anotaciones !== e.anotaciones))
        await cargar();
    },

    empezarEdicion(p: PreguntaVM): void {
      const b = borradorDe(p.clave);
      b.opcion = p.decision?.opcion ?? null;
      b.texto = p.decision?.textoCrudo ?? "";
      editando.add(p.clave);
    },
    cancelarEdicion(clave: string): void {
      editando.delete(clave);
      delete borradores[clave];
      delete errores[clave];
    },

    /** Decidir (admin) o responder (cliente). Cambiar una decisión ya tomada pide confirmación. */
    async responder(p: PreguntaVM): Promise<void> {
      const b = borradorDe(p.clave);
      if (!b.opcion && !b.texto.trim()) {
        errores[p.clave] = MENSAJES.faltaRespuesta;
        return;
      }
      delete errores[p.clave];
      const cambia = p.formulario?.reabre === true;
      if (cambia && !(await confirmar(MENSAJES.confirmarCambio))) return;
      const admin = session.estado.rol === "admin";
      const ok = await enviar(
        p.propuesta,
        "responder",
        { pregunta: p.id, opcion: b.opcion ?? undefined, texto: b.texto.trim() || undefined },
        cambia
          ? MENSAJES.decisionCambiada(p.id)
          : admin
            ? MENSAJES.decisionGuardada(p.id)
            : MENSAJES.respuestaRegistrada(p.id),
      );
      if (ok) {
        editando.delete(p.clave);
        delete borradores[p.clave];
      }
    },

    async comentar(p: PreguntaVM): Promise<void> {
      const b = borradorDe(p.clave);
      if (!b.texto.trim()) {
        errores[p.clave] = MENSAJES.faltaComentario;
        return;
      }
      delete errores[p.clave];
      if (await enviar(p.propuesta, "comentar", { pregunta: p.id, texto: b.texto.trim() }, MENSAJES.comentarioAgregado))
        b.texto = "";
    },

    /** Dirigir al cliente expone la pregunta a otra persona, así que se confirma; recogerla de vuelta no. */
    async redirigir(p: PreguntaVM, a: Rol): Promise<void> {
      if (a === "cliente" && !(await confirmar(MENSAJES.confirmarDirigir))) return;
      const b = borradorDe(p.clave);
      const ok = await enviar(
        p.propuesta,
        "redirigir",
        { pregunta: p.id, a, nota: b.texto.trim() || undefined },
        a === "cliente" ? MENSAJES.dirigidaCliente(p.id) : MENSAJES.devueltaAdmin(p.id),
      );
      if (ok) b.texto = "";
    },

    async comentarPropuesta(propuesta: string): Promise<void> {
      const texto = await pedirTexto(MENSAJES.comentarPropuesta);
      if (texto?.trim()) await enviar(propuesta, "comentar", { texto: texto.trim() }, MENSAJES.comentarioAgregado);
    },
  };
}

/** Solo para los tests. */
export function reiniciarPropuestas(): void {
  datos.lista = [];
  datos.error = null;
  editando.clear();
  conteos.value = null;
  for (const k of Object.keys(borradores)) delete borradores[k];
  for (const k of Object.keys(errores)) delete errores[k];
}
