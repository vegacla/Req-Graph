import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { grafoEn } from "../src/servicios/consultas.ts";
import { Store } from "../src/datos/store.ts";
import { Proyecto } from "../src/servicios/proyecto.ts";
import * as D from "../src/dominio/propuesta.ts";
import * as P from "../src/servicios/propuestas.ts";
import { crearManejador } from "../src/interfaces/http/servidor.ts";

let dir: string;
let s: Store;

const cambio = (titulo: string) => ({
  motivo: `Reunión: ${titulo}`,
  origen: "imports/transcripciones/x.md",
  ops: [{ op: "crear", tipo: "modulo", titulo, padre: null }],
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "req-prop-"));
  mkdirSync(join(dir, "imports", "changesets"), { recursive: true });
  s = new Store(":memory:");
});

describe("propuestas", () => {
  test("crear valida y deja pendiente, sin tocar el grafo", () => {
    const r = P.crearPropuesta(s, cambio("Reportes"), "claude");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.propuesta.id).toBe("P-0001");
    expect(r.propuesta.changeset.autor).toBe("claude");
    expect(P.pendientes(s)).toHaveLength(1);
    expect(grafoEn(s).grafo.nodos.size).toBe(0);
  });

  test("una propuesta con errores no se guarda", () => {
    const r = P.crearPropuesta(s, { motivo: "x", ops: [{ op: "crear", tipo: "tarea", titulo: "Suelta", padre: null }] });
    expect(r.ok).toBe(false);
    expect(P.pendientes(s)).toHaveLength(0);
  });

  test("aplicar escribe el changeset y marca la propuesta como aplicada", () => {
    P.crearPropuesta(s, cambio("Reportes"));
    const p = P.buscarPropuesta(s, "p-1")!;
    const { resultado } = P.aprobarPropuesta(s, p, "claudio");
    expect(resultado!.ok).toBe(true);
    expect(grafoEn(s).grafo.nodos.size).toBe(1);
    expect(P.pendientes(s)).toHaveLength(0);
    const hecha = P.buscarPropuesta(s, "P-0001")!;
    expect(hecha.estado).toBe("aplicada");
    expect(hecha.resolucion).toMatchObject({ changeset: 1, por: "claudio" });
  });

  test("rechazar conserva la propuesta con su razón y los IDs no se reutilizan", () => {
    P.crearPropuesta(s, cambio("Uno"));
    P.rechazarPropuesta(s, P.buscarPropuesta(s, "1")!, "el cliente se arrepintió", null);
    const r2 = P.crearPropuesta(s, cambio("Dos"));
    expect(r2.ok && r2.propuesta.id).toBe("P-0002");
    const rech = P.procesadas(s);
    expect(rech).toHaveLength(1);
    expect(rech[0]!.estado).toBe("rechazada");
    expect(rech[0]!.resolucion?.razon).toBe("el cliente se arrepintió");
    expect(grafoEn(s).grafo.nodos.size).toBe(0);
  });

  test("detecta propuestas desactualizadas y revalida al aplicar", () => {
    P.crearPropuesta(s, { motivo: "a", ops: [{ op: "crear", id: "M-X", tipo: "modulo", titulo: "X", padre: null }] });
    const p = P.pendientes(s)[0]!;
    expect(P.desactualizada(s, p)).toBe(false);
    // otro cambio crea el mismo ID antes de aprobar
    const otra = P.crearPropuesta(s, { motivo: "b", ops: [{ op: "crear", id: "M-Y", tipo: "modulo", titulo: "Y", padre: null }] });
    expect(otra.ok).toBe(true);
    P.aprobarPropuesta(s, P.pendientes(s)[1]!, null);
    expect(P.desactualizada(s, P.pendientes(s)[0]!)).toBe(true);
    // la primera sigue siendo válida; aplicar dos veces el mismo ID falla y la deja pendiente
    P.aprobarPropuesta(s, P.pendientes(s)[0]!, null);
    const mala = P.crearPropuesta(s, { motivo: "c", ops: [{ op: "crear", id: "M-Z", tipo: "modulo", titulo: "Z", padre: null }] });
    expect(mala.ok).toBe(true);
    const z = P.pendientes(s)[0]!;
    s.escribir({ motivo: "directo", origen: null, autor: null, fecha: new Date().toISOString() }, [{ nodo: "M-Z", op: "crear", datos: { tipo: "modulo", titulo: "Z", padre: null } }]);
    const { resultado } = P.aprobarPropuesta(s, z, null);
    expect(resultado!.ok).toBe(false);
    expect(P.pendientes(s)).toHaveLength(1);
    rmSync(dir, { recursive: true, force: true });
    expect(existsSync(dir)).toBe(false);
  });
});

