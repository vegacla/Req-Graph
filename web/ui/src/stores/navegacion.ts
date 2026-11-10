// Cambios de página: aislados en un módulo para poder sustituirlos en los tests.

export const navegar = {
  ir(url: string): void {
    location.href = url;
  },
};

/** «cliente/proyecto» a partir de la URL (/p/cliente/proyecto/…); vacío si es una base suelta. */
export function refDeUrl(pathname: string): string {
  return /^\/p\/([^/]+\/[^/]+)/.exec(pathname)?.[1] ?? "";
}

export const baseDeRef = (ref: string): string => (ref ? `/p/${ref}` : "");
