// Red de seguridad del refactor del backend: ejecuta la CLI real y la API HTTP sobre un workspace temporal y compara
// todo lo que se ve desde afuera con `test/golden/caracterizacion.json`.
//
// Solo usa superficies estables (el binario `req` y las rutas HTTP), no importa módulos de src/, así que sobrevive a
// mover código entre archivos. Si un cambio altera la salida A PROPÓSITO, regenera el archivo con:
//   UPDATE_GOLDEN=1 bun test test/caracterizacion.test.ts
// y revisa el diff del golden antes de commitearlo.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RAIZ_REPO = join(import.meta.dir, "..");
const GOLDEN = join(import.meta.dir, "golden", "caracterizacion.json");
const ACTUALIZAR = process.env.UPDATE_GOLDEN === "1";

let tmp: string;
let env: Record<string, string>;
const obtenido: Record<string, string> = {};

/** Quita lo que cambia entre ejecuciones: fechas, horas y la carpeta temporal. */
function normalizar(s: string): string {
  let t = s;
  for (const v of [tmp, tmp.replaceAll("\\", "/"), tmp.replaceAll("\\", "\\\\")]) t = t.split(v).join("<tmp>");
  return t
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, "<iso>")
    .replace(/\d{1,2} \w{3,4} \d{4}, \d{1,2}:\d{2}/g, "<fecha-hora>")
    .replace(/\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/g, "<fecha-hora>")
    .replace(/\d{4}-\d{2}-\d{2}/g, "<dia>")
    .replace(/\r\n/g, "\n");
}

/** Ejecuta `req` y guarda su salida (stdout + stderr + código) bajo `clave`. */
function req(clave: string, args: string[]): string {
  const r = Bun.spawnSync([process.execPath, join(RAIZ_REPO, "src", "cli.ts"), ...args], { cwd: tmp, env });
  const salida = `${r.stdout.toString()}${r.stderr.toString() ? `\n[stderr]\n${r.stderr.toString()}` : ""}\n[código ${r.exitCode}]`;
  obtenido[clave] = normalizar(salida);
  return r.stdout.toString();
}

const escribir = (nombre: string, datos: unknown) => {
  const ruta = join(tmp, nombre);
  writeFileSync(ruta, typeof datos === "string" ? datos : JSON.stringify(datos, null, 2));
  return ruta;
};

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "req-car-"));
  mkdirSync(join(tmp, "dist"));
  writeFileSync(join(tmp, "dist", "index.html"), "<!doctype html><title>visor</title>");
  env = {
    ...(process.env as Record<string, string>),
    REQ_HOME: join(tmp, "ws"),
    REQ_AUTH: join(tmp, "auth.db"),
    REQ_WEB_DIST: join(tmp, "dist"),
    REQ_AUTOR: "tester",
  };
  delete env.REQ_DB;
  delete env.REQ_PROYECTO;
});

afterAll(() => {
  if (ACTUALIZAR) {
    mkdirSync(join(import.meta.dir, "golden"), { recursive: true });
    writeFileSync(GOLDEN, JSON.stringify(obtenido, null, 2) + "\n");
  }
  try {
    rmSync(tmp, { recursive: true, force: true });
  } catch {
    // Windows: la base puede seguir abierta un instante
  }
});