describe("preguntas, roles y estados", () => {
  const conPreguntas = (extra: Record<string, unknown> = {}) => ({
    motivo: "Extracción del anexo",
    origen: "imports/documentos/anexo.pdf",
    ops: [{ op: "crear", id: "R-1", tipo: "modulo", titulo: "Informes", padre: null, etiquetas: ["pendiente-confirmar"] }],
    preguntas: [
      { texto: "¿El informe 10.1 y el reporte 13.11 son el mismo?", opciones: [{ texto: "Mantener separados" }, { texto: "Fusionar" }], clienteSugerido: true, motivoCliente: "es una duda de negocio" },
      { texto: "¿Cuál es el puntaje total de la oferta?" },
      { texto: "¿Qué formato de planos soporta el BIM?" },
    ],
    ...extra,
  });
  const crear = (entrada: any, opts?: { reemplaza?: string }) => {
    const r = P.crearPropuesta(s, entrada, "claude", opts);
    if (!r.ok) throw new Error(JSON.stringify(r.resultado.errores));
    return r.propuesta;
  };

  test("valida las preguntas y asigna ids Q1, Q2…", () => {
    const p = crear(conPreguntas());
    expect(p.preguntas.map((q) => q.id)).toEqual(["Q1", "Q2", "Q3"]);
    expect(p.preguntas[0]!.opciones!.map((o) => o.id)).toEqual(["a", "b"]);
    expect(p.preguntas[1]!.libre).toBe(true); // sin opciones: texto libre
    expect(p.preguntas[0]!.libre).toBe(false);
    const mala = P.crearPropuesta(s, conPreguntas({ preguntas: [{ texto: "x", opciones: [{ texto: "una sola" }] }, { texto: "" }] }));
    expect(mala.ok).toBe(false);
    expect(P.pendientes(s)).toHaveLength(1);
  });

  test("la fase pasa de esperando-respuesta a revisar, y sin preguntas está lista", () => {
    const p = crear(conPreguntas());
    expect(D.fase(p, s.anotaciones(p.id))).toBe("esperando-respuesta");
    expect(P.responder(s, p, "Q2", { texto: "140 puntos" }, "claudio", "admin").ok).toBe(true);
    expect(D.fase(p, s.anotaciones(p.id))).toBe("revisar");
    const sin = crear({ motivo: "x", ops: [{ op: "crear", tipo: "modulo", titulo: "Y", padre: null }] });
    expect(D.fase(sin, s.anotaciones(sin.id))).toBe("lista");
  });

  test("el cliente solo responde lo que se le dirigió y su respuesta no es una decisión", () => {
    const p = crear(conPreguntas());
    expect(P.responder(s, p, "Q1", { opcion: "b" }, "hospital", "cliente").ok).toBe(false); // aún no está dirigida al cliente
    expect(P.redirigir(s, p, "Q1", "cliente", "¿lo confirman?", "claudio").ok).toBe(true);
    expect(P.responder(s, p, "Q1", { opcion: "b" }, "hospital", "cliente").ok).toBe(true);
    const v = D.vistaPreguntas(p, s.anotaciones(p.id))[0]!;
    expect(v.estado).toBe("respondida-cliente");
    expect(v.decision).toBeNull();
    expect(D.fase(p, s.anotaciones(p.id))).toBe("esperando-respuesta"); // no basta con la respuesta del cliente
    expect(P.responder(s, p, "Q1", { opcion: "b" }, "claudio", "admin").ok).toBe(true);
    expect(D.vistaPreguntas(p, s.anotaciones(p.id))[0]!.estado).toBe("decidida");
    expect(P.comentar(s, p, "Q2", "hola", "hospital", "cliente").ok).toBe(false); // no es suya
    expect(P.comentar(s, p, null, "hola", "hospital", "cliente").ok).toBe(false);
  });

  test("las opciones y el texto libre se validan", () => {
    const p = crear(conPreguntas());
    expect(P.responder(s, p, "Q1", { opcion: "z" }, null, "admin").ok).toBe(false);
    expect(P.responder(s, p, "Q1", { texto: "otra cosa" }, null, "admin").ok).toBe(false); // exige elegir opción
    expect(P.responder(s, p, "Q1", {}, null, "admin").ok).toBe(false);
    expect(P.responder(s, p, "Q9", { texto: "x" }, null, "admin").ok).toBe(false);
  });

  test("un comentario no cambia el estado ni cuenta como decisión", () => {
    const p = crear(conPreguntas());
    expect(P.comentar(s, p, "Q2", "Se refiere al puntaje de la página 8", "claudio", "admin").ok).toBe(true);
    expect(P.comentar(s, p, null, "Prioridad alta", "claudio", "admin").ok).toBe(true);
    expect(D.fase(p, s.anotaciones(p.id))).toBe("esperando-respuesta");
    const pk = P.paqueteRevision(s, p);
    expect(pk.decisiones).toHaveLength(0);
    expect(pk.comentarios).toHaveLength(2);
    expect(pk.abiertas).toHaveLength(3);
  });

  test("no se aplica con decisiones sin incorporar ni con preguntas abiertas, salvo --forzar", () => {
    const p = crear(conPreguntas());
    expect(P.aprobarPropuesta(s, p, "claudio").bloqueo).toMatch(/preguntas sin decidir/);
    P.responder(s, p, "Q2", { texto: "140" }, "claudio", "admin");
    expect(P.aprobarPropuesta(s, p, "claudio").bloqueo).toMatch(/aún no incorporó/);
    expect(grafoEn(s).grafo.nodos.size).toBe(0);
    const forzada = P.aprobarPropuesta(s, p, "claudio", { forzar: true });
    expect(forzada.resultado!.ok).toBe(true);
    expect(grafoEn(s).grafo.nodos.size).toBe(1);
  });

  test("la nueva pasada incorpora decisiones, conserva las preguntas abiertas y arrastra lo anotado", () => {
    const p1 = crear(conPreguntas());
    P.redirigir(s, p1, "Q1", "cliente", null, "claudio");
    P.responder(s, p1, "Q1", { opcion: "b" }, "hospital", "cliente");
    P.comentar(s, p1, "Q1", "Para el cliente es lo mismo", "claudio", "admin");
    P.responder(s, p1, "Q2", { texto: "140 puntos" }, "claudio", "admin"); // única decisión

    const base = { motivo: "v2", ops: [{ op: "crear", id: "R-1", tipo: "modulo", titulo: "Informes", padre: null }] };
    // faltan las preguntas abiertas: se rechaza para no perderlas
    expect(P.crearPropuesta(s, base, "claude", { reemplaza: "P-0001" }).ok).toBe(false);
    // volver a preguntar una ya decidida también se rechaza
    const repite = { ...base, preguntas: [{ id: "Q1", texto: "a" }, { id: "Q2", texto: "b" }, { id: "Q3", texto: "c" }] };
    expect(P.crearPropuesta(s, repite, "claude", { reemplaza: "P-0001" }).ok).toBe(false);
    expect(P.pendientes(s)).toHaveLength(1);

    const p2 = crear(
      {
        motivo: "Extracción del anexo (v2)",
        origen: "imports/documentos/anexo.pdf",
        ops: [{ op: "crear", id: "R-1", tipo: "modulo", titulo: "Informes", padre: null, descripcion: "Puntaje total: 140" }],
        preguntas: [
          { id: "Q1", texto: "¿El informe 10.1 y el reporte 13.11 son el mismo?", opciones: [{ texto: "Mantener separados" }, { texto: "Fusionar" }] },
          { id: "Q3", texto: "¿Qué formato de planos soporta el BIM?" },
        ],
      },
      { reemplaza: "P-0001" },
    );
    expect(p2.id).toBe("P-0002");
    expect(p2.reemplaza).toBe("P-0001");
    expect(p2.incorporadas!.map((d) => d.pregunta)).toEqual(["Q2"]);
    const viejo = P.buscarPropuesta(s, "P-0001")!;
    expect(viejo.estado).toBe("reemplazada");
    expect(viejo.resolucion?.reemplazadaPor).toBe("P-0002");
    expect(P.pendientes(s).map((x) => x.id)).toEqual(["P-0002"]);

    // Q1 sigue dirigida al cliente, con su respuesta y su comentario
    const q1 = D.vistaPreguntas(p2, s.anotaciones(p2.id)).find((x) => x.pregunta.id === "Q1")!;
    expect(q1.asignadaA).toBe("cliente");
    expect(q1.respuestasCliente).toHaveLength(1);
    expect(q1.comentarios).toHaveLength(1);
    expect(D.fase(p2, s.anotaciones(p2.id))).toBe("esperando-respuesta");

    // las decisiones incorporadas quedan enlazadas al changeset (no escritas en su motivo), y por tanto en el historial
    P.responder(s, p2, "Q1", { opcion: "a" }, "claudio", "admin");
    P.responder(s, p2, "Q3", { texto: "Revit 2015" }, "claudio", "admin");
    expect(D.fase(p2, s.anotaciones(p2.id))).toBe("revisar"); // decisiones nuevas: toca otra pasada
    const { resultado } = P.aprobarPropuesta(s, p2, "claudio", { forzar: true });
    expect(resultado!.ok).toBe(true);
    const cs = s.changeset(resultado!.changeset!)!;
    expect(cs.motivo).toBe("Extracción del anexo (v2)");
    expect(cs.propuesta).toBe("P-0002");
    const dec = s.decisionesDe(cs.id);
    expect(dec).toHaveLength(1);
    expect(dec[0]).toMatchObject({ propuesta: "P-0001", pregunta: "Q2", comentario: "140 puntos" });
    expect(s.db.query("SELECT COUNT(*) AS n FROM decisiones_incorporadas WHERE changeset = ?").get(cs.id)).toEqual({ n: 1 });
  });
});

