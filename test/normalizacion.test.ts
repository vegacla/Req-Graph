import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { leerCMap } from "../src/normalizacion/pdf/fuentes.ts";
import { Cad, leerValor, Nom, Ref } from "../src/normalizacion/pdf/sintaxis.ts";
import { esNormalizable, HERRAMIENTA, normalizar } from "../src/normalizacion/index.ts";
import { Proyecto } from "../src/servicios/proyecto.ts";
import * as W from "../src/workspace/workspace.ts";

// ---------------------------------------------------------------- un PDF sintético

interface Texto {
  x: number;
  y: number;
  s: string;
  negrita?: boolean;
  artefacto?: boolean;
}
interface PaginaPdf {
  textos: Texto[];
  /** Rellenos finos (bordes): x, y, ancho, alto. */
  rects?: [number, number, number, number][];
}

const escapar = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);

function crearPdf(paginas: PaginaPdf[], opts: { cifrado?: boolean } = {}): Buffer {
  const objetos: string[] = [];
  const nuevo = (cuerpo: string) => objetos.push(cuerpo);
  const widths = Array.from({ length: 95 }, () => 500).join(" ");
  // 1 catálogo, 2 páginas, 3 y 4 fuentes, luego (página, contenido) por cada página
  nuevo("<< /Type /Catalog /Pages 2 0 R >>");
  nuevo(`<< /Type /Pages /Kids [${paginas.map((_, i) => `${5 + 2 * i} 0 R`).join(" ")}] /Count ${paginas.length} >>`);
  nuevo(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 126 /Widths [${widths}] >>`);
  nuevo(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 126 /Widths [${widths}] >>`);
  const partes: Buffer[] = [];
  paginas.forEach((p, i) => {
    nuevo(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 800] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`);
    const c: string[] = [];
    for (const [x, y, w, h] of p.rects ?? []) c.push(`${x} ${y} ${w} ${h} re f`);
    for (const t of p.textos) {
      const linea = `BT /${t.negrita ? "F2" : "F1"} 10 Tf 1 0 0 1 ${t.x} ${t.y} Tm (${escapar(t.s)}) Tj ET`;
      c.push(t.artefacto ? `/Artifact BMC ${linea} EMC` : linea);
    }
    partes.push(deflateSync(Buffer.from(c.join("\n"), "latin1")));
    nuevo("STREAM");
  });
  let salida = Buffer.from("%PDF-1.7\n", "latin1");
  let k = 0;
  objetos.forEach((o, n) => {
    if (o === "STREAM") {
      const datos = partes[k++]!;
      salida = Buffer.concat([salida, Buffer.from(`${n + 1} 0 obj\n<< /Length ${datos.length} /Filter /FlateDecode >>\nstream\n`, "latin1"), datos, Buffer.from("\nendstream\nendobj\n", "latin1")]);
    } else salida = Buffer.concat([salida, Buffer.from(`${n + 1} 0 obj\n${o}\nendobj\n`, "latin1")]);
  });
  return Buffer.concat([salida, Buffer.from(`trailer\n<< /Root 1 0 R ${opts.cifrado ? "/Encrypt 9 0 R " : ""}>>\n%%EOF\n`, "latin1")]);
}

const lineasDe = (md: string) => md.trimEnd().split("\n");

// ---------------------------------------------------------------- sintaxis y mapas de caracteres

describe("sintaxis de PDF", () => {
  test("valores: nombres, números, cadenas, listas, diccionarios y referencias", () => {
    const [v] = leerValor("<< /A 12 /B [1 2.5 -3] /C (a\\(b\\)\\101) /D <4142> /E 7 0 R /F /Nom#20x >>", 0);
    const d = v as Map<string, unknown>;
    expect(d.get("A")).toBe(12);
    expect(d.get("B")).toEqual([1, 2.5, -3]);
    expect((d.get("C") as Cad).b).toBe("a(b)A");
    expect((d.get("D") as Cad).b).toBe("AB");
    expect((d.get("E") as Ref).num).toBe(7);
    expect((d.get("F") as Nom).n).toBe("Nom x");
  });
});

describe("mapa de caracteres (ToUnicode)", () => {
  test("bfchar, bfrange en rango y en lista, y el tamaño del código", () => {
    const { mapa, bytes } = leerCMap(`
      1 begincodespacerange <0000> <FFFF> endcodespacerange
      2 beginbfchar <0003> <0020> <0044> <00E1> endbfchar
      2 beginbfrange <0010> <0012> <0041> <0020> <0021> [<0061> <0062>] endbfrange`);
    expect(bytes).toBe(2);
    expect(mapa.get(3)).toBe(" ");
    expect(mapa.get(0x44)).toBe("á");
    expect([0x10, 0x11, 0x12].map((c) => mapa.get(c))).toEqual(["A", "B", "C"]);
    expect([0x20, 0x21].map((c) => mapa.get(c))).toEqual(["a", "b"]);
  });
});

// ---------------------------------------------------------------- PDF

describe("PDF: párrafos, negritas y no-contenido", () => {
  test("las líneas seguidas forman un párrafo; un hueco grande, otro; una línea en negrita va aparte", () => {
    const md = normalizar(
      crearPdf([
        {
          textos: [
            { x: 50, y: 760, s: "TITULO DEL DOCUMENTO", negrita: true },
            { x: 50, y: 720, s: "El software debe permitir" },
            { x: 50, y: 708, s: "la integración con sistemas." },
            { x: 50, y: 660, s: "Un segundo párrafo aparte." },
          ],
        },
      ]),
      "a.pdf",
    ).markdown;
    expect(lineasDe(md)).toEqual(["**TITULO DEL DOCUMENTO**", "", "El software debe permitir la integración con sistemas.", "", "Un segundo párrafo aparte."]);
  });

  test("lo que el documento marca como artefacto (pie de página) no es contenido", () => {
    const r = normalizar(
      crearPdf([{ textos: [{ x: 50, y: 700, s: "Texto real" }, { x: 250, y: 30, s: "Página 1", artefacto: true }] }]),
      "a.pdf",
    );
    expect(r.markdown).toBe("Texto real\n");
  });

  test("devuelve en qué líneas está cada página y la herramienta", () => {
    const r = normalizar(crearPdf([{ textos: [{ x: 50, y: 700, s: "Uno" }] }, { textos: [{ x: 50, y: 700, s: "Dos" }] }]), "a.pdf");
    expect(r.paginas).toEqual([{ numero: 1, desde: 1, hasta: 1 }, { numero: 2, desde: 3, hasta: 3 }]);
    expect(r.herramienta).toBe(HERRAMIENTA);
    expect(r.formato).toBe("pdf");
  });
});

describe("PDF: tablas", () => {
  // columnas en x = 50, 150, 300, 400; filas entre las horizontales de y = 700, 680, 645, 625
  const verticales = [50, 150, 300, 400].map((x) => [x, 625, 1, 75] as [number, number, number, number]);
  const horizontales = [700, 680, 645, 625].map((y) => [50, y, 350, 1] as [number, number, number, number]);

  test("con bordes: las columnas y las filas salen de los bordes dibujados", () => {
    const md = normalizar(
      crearPdf([
        {
          rects: [...verticales, ...horizontales],
          textos: [
            { x: 55, y: 688, s: "ITEM" }, { x: 155, y: 688, s: "ESPECIFICACION" }, { x: 305, y: 688, s: "CLASIFICACION" },
            { x: 55, y: 668, s: "1.1" }, { x: 155, y: 668, s: "Debe permitir" }, { x: 155, y: 656, s: "la carga masiva" }, { x: 305, y: 668, s: "Indispensable" },
            { x: 55, y: 632, s: "1.2" }, { x: 155, y: 632, s: "Debe exportar" }, { x: 305, y: 632, s: "Deseable" },
          ],
        },
      ]),
      "a.pdf",
    ).markdown;
    expect(lineasDe(md)).toEqual([
      "| ITEM | ESPECIFICACION | CLASIFICACION |",
      "| --- | --- | --- |",
      "| 1.1 | Debe permitir la carga masiva | Indispensable |",
      "| 1.2 | Debe exportar | Deseable |",
    ]);
  });

  test("sin líneas entre filas: una fila empieza donde la primera columna tiene texto", () => {
    const md = normalizar(
      crearPdf([
        {
          rects: verticales,
          textos: [
            { x: 55, y: 688, s: "ITEM" }, { x: 155, y: 688, s: "ESPECIFICACION" },
            { x: 55, y: 668, s: "1.1" }, { x: 155, y: 668, s: "Primera línea" }, { x: 155, y: 656, s: "y su continuación" }, { x: 305, y: 668, s: "Indispensable" },
            { x: 55, y: 644, s: "1.2" }, { x: 155, y: 644, s: "Otra fila" },
          ],
        },
      ]),
      "a.pdf",
    ).markdown;
    expect(lineasDe(md)).toEqual([
      "| ITEM | ESPECIFICACION |  |",
      "| --- | --- | --- |",
      "| 1.1 | Primera línea y su continuación | Indispensable |",
      "| 1.2 | Otra fila |  |",
    ]);
  });

  test("una tabla que sigue en la página siguiente es una sola; una fila sin primera celda continúa a la anterior; el encabezado repetido se omite", () => {
    const pagina = (textos: Texto[]): PaginaPdf => ({ rects: [...verticales, ...horizontales], textos });
    const r = normalizar(
      crearPdf([
        pagina([{ x: 55, y: 688, s: "ITEM" }, { x: 155, y: 688, s: "ESPECIFICACION" }, { x: 55, y: 668, s: "1.1" }, { x: 155, y: 668, s: "Empieza aquí" }]),
        pagina([{ x: 55, y: 688, s: "ITEM" }, { x: 155, y: 688, s: "ESPECIFICACION" }, { x: 155, y: 668, s: "y termina allá" }, { x: 55, y: 632, s: "1.2" }, { x: 155, y: 632, s: "Otra" }]),
      ]),
      "a.pdf",
    );
    expect(lineasDe(r.markdown)).toEqual([
      "| ITEM | ESPECIFICACION |  |",
      "| --- | --- | --- |",
      "| 1.1 | Empieza aquí y termina allá |  |",
      "| 1.2 | Otra |  |",
    ]);
    expect(r.advertencias.join()).toMatch(/encabezado repetida/);
    // cada línea queda asignada a la página donde está
    expect(r.paginas).toEqual([{ numero: 1, desde: 1, hasta: 3 }, { numero: 2, desde: 4, hasta: 4 }]);
  });

  test("el texto fuera de la tabla sigue siendo párrafo, antes y después", () => {
    const md = normalizar(
      crearPdf([
        {
          rects: [...verticales, ...horizontales],
          textos: [{ x: 50, y: 760, s: "Antes de la tabla" }, { x: 55, y: 688, s: "A" }, { x: 155, y: 688, s: "B" }, { x: 55, y: 668, s: "1" }, { x: 155, y: 668, s: "x" }, { x: 50, y: 600, s: "Después de la tabla" }],
        },
      ]),
      "a.pdf",
    ).markdown;
    const l = lineasDe(md);
    expect(l[0]).toBe("Antes de la tabla");
    expect(l.at(-1)).toBe("Después de la tabla");
    expect(l.some((x) => x.startsWith("| A | B"))).toBe(true);
  });
});

describe("PDF: errores y determinismo", () => {
  test("el mismo PDF da el mismo Markdown, byte a byte", () => {
    const pdf = crearPdf([{ textos: [{ x: 50, y: 700, s: "Uno dos tres" }, { x: 50, y: 688, s: "cuatro." }] }]);
    expect(normalizar(pdf, "a.pdf").markdown).toBe(normalizar(Buffer.from(pdf), "a.pdf").markdown);
  });

  test("un PDF sin texto (escaneado) se rechaza con el motivo", () => {
    expect(() => normalizar(crearPdf([{ textos: [], rects: [[0, 0, 100, 100]] }]), "a.pdf")).toThrow(/no tiene texto/);
  });

  test("lo que no es un PDF, o está cifrado, se rechaza", () => {
    expect(() => normalizar(Buffer.from("hola"), "a.pdf")).toThrow(/no es un PDF/);
    expect(() => normalizar(crearPdf([{ textos: [{ x: 1, y: 1, s: "x" }] }], { cifrado: true }), "a.pdf")).toThrow(/cifrado/);
  });
});

// ---------------------------------------------------------------- los demás formatos

/** Un zip con los archivos sin comprimir (basta para el lector). */
function crearZip(archivos: Record<string, string>): Buffer {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let desplazamiento = 0;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const n = Buffer.from(nombre);
    const datos = Buffer.from(contenido);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(datos.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(datos.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(desplazamiento, 42);
    locales.push(local, n, datos);
    centrales.push(central, n);
    desplazamiento += 30 + n.length + datos.length;
  }
  const cd = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(Object.keys(archivos).length, 8);
  fin.writeUInt16LE(Object.keys(archivos).length, 10);
  fin.writeUInt32LE(cd.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, cd, fin]);
}

describe("Markdown y texto", () => {
  test("los párrafos partidos en varias líneas se unen; títulos, listas, tablas y código ocupan una línea", () => {
    const original = "﻿# Título\r\n\r\nUn párrafo que\r\nse parte en dos   \r\n\r\n- uno\r\n- dos que sigue\r\n  en otra línea\r\n\r\n| a | b |\r\n| - | - |\r\n\r\n```\r\nlinea 1\r\n  linea 2\r\n```\r\n";
    expect(normalizar(Buffer.from(original), "a.md").markdown).toBe(
      ["# Título", "", "Un párrafo que se parte en dos", "", "- uno", "", "- dos que sigue en otra línea", "", "| a | b |", "| - | - |", "", "```", "linea 1", "  linea 2", "```", ""].join("\n"),
    );
  });

  test("el texto plano: líneas seguidas se unen, y las listas empiezan línea", () => {
    expect(normalizar(Buffer.from("Hola\nmundo\n\n- a\n- b\n"), "a.txt").markdown).toBe("Hola mundo\n\n- a\n\n- b\n");
  });

  test("lo que no es UTF-8 se lee como Windows-1252", () => {
    expect(normalizar(Buffer.from([0x4d, 0xe9, 0x78, 0x69, 0x63, 0x6f]), "a.txt").markdown).toBe("México\n");
  });
});

describe("subtítulos y transcripciones", () => {
  test(".vtt: una línea por intervención con su tiempo; sin la cabecera; el hablante se conserva", () => {
    const vtt = "WEBVTT\n\nNOTE comentario\n\n1\n00:00:01.000 --> 00:00:04.000\n<v Ana>Hola a todos,\nempezamos.\n\n00:00:05.000 --> 00:00:07.500\n<v Luis>Sí.\n";
    expect(normalizar(Buffer.from(vtt), "reunion.vtt").markdown).toBe("[00:00:01.000 → 00:00:04.000] Ana: Hola a todos, empezamos.\n\n[00:00:05.000 → 00:00:07.500] Luis: Sí.\n");
  });

  test(".srt con coma decimal, y un archivo sin intervenciones se rechaza", () => {
    expect(normalizar(Buffer.from("1\n00:00:01,000 --> 00:00:02,000\nHola\n"), "a.srt").markdown).toBe("[00:00:01,000 → 00:00:02,000] Hola\n");
    expect(() => normalizar(Buffer.from("nada"), "a.srt")).toThrow(/intervenciones/);
  });
});

describe("correo", () => {
  test("encabezados (con palabras codificadas) y cuerpo", () => {
    const eml = "From: =?utf-8?B?Q2xhdWRpbw==?= <c@x.cl>\nTo: ana@x.cl\nDate: Mon, 10 Nov 2026 10:00:00 -0300\nSubject: Re: =?utf-8?Q?Boleta_electr=C3=B3nica?=\nContent-Type: text/plain; charset=utf-8\n\nLa boleta\nla seguimos emitiendo.\n";
    expect(normalizar(Buffer.from(eml), "a.eml").markdown).toBe(
      "**De:** Claudio <c@x.cl>\n\n**Para:** ana@x.cl\n\n**Fecha:** Mon, 10 Nov 2026 10:00:00 -0300\n\n**Asunto:** Re: Boleta electrónica\n\nLa boleta la seguimos emitiendo.\n",
    );
  });

  test("multipart: se toma el texto plano, decodificado (quoted-printable)", () => {
    const eml = ["From: a@x.cl", "Subject: s", 'Content-Type: multipart/alternative; boundary="b1"', "", "--b1", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: quoted-printable", "", "Caf=C3=A9 con leche", "--b1", "Content-Type: text/html", "", "<p>otro</p>", "--b1--", ""].join("\n");
    expect(normalizar(Buffer.from(eml), "a.eml").markdown).toContain("Café con leche");
    expect(normalizar(Buffer.from(eml), "a.eml").markdown).not.toContain("otro");
  });

  test("sin encabezados no es un correo", () => {
    expect(() => normalizar(Buffer.from("hola"), "a.eml")).toThrow(/no parece un correo/);
  });
});

describe("HTML", () => {
  test("títulos, párrafos, listas, tablas y entidades; sin scripts ni estilos", () => {
    const html = "<html><head><title>x</title><style>p{}</style></head><body><script>alert(1)</script><h2>Alcance</h2><p>El &quot;software&quot;&nbsp;debe <b>permitir</b> m&aacute;s.</p><ul><li>uno</li><li>dos</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>x | y</td></tr></table></body></html>";
    expect(normalizar(Buffer.from(html), "a.html").markdown).toBe(
      ["## Alcance", "", 'El "software" debe permitir más.', "", "- uno", "", "- dos", "", "| A | B |", "| --- | --- |", "| 1 | x \\| y |", ""].join("\n"),
    );
  });
});

describe("Word (.docx)", () => {
  const cuerpo = `<w:document><w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Alcance</w:t></w:r></w:p>
    <w:p><w:r><w:t xml:space="preserve">El software </w:t></w:r><w:r><w:t>debe permitir</w:t></w:r><w:r><w:tab/><w:t>más &amp; más.</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>un ítem</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>ITEM</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>TEXTO</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>1.1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Debe</w:t></w:r></w:p><w:p><w:r><w:t>exportar</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    <w:p><w:r><w:delText>borrado</w:delText></w:r></w:p>
  </w:body></w:document>`;

  test("títulos, párrafos con sus tramos, listas y tablas", () => {
    expect(normalizar(crearZip({ "word/document.xml": cuerpo }), "a.docx").markdown).toBe(
      ["# Alcance", "", "El software debe permitir más & más.", "", "- un ítem", "", "| ITEM | TEXTO |", "| --- | --- |", "| 1.1 | Debe exportar |", ""].join("\n"),
    );
  });

  test("lo que no es un documento de Word se rechaza", () => {
    expect(() => normalizar(Buffer.from("no es zip"), "a.docx")).toThrow(/zip/);
    expect(() => normalizar(crearZip({ "otro.xml": "<a/>" }), "a.docx")).toThrow(/document\.xml/);
  });
});

describe("formatos", () => {
  test("los soportados y el error de los demás", () => {
    expect(["a.PDF", "b.docx", "c.md", "d.txt", "e.vtt", "f.srt", "g.eml", "h.html"].every(esNormalizable)).toBe(true);
    expect(esNormalizable("x.xlsx")).toBe(false);
    expect(() => normalizar(Buffer.from("x"), "a.xlsx")).toThrow(/formato \.xlsx no soportado/);
  });

  test("un archivo sin texto se rechaza", () => {
    expect(() => normalizar(Buffer.from("  \n\n "), "a.txt")).toThrow(/no tiene texto/);
  });
});

describe("el contenido no cambia", () => {
  // las palabras, en orden, antes y después: solo se agrega estructura
  const palabras = (t: string) => t.replace(/[|#*`>\-—]+/g, " ").split(/\s+/).filter(Boolean);
  const casos: [string, string][] = [
    ["a.md", "# Título\n\nUn párrafo\nen dos líneas con ñ y tildes áéí.\n\n- uno\n- dos\n"],
    ["a.txt", "Línea uno\nlínea dos\n\nOtra cosa: 13.20, 10.9 y (paréntesis).\n"],
    ["a.html", "<h1>Hola</h1><p>Texto &amp; más texto</p><ul><li>a</li><li>b</li></ul>"],
  ];
  for (const [nombre, original] of casos) {
    test(nombre, () => {
      const crudo = nombre.endsWith(".html") ? original.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&") : original;
      expect(palabras(normalizar(Buffer.from(original), nombre).markdown)).toEqual(palabras(crudo));
    });
  }
});

