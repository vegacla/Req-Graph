import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resumenAtributos } from "../src/dominio/atributos.ts";
import { Grafo } from "../src/dominio/grafo.ts";
import { enlazarRefs, indiceRefs } from "../src/dominio/refs.ts";
import { documentoHtml, enLinea, markdownAHtml } from "../src/plantillas/markdown.ts";
import { renderizar } from "../src/plantillas/motor.ts";
import { buscarNavegador, htmlAPdf } from "../src/plantillas/pdf.ts";
import { leerPlantilla, NOMBRES_PLANTILLA } from "../src/plantillas/render.ts";

describe("motor de plantillas", () => {
  test("valores, rutas con punto, claves ausentes y el elemento actual", () => {
    expect(renderizar("Hola {{a.b}}!", { a: { b: "mundo" } })).toBe("Hola mundo!");
    expect(renderizar("[{{x}}][{{y}}][{{n}}]", { x: null, n: 0 })).toBe("[][][0]");
    expect(renderizar("{{#l}}<{{.}}>{{/l}}", { l: ["a", "b"] })).toBe("<a><b>");
  });

  test("secciones: listas, objetos, falso y vacío, y las invertidas", () => {
    expect(renderizar("{{#l}}{{n}},{{/l}}", { l: [{ n: 1 }, { n: 2 }] })).toBe("1,2,");
    expect(renderizar("{{#o}}{{n}}{{/o}}", { o: { n: 7 } })).toBe("7");
    expect(renderizar("{{#v}}sí{{/v}}{{^v}}no{{/v}}", { v: false })).toBe("no");
    expect(renderizar("{{#v}}sí{{/v}}{{^v}}no{{/v}}", { v: [] })).toBe("no");
    expect(renderizar("{{#v}}sí{{/v}}{{^v}}no{{/v}}", { v: "x" })).toBe("sí");
  });

  test("un valor se busca en el elemento y, si no está, en el que lo contiene", () => {
    expect(renderizar("{{#l}}{{t}}-{{n}} {{/l}}", { t: "T", l: [{ n: 1 }, { n: 2 }] })).toBe("T-1 T-2 ");
    expect(renderizar("{{#o}}{{id}}{{/o}}", { id: "fuera", o: { id: "dentro" } })).toBe("dentro"); // el interior gana
  });

  test("las líneas con solo una etiqueta de sección o comentario desaparecen", () => {
    const t = "inicio\n{{#l}}\n- {{.}}\n{{/l}}\n{{! nota }}\nfin\n";
    expect(renderizar(t, { l: ["a", "b"] })).toBe("inicio\n- a\n- b\nfin\n");
    expect(renderizar("a\n{{^l}}\nvacío\n{{/l}}\nb\n", { l: [] })).toBe("a\nvacío\nb\n");
  });

  test("errores claros: cierre sin apertura y sección sin cerrar", () => {
    expect(() => renderizar("a {{/x}}", {})).toThrow(/cierre \{\{\/x\}\}/);
    expect(() => renderizar("{{#x}} a", {})).toThrow(/no se cierra/);
  });
});

