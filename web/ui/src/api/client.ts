// Cliente HTTP del visor: prefijo del proyecto, token CSRF, errores tipados y redirección al login en un 401.

export class ApiError extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
  ) {
    super(mensaje);
    this.name = "ApiError";
  }
}

export interface ConfigCliente {
  /** "/p/cliente/proyecto" en modo workspace; "" para una base suelta. */
  base: string;
  csrf: string;
  /** Qué hacer ante un 401 (por defecto, la aplicación redirige al login). */
  alNoAutorizado: () => void;
}

const config: ConfigCliente = { base: "", csrf: "", alNoAutorizado: () => {} };

export function configurarCliente(parcial: Partial<ConfigCliente>): void {
  Object.assign(config, parcial);
}

export const baseActual = () => config.base;

async function pedir<T>(ruta: string, init: RequestInit, conBase: boolean): Promise<T> {
  const r = await fetch((conBase ? config.base : "") + ruta, init);
  const cuerpo = await r.json().catch(() => ({}));
  if (r.status === 401) config.alNoAutorizado();
  if (!r.ok) throw new ApiError((cuerpo as { error?: string }).error || r.statusText || `Error ${r.status}`, r.status);
  return cuerpo as T;
}

/** Rutas del proyecto (/api/grafo…) llevan el prefijo; las globales (/api/yo, /api/login…) no. */
export const cliente = {
  get: <T>(ruta: string, opts: { global?: boolean } = {}) => pedir<T>(ruta, {}, !opts.global),
  post: <T>(ruta: string, cuerpo?: unknown, opts: { global?: boolean } = {}) =>
    pedir<T>(
      ruta,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf": config.csrf },
        body: JSON.stringify(cuerpo ?? {}),
      },
      !opts.global,
    ),
};

export function query(params: Record<string, string | undefined | null | false>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, String(v));
  const s = q.toString();
  return s ? "?" + s : "";
}
