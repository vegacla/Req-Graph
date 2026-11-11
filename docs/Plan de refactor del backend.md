# Req-Graph — Plan de refactor del backend (propuesta)

Nov 10, 2026

Este plan lleva el backend al modelo de datos de `Modelo de datos.md`: las propuestas pasan a la base, las decisiones y las fuentes se guardan estructuradas, y los informes salen de plantillas con PDF. De paso ordena el código en capas, como se hizo con el visor. Es una propuesta para discutir; no hay nada implementado.

## 1. Cómo está hoy

El backend son 14 archivos en `src/` y unas 3.500 líneas, con 52 tests de integración en `test/`.

| Archivo | Líneas | Qué mezcla |
|---|---|---|
| `cli.ts` | 668 | análisis de argumentos, todos los comandos en un `switch`, permisos y formato de salida |
| `propuestas.ts` | 477 | lectura y escritura de archivos JSON, reglas de fases, validación y aplicación |
| `servidor.ts` | 410 | rutas, permisos por rol, armado de las vistas para admin y cliente, archivos estáticos, cabeceras de seguridad |
| `aplicar.ts` | 370 | validación de operaciones, detección de duplicados y escritura de eventos |
| `workspace.ts` | 306 | registro de proyectos, copia de archivos importados y archivo de changesets |
| `db.ts` | 177 | esquema, consultas y triggers, sin versión ni migraciones |
| `formato.ts` | 183 | texto de la CLI |

Los problemas que importan para este cambio:

1. **Propuestas en archivos.** `propuestas.ts` lee y reescribe JSON y a la vez decide las reglas. Para pasarlas a la base hay que separar las dos cosas.
2. **Sin capa de casos de uso.** La lógica de «aplicar una propuesta» o «decidir una pregunta» está repartida entre `cli.ts` y `servidor.ts`, con pequeñas diferencias.
3. **`servidor.ts` arma datos para pantalla.** Las vistas por rol (qué ve el cliente) están dentro del manejador y no se pueden probar por separado.
4. **La base no tiene versión.** No hay forma ordenada de cambiar el esquema.
5. **Sin reglas de dependencia verificadas.** Cualquier archivo importa a cualquier otro.

## 2. Arquitectura objetivo

Mismas ideas que el visor: capas con dependencias en una sola dirección, comprobadas por un test.

```
src/
  dominio/        reglas puras, sin base, sin archivos, sin Bun
                  modelo, grafo (proyección), validación de operaciones, duplicados,
                  fases de propuesta, diferencias, normalización de texto
  datos/          SQLite: esquema y versión, repositorios, transacciones
                  changesets, eventos, propuestas, anotaciones, fuentes, baselines
  servicios/      casos de uso: aplicar changeset, crear/reemplazar propuesta, decidir,
                  aplicar o rechazar propuesta, importar fuente, consultar, exportar
  plantillas/     modelos de datos, motor, renderizado a Markdown, HTML y PDF
  workspace/      proyectos, rutas, carpetas imports/ y exports/, usuarios y sesiones
  contrato/       tipos de la API que comparten el servidor y el visor
  interfaces/
    cli/          un archivo por comando; análisis de argumentos; formato de salida
    http/         tabla de rutas; política de permisos; vistas por rol; estáticos
```

Reglas de dependencia, verificadas por un test que revisa los imports:

| Capa | Puede importar | No puede importar |
|---|---|---|
| `dominio` | nada del proyecto, salvo tipos | `datos`, `servicios`, `interfaces`, `bun:*`, `node:fs` |
| `datos` | `dominio` | `servicios`, `interfaces` |
| `servicios` | `dominio`, `datos`, `workspace`, `plantillas` | `interfaces` |
| `interfaces` | `servicios`, `contrato` | `datos` (nunca tocan la base directamente) |
| `contrato` | tipos de `dominio` | todo lo demás |

