// req usuario: usuarios del visor (admin y cliente), en el workspace y fuera de git.

import { AuthStore, claveAleatoria } from "../../../workspace/auth.ts";
import * as W from "../../../workspace/workspace.ts";
import { fallar, salida, type Contexto } from "../contexto.ts";

export async function usuario(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  // Usuarios del visor (admin y cliente). Viven en <workspace>/.req/auth.db, fuera de git. La CLI no los usa: es acceso local de confianza.
  const sub = pos[1] ?? "listar";
  const auth = new AuthStore();
  try {
    const refs = (txt: unknown) =>
      String(txt ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => W.resolverProyecto(x).ref);
    const clave = () => (typeof flags.clave === "string" ? flags.clave : process.env.REQ_CLAVE);
    const lista = (us: ReturnType<AuthStore["usuarios"]>) =>
      us.map((u) => `${u.activo ? " " : "x"} ${u.nombre.padEnd(20)} ${u.rol.padEnd(8)} ${u.rol === "admin" ? "todos los proyectos" : u.proyectos.join(", ") || "(sin proyectos asignados)"}`).join("\n");
    if (sub === "listar" || sub === "list") {
      const us = auth.usuarios();
      return salida(json, us, () => (us.length ? lista(us) + "\n(x = desactivado)" : "sin usuarios: el visor funciona en modo local abierto. Crea uno con `req usuario crear NOMBRE --rol admin`"));
    }
    const nombre = pos[2];
    if (!nombre) fallar("uso: req usuario [listar | crear NOMBRE --rol admin|cliente [--proyectos a/b,c/d] [--clave …] | permitir NOMBRE cliente/proyecto | revocar NOMBRE cliente/proyecto | clave NOMBRE [--clave …] | desactivar NOMBRE | activar NOMBRE]");
    if (sub === "crear") {
      const rol = flags.rol;
      if (rol !== "admin" && rol !== "cliente") fallar("--rol debe ser admin o cliente");
      const dada = clave();
      const final = dada ?? claveAleatoria();
      const u = await auth.crearUsuario(nombre, rol, final, refs(flags.proyectos));
      return salida(json, { ...u, ...(dada ? {} : { clave: final }) }, () =>
        `Usuario ${u.nombre} (${u.rol}) creado.` +
        (dada ? "" : `\nContraseña generada (no se vuelve a mostrar): ${final}`) +
        (u.rol === "cliente" && !u.proyectos.length ? `\nAún no ve ningún proyecto: \`req usuario permitir ${u.nombre} cliente/proyecto\`` : ""),
      );
    }
    if (sub === "permitir" || sub === "revocar") {
      const [ref] = refs(pos[3]);
      if (!ref) fallar(`uso: req usuario ${sub} NOMBRE cliente/proyecto`);
      if (sub === "permitir") auth.permitir(nombre, ref);
      else auth.revocar(nombre, ref);
      return salida(json, auth.usuario(nombre), () => lista([auth.usuario(nombre)!]));
    }
    if (sub === "clave") {
      const dada = clave();
      const final = dada ?? claveAleatoria();
      await auth.cambiarClave(nombre, final);
      return salida(json, { ok: true, ...(dada ? {} : { clave: final }) }, () => `Contraseña de ${nombre} cambiada; sus sesiones abiertas se cerraron.` + (dada ? "" : `\nContraseña generada (no se vuelve a mostrar): ${final}`));
    }
    if (sub === "desactivar" || sub === "activar") {
      auth.activar(nombre, sub === "activar");
      return salida(json, auth.usuario(nombre), () => `Usuario ${nombre} ${sub === "activar" ? "activado" : "desactivado (sus sesiones se cerraron)"}.`);
    }
    fallar(`subcomando desconocido "${sub}". Usa \`req usuario\``);
  } catch (e) {
    fallar((e as Error).message);
  } finally {
    auth.close();
  }
}
