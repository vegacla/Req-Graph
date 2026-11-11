# Req-Graph — Refactor del backend

Nov 10, 2026

El refactor llevó el backend al modelo de `Modelo de datos.md` y lo ordenó en capas, como el visor. Está terminado y fusionado en `main`; este documento resume cómo quedó y qué se hizo en cada fase. Las decisiones y su porqué están en `knowledge.md`.

## 1. Arquitectura

Dependencias en una sola dirección, comprobadas por `test/arquitectura.test.ts`:

```
src/
  dominio/      reglas puras: modelo, grafo, validación de changesets, propuestas, consultas, atributos
  datos/        SQLite: esquema único, store y repositorios (propuestas, fuentes)
  servicios/    casos de uso y la fachada Proyecto: aplicar, propuestas, consultas, informes, resumen
  normalizacion/ original → Markdown, determinista (PDF, Word, Markdown, texto, subtítulos, correo, HTML)
  plantillas/   motor, Markdown a HTML, PDF y las plantillas incluidas
  workspace/    proyectos, imports/exports; usuarios y sesiones
  contrato/     tipos de la API que comparten el servidor y el visor
  interfaces/
    cli/        un módulo por comando, contexto y formato de salida
    http/       rutas, política de permisos, vistas por rol, sesión y estáticos
```

| Capa | Puede importar | No puede importar |
|---|---|---|
| `dominio` | nada del proyecto, salvo tipos | `datos`, `servicios`, `interfaces`, `bun:*`, `node:*` |
| `datos` | `dominio` | `servicios`, `interfaces` |
| `plantillas`, `normalizacion`, `workspace`, `contrato` | `dominio` | el resto |
| `servicios` | `dominio`, `datos`, `workspace`, `plantillas`, `normalizacion` | `interfaces` |
| `interfaces` | `servicios`, `contrato`, `dominio`, `workspace` | `datos` |

Las interfaces usan solo la fachada `Proyecto` (`src/servicios/proyecto.ts`) y no tocan la base. El visor importa los tipos del servidor solo desde `src/contrato`.

## 2. Fases

| Fase | Resultado |
|---|---|
| 0. Red de seguridad | `test/caracterizacion.test.ts` ejecuta la CLI real y la API HTTP sobre un workspace temporal y compara su salida con `test/golden/caracterizacion.json`. Cuando un cambio altera la salida a propósito, se regenera con `UPDATE_GOLDEN=1` y se revisa el diff |
| 1. Dominio puro | modelo, grafo, texto, consultas y la planificación de changesets pasan a `dominio/`; `aplicar` queda como una capa fina que escribe |
| 2. Capa de datos | esquema en `src/datos/`, con `PRAGMA user_version` |
| 3. Propuestas en la base | preguntas, triage, operaciones y estados en filas; el JSON del agente se archiva con su hash |
| 4. Fuentes, atributos y referencias | `req importar` registra la fuente; los nodos tienen `atributos` y `fuentes`; el changeset tiene `fuente` |
| 5. Decisiones por referencia | `decisiones_incorporadas`; el motivo queda limpio; se elimina `cs-NNNN.json` y el parser del visor |
| 6. Servicios y CLI | la CLI se divide en un módulo por comando y usa la fachada `Proyecto` |
| 7. HTTP | rutas, política de permisos, vistas por rol, sesión y estáticos separados; tipos en `contrato/` |
| 8. Plantillas y PDF | motor, Markdown a HTML, PDF con Edge o Chrome, cinco informes con atributos y fuentes |
| 9. Cierre | SGM y las demos regenerados con el esquema nuevo; skill, README, brief y `knowledge.md` al día |

## 3. Diferencias con lo que se propuso

- **Sin migraciones.** El plan pensaba rechazar las bases antiguas, y una fase intermedia las actualizaba sola; se quitó (regla 1 de `AGENTS.md`). Hay un único esquema y una base distinta se rechaza. Los datos se regeneraron desde sus fuentes con un script de un solo uso.
- **Sin `version` en el formato de entrada.** No hay un formato anterior que distinguir.
- **Las anotaciones de una pregunta abierta se copian** a la propuesta siguiente (con el mismo `hilo`) en lugar de leerse por `(hilo, pregunta)`.
- **Los modelos de los informes viven en `servicios/`**, no en `plantillas/`, porque necesitan la base; `plantillas/` solo tiene el motor, la conversión y el PDF.
- **Plantillas por proyecto y por workspace**, además de las incluidas.

## 4. Fuera de alcance

Servidor MCP o API de escritura del grafo (descartados), relaciones transversales entre nodos, estimaciones e integraciones con Jira, Linear o GitHub (fases 2 y 3 del roadmap).