describe("caracterización de la CLI y la API", () => {
  test("proyecto, kickoff y seguimiento con baseline", () => {
    req("proyecto crear", ["proyecto", "crear", "acme/tienda", "--nombre", "Tienda", "--cliente", "ACME SpA"]);
    req("proyecto listar", ["proyecto"]);
    req("apply kickoff dry-run", ["apply", join(RAIZ_REPO, "examples", "01-kickoff.json"), "-p", "acme/tienda", "--dry-run"]);
    req("apply kickoff", ["apply", join(RAIZ_REPO, "examples", "01-kickoff.json"), "-p", "acme/tienda"]);
    req("baseline crear", ["baseline", "crear", "alcance-v1", "--desc", "firmado", "-p", "acme/tienda"]);
    req("apply seguimiento", ["apply", join(RAIZ_REPO, "examples", "02-reunion-seguimiento.json"), "-p", "acme/tienda"]);
    req("apply sin motivo", ["apply", '{"ops":[]}', "-p", "acme/tienda"]);
    req("apply padre inexistente", ["apply", '{"motivo":"x","ops":[{"op":"crear","tipo":"tarea","padre":"M-NADA","titulo":"X"}]}', "-p", "acme/tienda"]);
    expect(Object.keys(obtenido).length).toBeGreaterThan(5);
  });

  test("consultas: árbol, detalle, historial, búsqueda, diff, log y baselines", () => {
    const p = ["-p", "acme/tienda"];
    req("tree", ["tree", ...p]);
    req("tree depth 1", ["tree", "--depth", "1", ...p]);
    req("tree deleted", ["tree", "--deleted", ...p]);
    req("tree since", ["tree", "--since", "alcance-v1", ...p]);
    req("tree at baseline", ["tree", "--at", "alcance-v1", ...p]);
    req("show", ["show", "T-0005", ...p]);
    req("show eliminado", ["show", "T-0007", ...p]);
    req("show inexistente", ["show", "T-9999", ...p]);
    req("history", ["history", "T-0005", ...p]);
    req("history eliminado", ["history", "T-0007", ...p]);
    req("search", ["search", "pago", ...p]);
    req("search sin tildes", ["search", "catalogo", "--deleted", ...p]);
    req("diff", ["diff", "alcance-v1", ...p]);
    req("log", ["log", ...p]);
    req("baseline listar", ["baseline", ...p]);
    req("tree json", ["tree", "--json", ...p]);
    req("diff json", ["diff", "alcance-v1", "--json", ...p]);
    req("history json", ["history", "T-0005", "--json", ...p]);
    expect(obtenido["tree"]).toContain("M-0001");
  });

  test("flujo de propuestas: crear, preguntar, decidir, reemplazar y aplicar", () => {
    const p = ["-p", "acme/tienda"];
    const v1 = escribir("p1.json", {
      motivo: "Reunión 10-nov: el cliente quiere cotizar envíos",
      origen: "imports/transcripciones/10-nov.md",
      ops: [
        { op: "crear", id: "M-ENVIOS", tipo: "modulo", titulo: "Envíos", padre: null },
        { op: "crear", id: "T-COTIZAR", tipo: "tarea", titulo: "Cotizar envío por comuna", padre: "M-ENVIOS", etiquetas: ["pendiente-confirmar"] },
      ],
      preguntas: [
        {
          texto: "¿La cotización usa tarifa fija o la del courier?",
          refs: ["T-COTIZAR"],
          opciones: [{ texto: "Tarifa fija" }, { texto: "Tarifa del courier" }],
          clienteSugerido: true,
          motivoCliente: "Es cómo opera su logística",
        },
      ],
    });
    req("propuesta crear", ["propuesta", "crear", v1, ...p]);
    req("pendiente 1", ["pendiente", ...p]);
    req("propuesta listar", ["propuesta", ...p]);
    req("propuesta ver", ["propuesta", "ver", "P-0001", ...p]);
    req("propuesta aplicar bloqueada", ["propuesta", "aplicar", "P-0001", ...p]);
    req("propuesta redirigir", ["propuesta", "redirigir", "P-0001", "Q1", "--a", "cliente", ...p]);
    req("propuesta responder cliente", ["propuesta", "responder", "P-0001", "Q1", "--opcion", "a", "--como", "cliente", ...p]);
    req("pendiente 2", ["pendiente", ...p]);
    req("propuesta comentar", ["propuesta", "comentar", "P-0001", "Q1", "Mejor la del courier", ...p]);
    req("propuesta responder admin", ["propuesta", "responder", "P-0001", "Q1", "--opcion", "b", "--texto", "Usar el courier", "--como", "admin", "--autor", "ana", ...p]);
    req("pendiente 3", ["pendiente", ...p]);
    req("propuesta revisar", ["propuesta", "revisar", "P-0001", ...p]);
    req("propuesta aplicar sin incorporar", ["propuesta", "aplicar", "P-0001", ...p]);

    const v2 = escribir("p2.json", {
      motivo: "Reunión 10-nov: el cliente quiere cotizar envíos (2.ª pasada)",
      origen: "imports/transcripciones/10-nov.md",
      ops: [
        { op: "crear", id: "M-ENVIOS", tipo: "modulo", titulo: "Envíos", padre: null },
        { op: "crear", id: "T-COTIZAR", tipo: "tarea", titulo: "Cotizar envío por comuna con la tarifa del courier", padre: "M-ENVIOS" },
      ],
    });
    req("propuesta crear reemplaza", ["propuesta", "crear", v2, "--reemplaza", "P-0001", ...p]);
    req("propuesta listar todas", ["propuesta", "--todas", ...p]);
    req("propuesta aplicar", ["propuesta", "aplicar", "P-0002", ...p]);
    req("pendiente final", ["pendiente", ...p]);
    req("history cotizar", ["history", "T-COTIZAR", ...p]);
    req("log final", ["log", ...p]);
    req("propuesta rechazar inexistente", ["propuesta", "rechazar", "P-0099", "--razon", "x", ...p]);
    expect(obtenido["propuesta aplicar"]).toContain("aplicada");
  });

  test("importar y exportar", () => {
    const p = ["-p", "acme/tienda"];
    const nota = escribir("notas.md", "# Notas\nEl cliente pidió envíos.\n");
    req("importar", ["importar", nota, ...p]);
    req("importar con tipo", ["importar", nota, "--tipo", "correo", "--nombre", "correo-cliente.md", ...p]);
    req("exportar informe", ["exportar", "informe", "--desde", "alcance-v1", ...p]);
    req("exportar spec", ["exportar", "spec", ...p]);
    req("exportar csv", ["exportar", "csv", "--deleted", ...p]);
    const dir = join(tmp, "ws", "clientes", "acme", "tienda", "exports");
    for (const [clave, sub] of [["informe", "informes"], ["spec", "specs"], ["csv", "csv"]] as const) {
      const carpeta = join(dir, sub);
      const archivo = existsSync(carpeta) ? Bun.spawnSync(["ls", carpeta]).stdout.toString().trim().split("\n")[0] : "";
      if (archivo) obtenido[`contenido ${clave}`] = normalizar(readFileSync(join(carpeta, archivo), "utf8"));
    }
    expect(Object.keys(obtenido)).toContain("contenido spec");
  });

  test("API HTTP del visor", async () => {
    // el manejador se carga en este proceso, con las mismas variables de entorno que usó la CLI
    for (const k of ["REQ_HOME", "REQ_AUTH", "REQ_WEB_DIST"]) process.env[k] = env[k]!;
    const { crearManejadorWorkspace } = await import("../src/interfaces/http/servidor.ts");
    const manejador = crearManejadorWorkspace();
    const get = async (clave: string, ruta: string) => {
      const r = await manejador(new Request(`http://localhost:3000${ruta}`));
      const cuerpo = (r.headers.get("content-type") ?? "").includes("json") ? JSON.stringify(await r.json(), null, 2) : "<no json>";
      obtenido[`GET ${clave}`] = normalizar(`${r.status}\n${cuerpo}`);
    };
    await get("proyectos", "/api/proyectos");
    await get("estado", "/p/acme/tienda/api/estado");
    await get("grafo", "/p/acme/tienda/api/grafo");
    await get("grafo at", "/p/acme/tienda/api/grafo?at=alcance-v1");
    await get("grafo since", "/p/acme/tienda/api/grafo?since=alcance-v1");
    await get("propuestas", "/p/acme/tienda/api/propuestas");
    await get("historial", "/p/acme/tienda/api/nodo/T-0005/historial");
    await get("historial eliminado", "/p/acme/tienda/api/nodo/T-0007/historial");
    await get("buscar", "/p/acme/tienda/api/buscar?q=pago");
    await get("buscar eliminados", "/p/acme/tienda/api/buscar?q=boleta&deleted=1");
    await get("proyecto inexistente", "/p/acme/nada/api/estado");
    await get("ruta inexistente", "/p/acme/tienda/api/otra");

    const post = async (clave: string, ruta: string, cuerpo: unknown) => {
      const r = await manejador(
        new Request(`http://localhost:3000${ruta}`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000" },
          body: JSON.stringify(cuerpo),
        }),
      );
      obtenido[`POST ${clave}`] = normalizar(`${r.status}\n${JSON.stringify(await r.json(), null, 2)}`);
    };
    await post("responder en propuesta inexistente", "/p/acme/tienda/api/propuestas/P-0099/responder", { pregunta: "Q1", texto: "x" });
    expect(Object.keys(obtenido).filter((k) => k.startsWith("GET ")).length).toBeGreaterThan(8);
  });

  test("lo observado coincide con el golden", () => {
    if (ACTUALIZAR) return; // afterAll lo escribe
    expect(existsSync(GOLDEN)).toBe(true);
    const esperado = JSON.parse(readFileSync(GOLDEN, "utf8")) as Record<string, string>;
    expect(Object.keys(obtenido).sort()).toEqual(Object.keys(esperado).sort());
    for (const clave of Object.keys(esperado)) {
      if (obtenido[clave] !== esperado[clave]) {
        // el mensaje nombra la salida que cambió, para no tener que buscarla en un diff enorme
        expect({ clave, salida: obtenido[clave] }).toEqual({ clave, salida: esperado[clave] });
      }
    }
  });
});
