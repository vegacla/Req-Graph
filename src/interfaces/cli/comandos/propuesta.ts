// req pendiente y req propuesta: el flujo de revisión de propuestas con preguntas y decisiones.

import type { Propuesta } from "../../../dominio/propuesta.ts";
import * as PR from "../../../dominio/propuesta.ts";
import * as W from "../../../workspace/workspace.ts";
import * as F from "../formato.ts";
import { fallar, leerEntrada, salida, type Contexto } from "../contexto.ts";

export async function pendiente(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  // Cola de trabajo: qué le toca a quién, para retomar desde el estado en que quedó cada propuesta.
  const dir = ctx.dir();
  const s = ctx.abrir();
  const cola = s.pendientes().map((p) => {
    const an = s.anotaciones(p.id);
    const v = PR.vistaPreguntas(p, an);
    const f = PR.fase(p, an);
    const cuenta = {
      decididas: v.filter((x) => x.estado === "decidida").length,
      conRespuestaDelCliente: v.filter((x) => x.estado === "respondida-cliente").length,
      abiertasAdmin: v.filter((x) => x.estado === "abierta" && x.asignadaA === "admin").length,
      abiertasCliente: v.filter((x) => x.estado !== "decidida" && x.asignadaA === "cliente").length,
    };
    const siguiente =
      f === "revisar"
        ? `AGENTE: incorporar ${cuenta.decididas} decisión(es): req propuesta revisar ${p.id}`
        : f === "esperando-respuesta"
          ? `PERSONAS: quedan ${v.length} pregunta(s) sin decidir (admin ${cuenta.abiertasAdmin}, cliente ${cuenta.abiertasCliente}): req propuesta ver ${p.id}`
          : `ADMIN: aprobar o rechazar: req propuesta aplicar ${p.id}`;
    return { id: p.id, motivo: p.changeset.motivo, fase: f, ...cuenta, siguiente };
  });
  return salida(json, cola, () =>
    cola.length
      ? cola.map((c) => `${c.id}  [${c.fase}]  ${c.motivo}\n    → ${c.siguiente}`).join("\n")
      : "nada pendiente: no hay propuestas por revisar",
  );
}

