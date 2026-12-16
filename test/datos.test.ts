import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepararEsquema, VERSION_ESQUEMA, versionDe } from "../src/datos/esquema.ts";
import { Store } from "../src/datos/store.ts";
import { aplicar } from "../src/servicios/aplicar.ts";

const tablas = (db: Database) =>
  (db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((t) => t.name).sort();

const TODAS = [
  "anotaciones", "baselines", "changesets", "decisiones_incorporadas", "eventos", "fuentes", "pregunta_opciones",
  "pregunta_refs", "preguntas", "propuesta_estados", "propuesta_ops", "propuesta_referencias", "propuestas", "referencias", "triage",
];
const INMUTABLES = TODAS.filter((t) => t !== "baselines");

describe("esquema de la base", () => {
  test("una base nueva queda con el esquema completo y su versión", () => {
    const s = new Store(":memory:");
    expect(versionDe(s.db)).toBe(VERSION_ESQUEMA);
    expect(tablas(s.db)).toEqual(TODAS);
  });

  test("abrir de nuevo una base ya creada no cambia nada", () => {
    const db = new Database(":memory:");
    prepararEsquema(db);
    const antes = db.query("SELECT type, name FROM sqlite_master ORDER BY type, name").all();
    prepararEsquema(db);
    expect(db.query("SELECT type, name FROM sqlite_master ORDER BY type, name").all()).toEqual(antes);
  });

  test("una base con otro esquema se rechaza: no se actualiza, se regenera", () => {
    const vieja = new Database(":memory:");
    vieja.exec("CREATE TABLE changesets (id INTEGER PRIMARY KEY, motivo TEXT)"); // user_version = 0 con tablas
    expect(() => prepararEsquema(vieja)).toThrow(/regenérala/);

    const otra = new Database(":memory:");
    prepararEsquema(otra);
    otra.exec(`PRAGMA user_version = ${VERSION_ESQUEMA + 1}`);
    expect(() => prepararEsquema(otra)).toThrow(/regenérala/);
  });

  test("el store trabaja sobre un archivo: aplica, cierra, reabre y lee", () => {
    const dir = mkdtempSync(join(tmpdir(), "req-datos-"));
    try {
      const ruta = join(dir, "req-graph.db");
      const s = new Store(ruta);
      expect(aplicar(s, { motivo: "m", ops: [{ op: "crear", tipo: "modulo", titulo: "Pagos", padre: null }] }).ok).toBe(true);
      s.close();
      const s2 = new Store(ruta);
      expect(s2.changesets()).toHaveLength(1);
      expect(s2.changesets()[0]).toMatchObject({ motivo: "m", fuente: null, propuesta: null });
      s2.close();
    } finally {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows: el archivo puede seguir abierto un instante
      }
    }
  });

  test("solo lectura: abre una base existente y no crea nada", () => {
    const dir = mkdtempSync(join(tmpdir(), "req-datos-"));
    try {
      const ruta = join(dir, "req-graph.db");
      new Store(ruta).close();
      const lectura = new Store(ruta, { soloLectura: true });
      expect(lectura.changesets()).toEqual([]);
      expect(() => lectura.db.exec("INSERT INTO fuentes (ruta, tipo, sha256, bytes, fecha) VALUES ('a','documento','x',1,'f')")).toThrow();
      lectura.db.close();
      expect(() => new Store(join(dir, "no-existe.db"), { soloLectura: true })).toThrow();
    } finally {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows
      }
    }
  });
});

describe("las tablas son append-only", () => {
  const s = new Store(":memory:");
  s.db.exec(
    `INSERT INTO fuentes (ruta, tipo, sha256, bytes, fecha) VALUES ('imports/documentos/a.pdf','documento','abc',10,'2026-11-01T00:00:00.000Z');
     INSERT INTO propuestas (id, hilo, base_changeset, motivo, creada) VALUES ('P-0001','P-0001',0,'m','2026-11-01T00:00:00.000Z');
     INSERT INTO propuesta_ops (propuesta, idx, op, nodo, datos) VALUES ('P-0001',0,'crear','M-A','{}');
     INSERT INTO propuesta_estados (propuesta, estado, fecha) VALUES ('P-0001','pendiente','2026-11-01T00:00:00.000Z');
     INSERT INTO preguntas (propuesta, id, texto) VALUES ('P-0001','Q1','¿?');
     INSERT INTO pregunta_opciones (propuesta, pregunta, id, texto) VALUES ('P-0001','Q1','a','Sí');
     INSERT INTO pregunta_refs (propuesta, pregunta, nodo) VALUES ('P-0001','Q1','M-A');
     INSERT INTO triage (propuesta, nodo, otro, veredicto, nota) VALUES ('P-0001','M-A','M-B','distintos','n');
     INSERT INTO changesets (motivo, fecha) VALUES ('c','2026-11-01T00:00:00.000Z');
     INSERT INTO eventos (changeset, nodo, op, datos, fecha) VALUES (1,'M-A','crear','{}','2026-11-01T00:00:00.000Z');
     INSERT INTO anotaciones (propuesta, pregunta, tipo, rol, fecha) VALUES ('P-0001','Q1','decision','admin','2026-11-01T00:00:00.000Z');
     INSERT INTO decisiones_incorporadas (changeset, anotacion) VALUES (1, 1);
     INSERT INTO referencias (fuente, ref, desde, hasta, cita, fecha) VALUES (1,'1.1',1,1,'x','2026-11-01T00:00:00.000Z');
     INSERT INTO propuesta_referencias (propuesta, alias, referencia) VALUES ('P-0001','a',1);`,
  );

  for (const t of INMUTABLES) {
    test(`${t}: UPDATE y DELETE abortan`, () => {
      expect(() => s.db.exec(`UPDATE ${t} SET rowid = rowid`)).toThrow(/append-only/);
      expect(() => s.db.exec(`DELETE FROM ${t}`)).toThrow(/append-only/);
    });
  }

  test("las claves foráneas se hacen cumplir (una pregunta necesita su propuesta)", () => {
    expect(() => s.db.exec("INSERT INTO preguntas (propuesta, id, texto) VALUES ('P-9999','Q1','x')")).toThrow();
  });
});
