// Página raíz del servidor: abre el último proyecto que se usó (clave req.proyecto de localStorage) o, si no hay
// ninguno guardado, ya no existe o no es accesible, el que indica el servidor. Es un archivo externo para que la CSP
// no necesite 'unsafe-inline'; los datos llegan en un bloque JSON de la propia página.
(function () {
  var d = JSON.parse(document.getElementById("req-destinos").textContent);
  var recordado = null;
  try {
    recordado = localStorage.getItem("req.proyecto");
  } catch {
    // sin localStorage: se usa el que indica el servidor
  }
  location.replace("/p/" + (d.ok.indexOf(recordado) >= 0 ? recordado : d.d) + "/" + location.search);
})();
