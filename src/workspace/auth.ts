// Usuarios, permisos por proyecto y sesiones del visor.
//
// Viven en una base propia, `<workspace>/.req/auth.db`, que NO se versiona (ver .gitignore): el workspace se sube
// a git y no debe contener credenciales. Las contraseñas se guardan con argon2id y los tokens de sesión solo como
// hash SHA-256, así que ni la base ni una copia suya permiten entrar.
//
// La CLI sigue siendo acceso local de confianza (actúa como admin); esto protege únicamente el visor.

import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Rol } from "../dominio/modelo.ts";
import { home } from "./workspace.ts";

export interface Usuario {
  id: number;
  nombre: string;
  rol: Rol;
  activo: boolean;
  creado: string;
  proyectos: string[]; // refs "cliente/proyecto"; solo importan para el rol cliente
}

export interface Sesion {
  usuario: Usuario;
  csrf: string;
}

export const VIDA_SESION_MS = 12 * 60 * 60 * 1000;
export const CLAVE_MIN = 10;

export const rutaAuth = () => process.env.REQ_AUTH || join(home(), ".req", "auth.db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS usuarios (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE COLLATE NOCASE,
  rol    TEXT NOT NULL CHECK (rol IN ('admin','cliente')),
  hash   TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1,
  creado TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS permisos (
  usuario  INTEGER NOT NULL REFERENCES usuarios(id),
  proyecto TEXT NOT NULL,
  PRIMARY KEY (usuario, proyecto)
);
CREATE TABLE IF NOT EXISTS sesiones (
  token_hash TEXT PRIMARY KEY,
  usuario    INTEGER NOT NULL REFERENCES usuarios(id),
  csrf       TEXT NOT NULL,
  creada     INTEGER NOT NULL,
  expira     INTEGER NOT NULL
);
`;

const sha256 = (s: string) => new Bun.CryptoHasher("sha256").update(s).digest("hex");
const aleatorio = (bytes = 32) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");

export function validarNombre(nombre: string): string {
  const n = nombre.trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._@-]{1,59}$/u.test(n)) throw new Error(`nombre de usuario inválido "${nombre}" (2 a 60 caracteres: letras, números, espacio . _ @ -)`);
  return n;
}

export function validarClave(clave: string): string {
  if (clave.length < CLAVE_MIN) throw new Error(`la contraseña debe tener al menos ${CLAVE_MIN} caracteres`);
  return clave;
}

export const claveAleatoria = () => aleatorio(12);

export class AuthStore {
  readonly db: Database;
  // hash de relleno para que verificar un usuario inexistente tarde lo mismo que uno real
  private relleno: Promise<string> | null = null;

  constructor(ruta: string = rutaAuth()) {
    if (ruta !== ":memory:") mkdirSync(dirname(ruta), { recursive: true });
    this.db = new Database(ruta);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.db.exec(SCHEMA);
  }

  close() {
    this.db.close();
  }

  /** Mientras no haya usuarios activos el visor funciona en modo local abierto (solo loopback). */
  hayUsuarios(): boolean {
    return !!this.db.query("SELECT 1 FROM usuarios WHERE activo = 1 LIMIT 1").get();
  }

  private armar(r: any): Usuario {
    const proyectos = (this.db.query("SELECT proyecto FROM permisos WHERE usuario = ? ORDER BY proyecto").all(r.id) as any[]).map((x) => x.proyecto);
    return { id: r.id, nombre: r.nombre, rol: r.rol, activo: !!r.activo, creado: r.creado, proyectos };
  }

  usuario(nombre: string): Usuario | null {
    const r = this.db.query("SELECT * FROM usuarios WHERE nombre = ?").get(nombre.trim());
    return r ? this.armar(r) : null;
  }

  usuarios(): Usuario[] {
    return (this.db.query("SELECT * FROM usuarios ORDER BY nombre").all() as any[]).map((r) => this.armar(r));
  }

  async crearUsuario(nombre: string, rol: Rol, clave: string, proyectos: string[] = []): Promise<Usuario> {
    const n = validarNombre(nombre);
    validarClave(clave);
    if (this.usuario(n)) throw new Error(`ya existe el usuario "${n}"`);
    const hash = await Bun.password.hash(clave, { algorithm: "argon2id" });
    const id = (this.db.query("INSERT INTO usuarios (nombre, rol, hash, creado) VALUES (?, ?, ?, ?) RETURNING id").get(n, rol, hash, new Date().toISOString()) as any).id;
    for (const p of proyectos) this.db.query("INSERT OR IGNORE INTO permisos (usuario, proyecto) VALUES (?, ?)").run(id, p);
    return this.usuario(n)!;
  }

  private existente(nombre: string): Usuario {
    const u = this.usuario(nombre);
    if (!u) throw new Error(`no existe el usuario "${nombre}". Mira los que hay con \`req usuario\``);
    return u;
  }

  permitir(nombre: string, ref: string) {
    const u = this.existente(nombre);
    this.db.query("INSERT OR IGNORE INTO permisos (usuario, proyecto) VALUES (?, ?)").run(u.id, ref);
  }

  revocar(nombre: string, ref: string) {
    const u = this.existente(nombre);
    this.db.query("DELETE FROM permisos WHERE usuario = ? AND proyecto = ?").run(u.id, ref);
  }

  async cambiarClave(nombre: string, clave: string) {
    const u = this.existente(nombre);
    validarClave(clave);
    this.db.query("UPDATE usuarios SET hash = ? WHERE id = ?").run(await Bun.password.hash(clave, { algorithm: "argon2id" }), u.id);
    this.db.query("DELETE FROM sesiones WHERE usuario = ?").run(u.id); // una clave nueva cierra las sesiones abiertas
  }

  /** Desactivar corta de inmediato todas sus sesiones. */
  activar(nombre: string, activo: boolean) {
    const u = this.existente(nombre);
    if (!activo && u.rol === "admin" && u.activo && this.usuarios().filter((x) => x.rol === "admin" && x.activo).length === 1) {
      throw new Error("es el único admin activo: crea otro antes de desactivarlo");
    }
    this.db.query("UPDATE usuarios SET activo = ? WHERE id = ?").run(activo ? 1 : 0, u.id);
    if (!activo) this.db.query("DELETE FROM sesiones WHERE usuario = ?").run(u.id);
  }

  /** Comprueba nombre y contraseña. No distingue "no existe" de "clave mala" ni en el mensaje ni en el tiempo. */
  async verificar(nombre: string, clave: string): Promise<Usuario | null> {
    const r = this.db.query("SELECT * FROM usuarios WHERE nombre = ?").get(nombre.trim()) as any;
    this.relleno ??= Bun.password.hash("relleno-" + aleatorio(), { algorithm: "argon2id" });
    const ok = await Bun.password.verify(clave, r?.hash ?? (await this.relleno)).catch(() => false);
    return r && r.activo && ok ? this.armar(r) : null;
  }

  // ------------------------------------------------------------ sesiones

  crearSesion(u: Usuario): { token: string; csrf: string; expira: number } {
    const token = aleatorio();
    const csrf = aleatorio(16);
    const ahora = Date.now();
    const expira = ahora + VIDA_SESION_MS;
    this.db.query("DELETE FROM sesiones WHERE expira < ?").run(ahora);
    this.db.query("INSERT INTO sesiones (token_hash, usuario, csrf, creada, expira) VALUES (?, ?, ?, ?, ?)").run(sha256(token), u.id, csrf, ahora, expira);
    return { token, csrf, expira };
  }

  /** Devuelve la sesión vigente de un token y la renueva si ya pasó la mitad de su vida. */
  sesion(token: string | null | undefined): Sesion | null {
    if (!token) return null;
    const h = sha256(token);
    const s = this.db.query("SELECT * FROM sesiones WHERE token_hash = ?").get(h) as any;
    if (!s) return null;
    const ahora = Date.now();
    if (s.expira < ahora) {
      this.db.query("DELETE FROM sesiones WHERE token_hash = ?").run(h);
      return null;
    }
    const r = this.db.query("SELECT * FROM usuarios WHERE id = ?").get(s.usuario) as any;
    if (!r || !r.activo) return null;
    if (s.expira - ahora < VIDA_SESION_MS / 2) this.db.query("UPDATE sesiones SET expira = ? WHERE token_hash = ?").run(ahora + VIDA_SESION_MS, h);
    return { usuario: this.armar(r), csrf: s.csrf };
  }

  cerrarSesion(token: string | null | undefined) {
    if (token) this.db.query("DELETE FROM sesiones WHERE token_hash = ?").run(sha256(token));
  }
}

/** ¿Puede este usuario abrir el proyecto? Los admin, todos; los clientes, solo los que se les asignaron. */
export const puedeVer = (u: Usuario, ref: string | null) => u.rol === "admin" || (ref !== null && u.proyectos.includes(ref));