describe("visor: anotar propuestas", () => {
  const CLIENTE = { nombre: "Ana", rol: "cliente" as const, usuario: null };
  const ADMIN = { nombre: "Claudio", rol: "admin" as const, usuario: null };
  const post = (h: (r: Request, yo?: any) => Promise<Response>, ruta: string, cuerpo: any, headers: Record<string, string> = {}) => {
    const { rol, ...resto } = cuerpo;
    return h(new Request(`http://localhost:3000/api/propuestas/${ruta}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(resto) }), rol === "cliente" ? CLIENTE : ADMIN);
  };

  test("el admin decide, el cliente solo responde lo que se le dirigió, y las anotaciones quedan en la propuesta", async () => {
    const st = new Store(join(dir, "req-graph.db"));
    P.crearPropuesta(st, {
      ...cambio("Reportes"),
      preguntas: [
        { id: "Q1", texto: "¿Formato?", opciones: [{ id: "a", texto: "PDF" }, { id: "b", texto: "Excel" }] },
        { id: "Q2", texto: "¿Cuántos usuarios?", libre: true },
      ],
    });
    const h = crearManejador(Proyecto.sobre(st));

    // el cliente no puede tocar una pregunta que no se le dirigió
    expect((await post(h, "P-0001/responder", { pregunta: "Q1", opcion: "a", rol: "cliente" })).status).toBe(400);
    // el admin la dirige al cliente y entonces sí
    expect((await post(h, "P-0001/redirigir", { pregunta: "Q1", a: "cliente", rol: "admin" })).status).toBe(200);
    expect((await post(h, "P-0001/redirigir", { pregunta: "Q1", a: "admin", rol: "cliente" })).status).toBe(403);
    expect((await post(h, "P-0001/responder", { pregunta: "Q1", opcion: "b", rol: "cliente", autor: "Ana" })).status).toBe(200);

    let props = await (await h(new Request("http://localhost:3000/api/propuestas"))).json();
    expect(props[0].preguntas[0].estado).toBe("respondida-cliente");
    expect(props[0].fase).toBe("esperando-respuesta");

    // la decisión del admin sí cuenta; una opción inválida se rechaza con un error útil
    const mala = await post(h, "P-0001/responder", { pregunta: "Q1", opcion: "z", rol: "admin" });
    expect(mala.status).toBe(400);
    expect((await mala.json()).error).toContain("Opciones");
    expect((await post(h, "P-0001/responder", { pregunta: "Q1", opcion: "b", rol: "admin", autor: "Claudio" })).status).toBe(200);
    expect((await post(h, "P-0001/comentar", { pregunta: "Q2", texto: "creo que son ~20", rol: "admin" })).status).toBe(200);

    props = await (await h(new Request("http://localhost:3000/api/propuestas"))).json();
    expect(props[0].preguntas[0].estado).toBe("decidida");
    expect(props[0].fase).toBe("revisar");
    expect((await (await h(new Request("http://localhost:3000/api/estado"))).json()).anotaciones).toBe(4);
  });

  test("rechaza otros orígenes, cuerpos que no son JSON y propuestas inexistentes", async () => {
    const st = new Store(join(dir, "req-graph.db"));
    P.crearPropuesta(st, cambio("Reportes"));
    const h = crearManejador(Proyecto.sobre(st));
    expect((await post(h, "P-0001/comentar", { texto: "hola" }, { origin: "http://malo.example" })).status).toBe(403);
    const plano = await h(new Request("http://localhost:3000/api/propuestas/P-0001/comentar", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" }));
    expect(plano.status).toBe(415);
    expect((await post(h, "P-0099/comentar", { texto: "hola" })).status).toBe(404);
    expect(st.anotaciones()).toHaveLength(0);
  });
});

describe("triage de avisos de parecido", () => {
  // dos tareas que el detector marca como parecidas a otra que ya existe en el mismo lote
  const lote = (extra: Record<string, unknown> = {}) => ({
    motivo: "Anexo",
    ops: [
      { op: "crear", tipo: "modulo", id: "M-A", titulo: "Informes", padre: null },
      { op: "crear", tipo: "tarea", id: "R-1", titulo: "Informe de equipos bajo convenio de mantenimiento", padre: "M-A" },
      { op: "crear", tipo: "tarea", id: "R-2", titulo: "Reporte de equipos bajo convenio de mantenimiento", padre: "M-A" },
    ],
    ...extra,
  });

  test("exige un veredicto para cada aviso de parecido y lo dice con los IDs pendientes", () => {
    const r = P.crearPropuesta(s, lote());
    expect(r.ok).toBe(false);
    expect(r.resultado.errores.map((e) => e.mensaje).join("\n")).toMatch(/sin clasificar[\s\S]*R-2\/R-1/);
    expect(P.pendientes(s)).toHaveLength(0);
  });

  test("valida el triage: veredicto, nota, pregunta existente e IDs que el detector sí avisó", () => {
    const t = (o: object) => P.crearPropuesta(s, lote({ triage: [{ nodo: "R-2", otro: "R-1", ...o }] }));
    const msg = (r: ReturnType<typeof t>) => r.resultado.errores.map((e) => e.mensaje).join("\n");
    expect(msg(t({ veredicto: "quizas", nota: "x" }))).toContain('"distintos" o "solape"');
    expect(msg(t({ veredicto: "distintos" }))).toContain('"nota" es obligatoria');
    expect(msg(t({ veredicto: "solape", nota: "x", pregunta: "Q9" }))).toContain("no existe");
    expect(msg(t({ veredicto: "distintos", nota: "x", pregunta: "Q1" }))).toContain('solo va con veredicto "solape"');
    const ajeno = P.crearPropuesta(s, lote({ triage: [{ nodo: "R-2", otro: "R-1", veredicto: "distintos", nota: "x" }, { nodo: "R-9", otro: "R-1", veredicto: "distintos", nota: "x" }] }));
    expect(ajeno.resultado.errores.map((e) => e.mensaje).join("\n")).toContain("el detector no avisó");
  });

  test("con triage se guarda; 'distintos' se oculta por defecto y --crudo lo muestra; 'solape' siempre se ve con su pregunta", () => {
    const r = P.crearPropuesta(s, lote({ triage: [{ nodo: "R-2", otro: "R-1", veredicto: "distintos", nota: "uno es el detalle y otro el reporte" }] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = P.buscarPropuesta(s, r.propuesta.id)!;
    const rev = P.revisar(s, p);
    expect(rev.advertencias.length).toBeGreaterThan(0);
    expect(D.vistaResultado(rev, p.triage).res.advertencias).toHaveLength(0);
    expect(D.vistaResultado(rev, p.triage).ocultos).toBe(1);
    expect(D.vistaResultado(rev, p.triage, true).res.advertencias).toHaveLength(rev.advertencias.length);
    expect(D.avisos(rev, p.triage)[0]).toMatchObject({ veredicto: "distintos", nota: "uno es el detalle y otro el reporte" });

    const q = [{ texto: "¿Son lo mismo?", opciones: [{ texto: "Sí" }, { texto: "No" }] }];
    const r2 = P.crearPropuesta(s, lote({ preguntas: q, triage: [{ nodo: "R-2", otro: "R-1", veredicto: "solape", nota: "mismo texto", pregunta: "Q1" }] }));
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    const v = D.vistaResultado(P.revisar(s, r2.propuesta), r2.propuesta.triage);
    expect(v.ocultos).toBe(0);
    expect(v.res.advertencias[0]!.mensaje).toContain("SOLAPE: mismo texto (pregunta Q1)");
  });

  test("al reemplazar se conserva el triage ya hecho, sin volver a pedirlo", () => {
    const a = P.crearPropuesta(s, lote({ triage: [{ nodo: "R-2", otro: "R-1", veredicto: "distintos", nota: "vista y reporte" }] }));
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const b = P.crearPropuesta(s, lote({ motivo: "Anexo, segunda pasada" }), undefined, { reemplaza: a.propuesta.id });
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.propuesta.triage).toEqual(a.propuesta.triage);
  });
});