El visor hoy importa tipos de `src/model.ts` y `src/propuestas.ts`; pasa a importarlos de `src/contrato/`, que es la única fuente de los tipos de la API.

## 3. Fases

Cada fase deja `bun test` y `bun run web:test` en verde y termina con un commit, en una rama `backend-refactor`. El tamaño es relativo: S es menos de un día, M uno o dos días y L varios.

| Fase | Entrega | Tamaño |
|---|---|---|
| **0. Red de seguridad** | Tests de caracterización de la CLI (salida de `tree`, `show`, `history`, `diff`, `apply`, `propuesta`) y del HTTP (cada endpoint con su respuesta), guardados como fixtures. El test de reglas de dependencia, que al principio solo avisa | M |
| **1. Dominio puro** | `grafo.ts`, la validación y los duplicados de `aplicar.ts`, `texto.ts` y `diferencias` pasan a `dominio/`. Solo se mueve código; el comportamiento no cambia | M |
| **2. Capa de datos** | Esquema versión 2 con `PRAGMA user_version`, repositorios y transacciones. Tablas nuevas del modelo de datos. Una base de versión 1 se actualiza sola, sin perder datos (la v2 solo agrega), y una base más nueva se rechaza con un mensaje claro | L |
| **3. Propuestas en la base** | Servicios para crear, reemplazar, aplicar y rechazar propuestas sobre las tablas nuevas. El JSON del agente se ingiere y se archiva como fuente. Se retira la lectura de `imports/propuestas/*.json` como fuente de verdad. Diferencias entre propuestas por consulta | L |
| **4. Fuentes, atributos y referencias** | `req importar` registra la fuente con su hash. Los nodos aceptan `atributos` y `fuentes`, con validación contra las declaraciones de `proyecto.json` | M |
| **5. Decisiones por referencia** | `decisiones_incorporadas`. El motivo queda solo con la frase humana. Se deja de generar `cs-NNNN.json`. Se borra `partirMotivo` del visor | S |
| **6. Servicios y CLI delgada** | Los comandos pasan a `interfaces/cli/`, uno por archivo, y llaman a servicios. El formato de salida queda en su propia capa. `cli.ts` queda como un despachador | M |
| **7. HTTP ordenado** | Tabla de rutas, política de permisos central (`puede(identidad, acción, recurso)`), vistas por rol en su módulo, tipos en `contrato/`. El visor ajusta sus imports | M |
| **8. Plantillas y PDF** | Los modelos de datos (`informe-cambios`, `especificacion`, `trazabilidad`, `propuesta`, `alcance-baseline`), el motor, el renderizado a Markdown y HTML, y el PDF. `exportar.ts` se reemplaza | L |
| **9. Cierre** | Se repite la extracción de SGM con el formato versión 2. Se actualizan la skill, el README, el brief y `knowledge.md`. Se fusiona a `main` | M |

Orden: la fase 0 es previa a todo. Las fases 1 y 2 pueden ir en paralelo. De la 3 en adelante cada una depende de la anterior, salvo la 8, que solo necesita la 5, y puede avanzar junto con la 6 y la 7.

## 4. Lo que cambia para el agente y para las personas

- **Formato de entrada del agente (versión 2).** Agrega `version`, `fuente`, `atributos` y `fuentes` por nodo. Hay que actualizar `skills/req-graph/SKILL.md`, `req help apply` y los ejemplos de `examples/`. El agente sigue usando solo la CLI.
- **Comandos de la CLI.** Los nombres actuales se mantienen. Se agregan `req exportar … --plantilla` y `--pdf`.
- **Visor.** El panel de propuestas sigue igual, porque la API mantiene su forma. El historial deja de parsear el motivo y lee las decisiones ya estructuradas.
- **Datos existentes.** La base se actualiza sola (solo se agrega), pero no se convierten los datos al modelo nuevo. Se rehace SGM y se recrean las demos desde `examples/`.

## 5. Riesgos