// ---------------------------------------------------------------- en un proyecto

describe("normalizar dentro de un proyecto", () => {
  let raiz: string;
  let p: Proyecto;
  const antes = process.env.REQ_HOME;

  beforeAll(() => {
    raiz = mkdtempSync(join(tmpdir(), "req-norm-"));
    process.env.REQ_HOME = join(raiz, "ws");
    p = Proyecto.abrir(W.crearProyecto("acme/sgm").info.db);
  });
  afterAll(() => {
    p.close();
    process.env.REQ_HOME = antes;
    try {
      rmSync(raiz, { recursive: true, force: true });
    } catch {
      // Windows
    }
  });

  test("copia el original, deja el Markdown en imports/normalizados y registra la relación con sus hashes", () => {
    const origen = join(raiz, "acta.txt");
    writeFileSync(origen, "Acta de la reunión.\nSe acordó exportar.\n");
    const r = p.normalizar(origen);
    expect(r.nueva).toBe(true);
    expect(r.original.ruta).toMatch(/^imports\/transcripciones\/.*acta\.txt$/);
    expect(r.normalizada.ruta).toMatch(/^imports\/normalizados\/.*acta\.md$/);
    expect(r.normalizada).toMatchObject({ tipo: "normalizado", normalizada_de: r.original.id, herramienta: HERRAMIENTA });
    expect(readFileSync(r.ruta, "utf8")).toBe("Acta de la reunión. Se acordó exportar.\n");
    expect(r.normalizada.sha256).not.toBe(r.original.sha256);
  });

  test("repetir el comando no duplica nada", () => {
    const origen = join(raiz, "acta.txt");
    const antes = p.fuentes().length;
    const r = p.normalizar(origen);
    expect(r.nueva).toBe(false);
    expect(p.fuentes()).toHaveLength(antes);
  });

  test("un formato no soportado falla antes de copiar nada", () => {
    const origen = join(raiz, "planilla.xlsx");
    writeFileSync(origen, "x");
    const antes = p.fuentes().length;
    expect(() => p.normalizar(origen)).toThrow(/no soportado/);
    expect(p.fuentes()).toHaveLength(antes);
  });
});

