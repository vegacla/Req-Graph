// El build del visor (web/ui/dist): la página, el login y los archivos que cargan.

import { existsSync } from "node:fs";
import { join, resolve, sep } from "node:path";

// El visor (Vue + Vite+) se compila a web/ui/dist con `bun run web:build`. El servidor sirve ese build tal cual.
const dist = () => process.env.REQ_WEB_DIST || join(import.meta.dir, "..", "..", "..", "web", "ui", "dist");
export const hayDist = () => existsSync(join(dist(), "index.html"));
export const pagina = (nombre: "index" | "login") => join(dist(), `${nombre}.html`);

export const MENSAJE_SIN_BUILD =
  "El visor no está compilado. Ejecuta `bun run web:install` y `bun run web:build` en la carpeta de Req-Graph, y vuelve a cargar.";
export const sinBuild = () =>
  new Response(MENSAJE_SIN_BUILD, { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * Archivos del build (JS, CSS, tema inicial): públicos, porque la pantalla de login los necesita antes de tener sesión.
 * Los de /assets/ llevan hash en el nombre y se cachean para siempre.
 */
export function estatico(ruta: string): Response | null {
  if (!hayDist() || !(ruta.startsWith("/assets/") || ruta === "/theme-init.js" || ruta === "/root.js" || ruta === "/favicon.svg")) return null;
  const base = resolve(dist());
  const archivo = resolve(base, "." + decodeURIComponent(ruta));
  if (!archivo.startsWith(base + sep) || !existsSync(archivo)) return new Response("no encontrado", { status: 404 });
  return new Response(Bun.file(archivo), {
    headers: { "cache-control": ruta.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache" },
  });
}