| Riesgo | Mitigación |
|---|---|
| Se rompe el comportamiento al mover código | Fase 0: tests de caracterización antes de tocar nada, y fases que solo mueven (la 1) separadas de las que cambian (de la 2 en adelante) |
| Más tablas y más uniones hacen lentas las consultas | El volumen es pequeño (cientos o miles de filas por proyecto). Índices en las claves de unión y medición en la fase 3 |
| La skill del agente queda desfasada del nuevo formato | Actualizarla en la fase 9, y que `req propuesta crear` rechace con un mensaje accionable las entradas sin `version` |
| El PDF depende de un Edge o Chrome instalado | HTML con estilos de impresión como alternativa siempre disponible; el PDF automático es opcional |
| El motor de plantillas propio crece sin control | Mantenerlo sin lógica: solo variables, listas y condicionales simples. Si hace falta más, se evalúa una dependencia |
| Perder la lectura y el diff del JSON en git | El JSON del agente se archiva tal como llegó; el diff entre propuestas es una consulta (`Modelo de datos.md`, sección 4) |

## 6. Decisiones que necesito de ti

1. **¿Rama aparte o directo a `main`?** Propongo una rama `backend-refactor` con fusión al final, como con el visor, porque cambia el esquema.
2. **¿El orden de las fases es el que quieres?** En particular, si prefieres tener las plantillas y el PDF (fase 8) antes de pasar las propuestas a la base, se puede adelantar con el esquema actual, pero se perdería parte del valor del informe (decisiones y fuentes estructuradas).
3. **Las decisiones abiertas de `Modelo de datos.md`, sección 9**: PDF por navegador sin interfaz, motor de plantillas propio y ubicación de las plantillas.

## 7. Fuera de alcance

- Servidor MCP o API de escritura del grafo (siguen descartados).
- Relaciones transversales entre nodos, estimaciones y las integraciones con Jira, Linear o GitHub (fases 2 y 3 del roadmap).
- Cambios de Postgres o de motor de base de datos.

## 8. Estado de la implementación

Se trabaja directamente en `main`, con un commit por fase y los tests en verde en cada una.

| Fase | Estado | Resultado |
|---|---|---|
| 0. Red de seguridad | Hecha | `test/caracterizacion.test.ts` ejecuta la CLI real y la API HTTP sobre un workspace temporal y compara 67 salidas con `test/golden/caracterizacion.json`. `test/arquitectura.test.ts` verifica las reglas de dependencia |
| 1. Dominio puro | Hecha | `src/dominio/`: modelo, grafo, texto, consultas puras y `planificar` (la validación de changesets). `aplicar()` quedó como una capa fina que escribe. La salida de la CLI y la API no cambió |
| 2. Capa de datos | Hecha | `src/datos/`: `store.ts` y `esquema.ts` con `PRAGMA user_version`. La v2 solo agrega, así que una base v1 se actualiza sola al abrirla |
| 3. Propuestas en la base | Hecha | `src/datos/propuestas.ts` (repositorio) y `src/dominio/propuesta.ts` (reglas puras). El JSON del agente se archiva como evidencia, con hash en `fuentes`. Las decisiones incorporadas se derivan de la cadena de propuestas. La salida de la CLI y la API no cambió |
| 4 a 9 | Pendientes | |

Diferencias con lo diseñado:
- Una base v1 no se rechaza: se actualiza (ver `Modelo de datos.md`, sección 8).
- Las anotaciones de preguntas abiertas se copian a la propuesta siguiente en lugar de leerse por `(hilo, pregunta)`.
- `src/propuestas.ts` todavía mezcla casos de uso y reexporta las reglas del dominio; se ordena en la fase 6.
- Las propuestas que estaban como archivos JSON (por ejemplo, P-0004 y P-0005 de `demo/autopartes`) ya no se leen: lo vigente está en la base. Hay que recrearlas con `req propuesta crear`.
