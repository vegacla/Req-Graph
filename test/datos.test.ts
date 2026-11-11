import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aplicar } from "../src/aplicar.ts";
import { Store } from "../src/datos/store.ts";
import { ESQUEMA_V1, migrar, VERSION_ESQUEMA, versionDe } from "../src/datos/esquema.ts";

const tablas = (db: Database) =>
  (db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((t) => t.name).sort();

const NUEVAS = ["decisiones_incorporadas", "fuentes", "pregunta_opciones", "pregunta_refs", "preguntas", "propuesta_estados", "propuesta_ops", "propuestas", "triage"];

describe("esquema de la base", () => {
  test("una base nueva queda en la versión actual con todas las tablas", () => {
    const s = new Store(":memory:");
    expect(versionDe(s.db)).toBe(VERSION_ESQUEMA);
    const t = tablas(s.db);
    for (const n of [...NUEVAS, "changesets", "eventos", "baselines", "anotaciones"]) expect(t).toContain(n);
  });

  test("una base de la v1, con datos, se actualiza sin perder nada", () => {
    const db = new Database(":memory:");
    db.exec(ESQUEMA_V1); // exactamente lo que escribía el MVP, con user_version = 0
    db.exec("PRAGMA foreign_keys = ON");
    db.query("INSERT INTO changesets (motivo, origen, autor, fecha) VALUES ('Kickoff', 'x.md', 'ana', '2026-11-01T10:00:00.000Z')").run();
    db.query("INSERT INTO eventos (changeset, nodo, op, datos, fecha) VALUES (1, 'M-A', 'crear', '{\"tipo\":\"modulo\",\"titulo\":\"A\",\"padre\":null}', '2026-11-01T10:00:00.000Z')").run();
    db.query("INSERT INTO anotaciones (propuesta, pregunta, tipo, opcion, texto, autor, rol, fecha) VALUES ('P-0001','Q1','decision','a','ok','ana','admin','2026-11-01T11:00:00.000Z')").run();
    expect(versionDe(db)).toBe(0);

    migrar(db);

    expect(versionDe(db)).toBe(VERSION_ESQUEMA);
    expect(tablas(db)).toEqual(expect.arrayContaining(NUEVAS));
    expect(db.query("SELECT motivo, fuente, propuesta FROM changesets").get()).toEqual({ motivo: "Kickoff", fuente: null, propuesta: null });
    expect(db.query("SELECT COUNT(*) AS n FROM eventos").get()).toEqual({ n: 1 });
    expect(db.query("SELECT texto, hilo FROM anotaciones").get()).toEqual({ texto: "ok", hilo: null });
  });

  test("migrar es idempotente y una base nueva y una migrada tienen el mismo esquema", () => {
    const a = new Database(":memory:");
    migrar(a);
    migrar(a);
    const b = new Database(":memory:");
    b.exec(ESQUEMA_V1);
    migrar(b);
    const forma = (db: Database) =>
      (db.query("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as object[]);
    expect(forma(b)).toEqual(forma(a));
  });

  test("rechaza una base de una versión más nueva", () => {
    const db = new Database(":memory:");
    migrar(db);
    db.exec(`PRAGMA user_version = ${VERSION_ESQUEMA + 1}`);
    expect(() => migrar(db)).toThrow(/más nueva/);
  });

  test("el store sigue funcionando sobre una base migrada: aplica y lee un changeset", () => {
    const dir = mkdtempSync(join(tmpdir(), "req-datos-"));
    try {
      const ruta = join(dir, "v1.db");
      const viejo = new Database(ruta, { create: true });
      viejo.exec(ESQUEMA_V1);
      viejo.close();
      const s = new Store(ruta);
      const r = aplicar(s, { motivo: "m", ops: [{ op: "crear", tipo: "modulo", titulo: "Pagos", padre: null }] });
      expect(r.ok).toBe(true);
      expect(s.changesets()).toHaveLength(1);
      s.close();
      expect(versionDe(new Database(ruta))).toBe(VERSION_ESQUEMA);
    } finally {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows: el archivo puede seguir abierto un instante
      }
    }
  });
});

describe("las tablas nuevas son append-only", () => {
  const s = new Store(":memory:");
  s.db.exec(
    `INSERT INTO fuentes (ruta, tipo, sha256, bytes, fecha) VALUES ('imports/documentos/a.pdf','documento','abc',10,'2026-11-01T00:00:00.000Z');
     INSERT INTO propuestas (id, hilo, base_changeset, motivo, creada) VALUES ('P-0001','P-0001',0,'m','2026-11-01T00:00:00.000Z');
     INSERT INTO propuesta_ops (propuesta, idx, op, nodo, datos) VALUES ('P-0001',0,'crear','M-A','{}');
     INSERT INTO propuesta_estados (propuesta, estado, fecha) VALUES ('P-0001','pendiente','2026-11-01T00:00:00.000Z');
     INSERT INTO preguntas (propuesta, id, texto) VALUES ('P-0001','Q1','¿?');
     INSERT INTO pregunta_opciones (propuesta, pregunta, id, texto) VALUES ('P-0001','Q1','a','Sí');
     INSERT INTO pregunta_refs (propuesta, pregunta, nodo) VALUES ('P-0001','Q1','M-A');
     INSERT INTO triage (propuesta, nodo, otro, veredicto, nota) VALUES ('P-0001','M-A','M-B','distintos','n');`,
  );
  s.db.exec("INSERT INTO changesets (motivo, fecha) VALUES ('c','2026-11-01T00:00:00.000Z')");
  s.db.exec("INSERT INTO anotaciones (propuesta, pregunta, tipo, rol, fecha) VALUES ('P-0001','Q1','decision','admin','2026-11-01T00:00:00.000Z')");
  s.db.exec("INSERT INTO decisiones_incorporadas (changeset, anotacion) VALUES (1, 1)");

  for (const t of NUEVAS) {
    test(`${t}: UPDATE y DELETE abortan`, () => {
      expect(() => s.db.exec(`UPDATE ${t} SET rowid = rowid`)).toThrow(/append-only/);
      expect(() => s.db.exec(`DELETE FROM ${t}`)).toThrow(/append-only/);
    });
  }

  test("las claves foráneas se hacen cumplir (una pregunta necesita su propuesta)", () => {
    expect(() => s.db.exec("INSERT INTO preguntas (propuesta, id, texto) VALUES ('P-9999','Q1','x')")).toThrow();
  });
});