describe("Markdown a HTML", () => {
  test("títulos, párrafos y formato en línea", () => {
    const h = markdownAHtml("# Título\n\nUn **texto** con _énfasis_, `código` y ~~tachado~~.\nsigue aquí.");
    expect(h).toContain("<h1>Título</h1>");
    expect(h).toContain("<p>Un <strong>texto</strong> con <em>énfasis</em>, <code>código</code> y <del>tachado</del>. sigue aquí.</p>");
  });

  test("listas con sublistas y listas numeradas", () => {
    expect(markdownAHtml("- a\n  - b\n- c")).toBe("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
    expect(markdownAHtml("1. uno\n2. dos")).toBe("<ol><li>uno</li><li>dos</li></ol>");
  });

  test("tablas con alineación", () => {
    const h = markdownAHtml("| A | B |\n| ---: | :--- |\n| 1 | 2 |");
    expect(h).toContain('<th style="text-align:right">A</th>');
    expect(h).toContain('<td style="text-align:left">2</td>');
  });

  test("bloques de código, citas, línea horizontal y enlaces", () => {
    expect(markdownAHtml("```\n<b>x</b>\n```")).toBe("<pre><code>&lt;b&gt;x&lt;/b&gt;</code></pre>");
    expect(markdownAHtml("> cita")).toContain("<blockquote><p>cita</p></blockquote>");
    expect(markdownAHtml("---")).toBe("<hr>");
    expect(enLinea("[doc](https://x.cl/a)")).toBe('<a href="https://x.cl/a">doc</a>');
  });

  test("escapa el HTML: el contenido no puede inyectar etiquetas", () => {
    expect(enLinea('<script>alert(1)</script> & "x"')).toBe("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;");
    expect(documentoHtml("# <i>t</i>", "<t>")).toContain("<title>&lt;t&gt;</title>");
  });

  test("el documento lleva estilos de impresión y es HTML completo", () => {
    const d = documentoHtml("# Hola", "Hola");
    expect(d).toStartWith("<!doctype html>");
    expect(d).toContain("@page");
    expect(d).toContain("<h1>Hola</h1>");
  });
});

describe("plantillas incluidas", () => {
  test("existen todas", () => {
    for (const n of NOMBRES_PLANTILLA) expect(leerPlantilla(n, []).texto.length).toBeGreaterThan(20);
  });

  test("la del proyecto gana a la incluida, y se puede pasar un archivo", () => {
    const dir = mkdtempSync(join(tmpdir(), "req-plt-"));
    try {
      writeFileSync(join(dir, "informe-cambios.md"), "# propio");
      expect(leerPlantilla("informe-cambios", [dir]).texto).toBe("# propio");
      writeFileSync(join(dir, "otra.md"), "# archivo");
      expect(leerPlantilla(join(dir, "otra.md"), []).texto).toBe("# archivo");
      expect(() => leerPlantilla("no-existe", [dir])).toThrow(/no existe la plantilla/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("totales de atributos", () => {
  test("suma los numéricos y cuenta los valores de los demás, solo de nodos vivos", () => {
    const g = new Grafo();
    const f = "2026-11-01T00:00:00.000Z";
    const crear = (nodo: string, datos: object) => g.aplicar({ nodo, op: "crear", datos: { tipo: "tarea", titulo: nodo, padre: null, ...datos }, fecha: f, changeset: 1 });
    crear("A", { atributos: { puntaje: 10, clasificacion: "indispensable" } });
    crear("B", { atributos: { puntaje: 5, clasificacion: "deseable" } });
    crear("C", { atributos: { puntaje: 5, clasificacion: "deseable" } });
    crear("D", { atributos: { puntaje: 100, clasificacion: "deseable" } });
    g.aplicar({ nodo: "D", op: "eliminar", datos: {}, fecha: f, changeset: 2 });
    const r = resumenAtributos(g);
    expect(r.totales).toEqual([{ clave: "puntaje", nodos: 3, suma: 20 }]);
    expect(r.distribucion).toEqual([{ clave: "clasificacion", valores: [{ valor: "deseable", cantidad: 2 }, { valor: "indispensable", cantidad: 1 }] }]);
  });
});

describe("PDF", () => {
  test("sin navegador, el error dice qué hacer", async () => {
    const antes = process.env.REQ_NAVEGADOR;
    process.env.REQ_NAVEGADOR = join(tmpdir(), "no-existe-navegador");
    try {
      expect(buscarNavegador()).toBeNull();
      await expect(htmlAPdf("a.html", "a.pdf")).rejects.toThrow(/REQ_NAVEGADOR/);
    } finally {
      if (antes === undefined) delete process.env.REQ_NAVEGADOR;
      else process.env.REQ_NAVEGADOR = antes;
    }
  });

  // Con un Edge o Chrome instalado se genera un PDF de verdad; sin él, la prueba no aplica.
  test.skipIf(!buscarNavegador())("con Edge o Chrome genera un PDF válido", async () => {
    const dir = mkdtempSync(join(tmpdir(), "req-pdf-test-"));
    try {
      const html = join(dir, "a.html");
      const pdf = join(dir, "a.pdf");
      writeFileSync(html, documentoHtml("# Informe\n\n- uno\n- dos", "Informe"));
      await htmlAPdf(html, pdf);
      expect(existsSync(pdf)).toBe(true);
      expect(readFileSync(pdf).subarray(0, 5).toString()).toBe("%PDF-");
    } finally {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows
      }
    }
  });
});

describe("enlaces a partes de un archivo", () => {
  const g = () => {
    const g = new Grafo();
    const f = "2026-11-01T00:00:00.000Z";
    g.aplicar({ nodo: "R-1", op: "crear", datos: { tipo: "tarea", titulo: "Informe de gastos", padre: null, fuentes: [{ fuente: 1, ref: "13.20", cita: 'Reporte "del" gasto.\nConfigurable.' }] }, fecha: f, changeset: 1 });
    return g;
  };
  const indice = () => indiceRefs(g(), () => "anexo.pdf");

  test("cada referencia conocida se vuelve un enlace con el texto original en el título", () => {
    expect(enlazarRefs("Es el mismo que el 13.20 y el 99.9.", indice())).toBe("Es el mismo que el [13.20](#ref-13.20 \"Reporte 'del' gasto. Configurable. (anexo.pdf)\") y el 99.9.");
    expect(enlazarRefs("sin nada", indice())).toBe("sin nada");
    expect(enlazarRefs("13.20", new Map())).toBe("13.20");
  });

  test("el Markdown a HTML conserva el título del enlace y escapa lo peligroso", () => {
    const md = enlazarRefs("Ver 13.20.", indice());
    expect(markdownAHtml(md)).toContain('<a href="#ref-13.20" title="Reporte &#39;del&#39; gasto. Configurable. (anexo.pdf)">13.20</a>'.replace("&#39;", "'").replace("&#39;", "'"));
    expect(enLinea('[x](#a "<b>")')).toBe('<a href="#a" title="&lt;b&gt;">x</a>');
  });
});
