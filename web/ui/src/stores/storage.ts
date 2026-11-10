// localStorage con el prefijo `req.` (las mismas claves del visor anterior) y a prueba de bloqueos del navegador.

export const almacen = {
  get(clave: string): string | null {
    try {
      return localStorage.getItem("req." + clave);
    } catch {
      return null;
    }
  },
  set(clave: string, valor: string): void {
    try {
      localStorage.setItem("req." + clave, valor);
    } catch {
      // modo privado o sitio bloqueado: la interfaz funciona igual, solo que no recuerda
    }
  },
};