export async function propuesta(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const sub = pos[1] ?? "listar";
  const dir = ctx.dir();
  const s = ctx.abrir();
  const autor = (flags.autor as string) ?? process.env.REQ_AUTOR ?? null;
  const como = (flags.como as string | undefined) ?? "admin";
  if (como !== "admin" && como !== "cliente") fallar(`--como debe ser admin o cliente (recibido "${como}")`);
  const rol = como as "admin" | "cliente";
  const buscarP = (ref: string | undefined) => {
    if (!ref) fallar(`uso: req propuesta ${sub} ID   (p. ej. P-0001)`);
    const p = s.buscarPropuesta(ref);
    if (!p) fallar(`no existe la propuesta ${ref}. Mira las pendientes con \`req propuesta\``);
    return p;
  };
  // Los avisos de parecido se muestran ya clasificados por el agente; los que descartó como "distintos" se ocultan salvo con --crudo.
  const textoResultado = (res: Parameters<typeof F.resultadoTexto>[0], p: Propuesta) => {
    const v = PR.vistaResultado(res, p.triage, !!flags.crudo);
    return F.resultadoTexto(v.res) + (v.ocultos ? `\n(${v.ocultos} aviso(s) de parecido descartados por el agente como requisitos distintos; --crudo los muestra)` : "");
  };
  const resumen = (p: Propuesta) => {
    const cs = p.changeset;
    const an = s.anotaciones(p.id);
    const rev = p.estado === "pendiente" ? s.revisar(p) : null;
    const marca =
      p.estado !== "pendiente"
        ? ` [${p.estado}${p.resolucion?.changeset ? ` → #${p.resolucion.changeset}` : ""}${p.resolucion?.reemplazadaPor ? ` por ${p.resolucion.reemplazadaPor}` : ""}]`
        : ` [${PR.fase(p, an)}]${s.desactualizada(p) ? " [el grafo cambió desde la propuesta]" : ""}`;
    return `${p.id}  ${cs.motivo.split("\n")[0]}${marca}\n    ${(cs.ops ?? []).length} ops${p.preguntas.length ? ` · ${p.preguntas.length} preguntas` : ""}${cs.origen ? ` · origen: ${cs.origen}` : ""} · ${F.fechaCorta(p.creada)}${rev && !rev.ok ? " · ya no se puede aplicar" : ""}`;
  };
  const preguntasTexto = (p: Propuesta) => {
    const v = PR.vistaPreguntas(p, s.anotaciones(p.id));
    if (!v.length) return "";
    return (
      "\nPreguntas:\n" +
      v
        .map((x) => {
          const q = x.pregunta;
          const l = [`  ${q.id} [${x.estado} · para ${x.asignadaA}]  ${q.texto}`];
          if (q.contexto) l.push(`      contexto: ${q.contexto}`);
          for (const o of q.opciones ?? []) l.push(`      ${o.id}) ${o.texto}`);
          if (q.opciones) l.push(q.libre ? "      (también admite texto libre)" : "      (elige una opción)");
          if (q.clienteSugerido) l.push(`      el agente sugiere dirigirla al cliente${q.motivoCliente ? `: ${q.motivoCliente}` : ""}`);
          for (const r of x.respuestasCliente) l.push(`      respuesta del cliente${r.autor ? ` (${r.autor})` : ""}: ${PR.textoDecision(q, r)}  ← no es una decisión`);
          if (x.decision) l.push(`      DECISIÓN${x.decision.autor ? ` (${x.decision.autor})` : ""}: ${PR.textoDecision(q, x.decision)}`);
          for (const c of x.comentarios) l.push(`      comentario (${c.autor ?? c.rol}): ${c.texto}`);
          return l.join("\n");
        })
        .join("\n") +
      "\n"
    );
  };
  const generales = (p: Propuesta) => {
    const c = s.anotaciones(p.id).filter((a) => a.tipo === "comentario" && !a.pregunta);
    return c.length ? "\nComentarios generales:\n" + c.map((a) => `  (${a.autor ?? a.rol}) ${a.texto}`).join("\n") + "\n" : "";
  };
  const falloRes = (r: { ok: boolean; error?: string }) => {
    if (!r.ok) fallar((r as { error: string }).error);
  };

  if (sub === "crear") {
    const texto = await leerEntrada(pos[2]);
    let input: any;
    try {
      input = JSON.parse(texto);
    } catch (e) {
      fallar(`propuesta crear: JSON inválido: ${(e as Error).message}`);
    }
    const r = s.crearPropuesta(input, autor ?? undefined, { reemplaza: typeof flags.reemplaza === "string" ? flags.reemplaza : undefined });
    if (!r.ok) {
      salida(json, r.resultado, () => `No se guardó la propuesta: tiene errores.\n` + F.resultadoTexto(PR.vistaResultado(r.resultado, [], true).res));
      process.exit(2);
    }
    const rel = W.relativo(dir, r.propuesta.archivo);
    const id = r.propuesta.id;
    const f = PR.fase(r.propuesta, s.anotaciones(id));
    return salida(json, { id, fase: f, archivo: rel, reemplaza: r.propuesta.reemplaza ?? null, resultado: r.resultado }, () =>
      `Propuesta ${id} guardada en ${rel} [${f}]${r.propuesta.reemplaza ? ` (reemplaza a ${r.propuesta.reemplaza})` : ""}\n` +
      textoResultado(r.resultado, r.propuesta) +
      preguntasTexto(r.propuesta) +
      `\n${f === "lista" ? `Revisa con \`req propuesta ver ${id}\`; aplica con \`req propuesta aplicar ${id}\` o descarta con \`req propuesta rechazar ${id} --razon "…"\`.` : `Quedan preguntas por resolver: \`req propuesta ver ${id}\`.`}`,
    );
  }
  if (sub === "listar" || sub === "list") {
    const pend = s.pendientes();
    const todas = flags.todas ? s.procesadas() : [];
    const lista = [...pend, ...todas];
    return salida(
      json,
      lista.map((p) => ({ id: p.id, estado: p.estado, fase: p.estado === "pendiente" ? PR.fase(p, s.anotaciones(p.id)) : null, motivo: p.changeset.motivo, origen: p.changeset.origen ?? null, ops: (p.changeset.ops ?? []).length, preguntas: p.preguntas.length, creada: p.creada, desactualizada: s.desactualizada(p), resolucion: p.resolucion ?? null })),
      () => (lista.length ? lista.map(resumen).join("\n") : "sin propuestas pendientes"),
    );
  }
  if (sub === "ver") {
    const p = buscarP(pos[2]);
    const rev = p.estado === "pendiente" ? s.revisar(p) : null;
    return salida(json, { ...p, fase: p.estado === "pendiente" ? PR.fase(p, s.anotaciones(p.id)) : null, preguntasEstado: PR.vistaPreguntas(p, s.anotaciones(p.id)), revision: rev, avisos: rev ? PR.avisos(rev, p.triage) : null }, () =>
      resumen(p) + preguntasTexto(p) + generales(p) + (rev ? "\n" + textoResultado(rev, p) : p.resolucion?.razon ? `\n    razón: ${p.resolucion.razon}` : ""),
    );
  }
  if (sub === "responder") {
    const p = buscarP(pos[2]);
    const q = pos[3];
    if (!q) fallar('uso: req propuesta responder ID Q1 [--opcion b] [--texto "…"] [--como admin|cliente]');
    const r = s.responder(p, q, { opcion: typeof flags.opcion === "string" ? flags.opcion : undefined, texto: typeof flags.texto === "string" ? flags.texto : undefined }, autor, rol);
    falloRes(r);
    return salida(json, { ok: true, tipo: rol === "admin" ? "decision" : "respuesta" }, () =>
      rol === "admin"
        ? `Decisión registrada en ${q.toUpperCase()}. Fase de ${p.id}: ${PR.fase(p, s.anotaciones(p.id))}`
        : `Respuesta del cliente registrada en ${q.toUpperCase()}. No es una decisión: el admin debe confirmarla con \`req propuesta responder ${p.id} ${q.toUpperCase()} …\``,
    );
  }
  if (sub === "comentar") {
    const p = buscarP(pos[2]);
    const tieneQ = /^q\d+$/i.test(pos[3] ?? "");
    const q = tieneQ ? pos[3]! : null;
    const texto = (tieneQ ? pos.slice(4) : pos.slice(3)).join(" ") || (typeof flags.texto === "string" ? flags.texto : "");
    const r = s.comentar(p, q, texto, autor, rol);
    falloRes(r);
    return salida(json, { ok: true }, () => `Comentario registrado${q ? ` en ${q.toUpperCase()}` : ""} (orienta al agente; no es una decisión).`);
  }
  if (sub === "redirigir") {
    const p = buscarP(pos[2]);
    if (!pos[3]) fallar('uso: req propuesta redirigir ID Q1 [--a cliente|admin] [--nota "…"]');
    const a = (flags.a as string | undefined) ?? "cliente";
    if (a !== "cliente" && a !== "admin") fallar('--a debe ser "cliente" o "admin"');
    const r = s.redirigir(p, pos[3], a, typeof flags.nota === "string" ? flags.nota : null, autor);
    falloRes(r);
    return salida(json, { ok: true, a }, () => `${pos[3]!.toUpperCase()} ahora está dirigida al ${a}.`);
  }
  if (sub === "revisar") {
    const p = buscarP(pos[2]);
    if (p.estado !== "pendiente") fallar(`la propuesta ${p.id} ya está ${p.estado}`);
    const pk = s.paqueteRevision(p);
    return salida(json, pk, () =>
      [
        `Revisión de ${pk.propuesta}  [${pk.fase}]  ${pk.motivo}`,
        pk.decisiones.length ? "\nDECISIONES por incorporar:\n" + pk.decisiones.map((d) => `  ${d.id} ${d.pregunta}\n      → ${d.decision}${d.autor ? ` (${d.autor})` : ""}`).join("\n") : "\nSin decisiones nuevas.",
        pk.comentarios.length ? "\nCOMENTARIOS (orientan; no son decisiones):\n" + pk.comentarios.map((c) => `  ${c.pregunta ?? "general"} (${c.autor ?? c.rol}): ${c.texto}`).join("\n") : "",
        pk.respuestasCliente.length ? "\nRESPUESTAS DEL CLIENTE (no son decisiones):\n" + pk.respuestasCliente.map((r) => `  ${r.id}: ${r.respuesta}`).join("\n") : "",
        pk.abiertas.length ? "\nPREGUNTAS que siguen abiertas (inclúyelas de nuevo):\n" + pk.abiertas.map((q) => `  ${q.id} [${q.estado} · para ${q.asignadaA}] ${q.texto}`).join("\n") : "",
        `\n${pk.siguientePaso}`,
        "(con --json obtienes el changeset original completo)",
      ].filter(Boolean).join("\n"),
    );
  }
  if (sub === "aplicar") {
    const p = buscarP(pos[2]);
    if (p.estado !== "pendiente") fallar(`la propuesta ${p.id} ya está ${p.estado}`);
    const { resultado, bloqueo } = s.aprobarPropuesta(p, autor, { forzar: !!flags.forzar });
    if (bloqueo) fallar(bloqueo);
    const res = resultado!;
    salida(json, res, () =>
      F.resultadoTexto(res) + (res.ok ? `\nPropuesta ${p.id} aplicada como changeset #${res.changeset}` : `\nLa propuesta ${p.id} sigue pendiente: corrígela o recházala.`),
    );
    if (!res.ok) process.exit(2);
    return;
  }
  if (sub === "rechazar") {
    const p = buscarP(pos[2]);
    if (p.estado !== "pendiente") fallar(`la propuesta ${p.id} ya está ${p.estado}`);
    const razon = flags.razon as string;
    if (!razon || razon === "true") fallar('uso: req propuesta rechazar ID --razon "por qué se descarta"');
    s.rechazarPropuesta(p, razon, autor);
    return salida(json, { id: p.id, estado: "rechazada", razon }, () => `Propuesta ${p.id} rechazada (se conserva en la base, con su razón)`);
  }
  fallar("uso: req propuesta [listar [--todas] | crear ARCHIVO|- [--reemplaza ID] | ver ID | responder ID Q | comentar ID [Q] texto | redirigir ID Q | revisar ID | aplicar ID [--forzar] | rechazar ID --razon …]");
}