// ---------------------------------------------------------------- el anexo real de SGM

const ANEXO = join(import.meta.dir, "..", "workspace", "clientes", "hospital-ancud", "sgm", "imports", "documentos", "2026-11-07-anexo-tecnico.pdf");

describe.skipIf(!existsSync(ANEXO))("el anexo técnico de SGM (PDF real)", () => {
  const r = () => normalizar(readFileSync(ANEXO), "anexo.pdf");

  test("es determinista", () => {
    expect(r().markdown).toBe(r().markdown);
  });

  test("reconstruye la tabla completa: 124 requerimientos, 110 indispensables y 14 deseables de 10 puntos", () => {
    const filas = r()
      .markdown.split("\n")
      .filter((l) => l.startsWith("| ") && !l.startsWith("| ---"))
      .map((l) => l.slice(2, -2).split(" | "));
    expect(new Set(filas.map((f) => f.length))).toEqual(new Set([5]));
    const requerimientos = filas.filter((f) => /^\d+\.\d+(\.\d+)?$/.test(f[0]!) && f[2]);
    expect(requerimientos).toHaveLength(124);
    expect(requerimientos.filter((f) => f[2] === "Indispensable")).toHaveLength(110);
    const deseables = requerimientos.filter((f) => f[2] === "Deseable");
    expect(deseables).toHaveLength(14);
    expect(deseables.every((f) => f[3] === "10")).toBe(true);
    expect(filas.find((f) => f[2] === "PUNTAJE TOTAL")?.[3]).toBe("140");
  });

  test("el texto de un requerimiento queda tal cual, con su número de ítem", () => {
    const md = r().markdown;
    expect(md).toContain("| 13.20 |");
    expect(md).toContain("| 10.9 | Informe configurable de gastos en mantenimiento preventivo.");
    expect(md).not.toContain("Página");
  });

  test("las 8 páginas quedan asignadas a rangos de líneas consecutivos", () => {
    const { paginas, lineas } = r();
    expect(paginas).toHaveLength(8);
    expect(paginas![0]!.desde).toBe(1);
    expect(paginas!.at(-1)!.hasta).toBe(lineas);
  });
});
