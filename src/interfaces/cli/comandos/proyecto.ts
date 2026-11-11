// req init y req proyecto: crear, listar y elegir proyectos del workspace.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { resumenProyecto } from "../../../servicios/resumen.ts";
import { Proyecto } from "../../../servicios/proyecto.ts";
import * as W from "../../../workspace/workspace.ts";
import { fallar, salida, type Contexto } from "../contexto.ts";

export async function init(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const p = typeof flags.db === "string" ? resolve(flags.db) : process.env.REQ_DB ? resolve(process.env.REQ_DB) : resolve(W.NOMBRE_DB);
  const existia = existsSync(p);
  Proyecto.abrir(p).close();
  console.log(existia ? `ya existía ${p}` : `creado ${p}`);
  return;
}

export async function proyecto(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const sub = pos[1] ?? "listar";
  try {
    if (sub === "crear") {
      const ref = pos[2];
      if (!ref) fallar('uso: req proyecto crear cliente/proyecto [--nombre "…"] [--cliente "…"] [--desc "…"]');
      const { info, nuevo } = W.crearProyecto(ref, {
        nombre: flags.nombre as string | undefined,
        cliente: flags.cliente as string | undefined,
        descripcion: flags.desc as string | undefined,
      });
      Proyecto.abrir(info.db).close();
      if (!W.proyectoActivo()) W.fijarActivo(info.ref);
      return salida(json, { ...info, nuevo }, () =>
        `${nuevo ? "creado" : "ya existía"} ${info.ref}  (${info.dir})${W.proyectoActivo() === info.ref ? "\nproyecto activo: " + info.ref : ""}`,
      );
    }
    if (sub === "usar") {
      const ref = pos[2];
      if (!ref) fallar("uso: req proyecto usar cliente/proyecto");
      const info = W.resolverProyecto(ref);
      W.fijarActivo(info.ref);
      return salida(json, info, () => `proyecto activo: ${info.ref}`);
    }
    if (sub === "info") {
      const info = pos[2] ? W.resolverProyecto(pos[2]) : (() => {
        const a = W.proyectoActivo();
        if (!a) fallar("no hay proyecto activo");
        return W.infoProyecto(a)!;
      })();
      const r = resumenProyecto(info);
      return salida(json, r, () =>
        [`${r.ref}  ${r.nombre}  (cliente: ${r.clienteNombre})`, r.dir, `${r.modulos} módulos · ${r.tareas} tareas · ${r.eliminados} eliminados · ${r.changesets} changesets`].join("\n"),
      );
    }
    if (sub === "listar" || sub === "list") {
      const activo = W.proyectoActivo();
      const rs = W.listarProyectos().map(resumenProyecto);
      return salida(json, { workspace: W.home(), activo, proyectos: rs }, () =>
        rs.length
          ? rs
              .map((r) => `${r.ref === activo ? "*" : " "} ${r.ref.padEnd(28)} ${String(r.modulos).padStart(3)} mód · ${String(r.tareas).padStart(3)} tareas · ${String(r.changesets).padStart(3)} cs   ${r.nombre}`)
              .join("\n") + `\n(workspace: ${W.home()}; * = activo)`
          : `sin proyectos en ${W.home()}. Crea uno con \`req proyecto crear cliente/proyecto\``,
      );
    }
  } catch (e) {
    fallar((e as Error).message);
  }
  fallar("uso: req proyecto [listar | crear cliente/proyecto | usar cliente/proyecto | info [cliente/proyecto]]");
}
