// PDF a partir de HTML, usando el Edge o el Chrome del propio computador en modo sin interfaz (sin agregar
// dependencias). Si no hay ninguno, se avisa; el HTML con estilos de impresión sirve igual desde cualquier navegador.

import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CANDIDATOS_WINDOWS = [
  "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe",
  "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe",
  "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe",
  "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe",
  "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe",
];
const CANDIDATOS_MAC = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];
const CANDIDATOS_LINUX = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable"];

const expandir = (r: string) => r.replace(/%([^%]+)%/g, (_, v) => process.env[v] ?? "");

/** El navegador que genera el PDF: `$REQ_NAVEGADOR` si está, y si no el primer Edge o Chrome que se encuentre. */
export function buscarNavegador(): string | null {
  const forzado = process.env.REQ_NAVEGADOR;
  if (forzado) return existsSync(forzado) ? forzado : null;
  if (process.platform === "win32") return CANDIDATOS_WINDOWS.map(expandir).find((r) => existsSync(r)) ?? null;
  if (process.platform === "darwin") return CANDIDATOS_MAC.find((r) => existsSync(r)) ?? null;
  for (const nombre of CANDIDATOS_LINUX) {
    const ruta = Bun.which(nombre);
    if (ruta) return ruta;
  }
  return null;
}

/** Convierte un archivo HTML en PDF. Lanza un error con el motivo si no se pudo. */
export async function htmlAPdf(rutaHtml: string, rutaPdf: string): Promise<void> {
  const navegador = buscarNavegador();
  if (!navegador) {
    throw new Error(
      "no se encontró Edge ni Chrome para generar el PDF. Abre el archivo .html en un navegador e imprímelo como PDF, o define REQ_NAVEGADOR con la ruta del ejecutable",
    );
  }
  // un perfil temporal: con el perfil normal, un navegador ya abierto se queda con la orden y no imprime
  const perfil = mkdtempSync(join(tmpdir(), "req-pdf-"));
  try {
    const proc = Bun.spawn(
      [
        navegador,
        "--headless",
        "--disable-gpu",
        "--no-first-run",
        "--no-pdf-header-footer",
        `--user-data-dir=${perfil}`,
        `--print-to-pdf=${resolve(rutaPdf)}`,
        pathToFileURL(resolve(rutaHtml)).href,
      ],
      { stdout: "ignore", stderr: "pipe" },
    );
    const limite = setTimeout(() => proc.kill(), 60_000);
    const codigo = await proc.exited;
    clearTimeout(limite);
    if (!existsSync(rutaPdf) || statSync(rutaPdf).size === 0) {
      const detalle = (await new Response(proc.stderr).text()).trim().split("\n").slice(-2).join(" ");
      throw new Error(`el navegador no generó el PDF (código ${codigo})${detalle ? `: ${detalle}` : ""}`);
    }
  } finally {
    try {
      rmSync(perfil, { recursive: true, force: true });
    } catch {
      // Windows: el navegador puede tardar en soltar el perfil
    }
  }
}
