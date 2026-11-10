// Fija el tema antes del primer pintado, para que no haya parpadeo. Es un archivo externo (no un script
// incrustado) para que la CSP no necesite 'unsafe-inline'. Lee la misma clave que src/stores/theme.ts.
(function () {
  try {
    var t = localStorage.getItem("req.tema");
    if (t === "claro") document.documentElement.dataset.theme = "light";
    else if (t === "oscuro") document.documentElement.dataset.theme = "dark";
  } catch (e) {
    // sin localStorage: queda el modo automático
  }
})();
