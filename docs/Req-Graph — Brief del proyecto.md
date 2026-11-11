# Req-Graph — Brief del proyecto

Nov 7, 2026 · @Claudio Vega

## Resumen

Req-Graph convierte lo que se conversa con un cliente en un desglose de requerimientos (módulos → tareas) que un LLM mantiene y que nunca pierde su historia. Cada nodo tiene una identidad estable y un historial propio, incluso después de eliminarse. Cada cambio queda atado a la reunión, el correo o el documento que lo originó.

Los humanos no cargan datos: conversan con el cliente, le pasan el material al agente y revisan. El agente lee el grafo, propone un lote de cambios, lo valida y lo aplica. El equipo y el cliente ven el resultado en un visor de solo lectura, donde pueden buscar, ver la historia de cada pieza y comparar el alcance actual contra el que se firmó.

## Problema

Los requerimientos nacen en conversaciones y se degradan en el camino al diseño. Las reuniones iniciales producen notas sueltas, y convertirlas en un desglose es trabajo manual que nadie mantiene al día.

- **Siempre se olvidan cosas.** El alcance cambia en cada reunión, y los cambios quedan en correos, chats o en la memoria de alguien.
- **Se pierde el porqué.** Meses después nadie sabe de dónde salió una tarea, quién la pidió ni qué se decidió sobre ella.
- **Lo descartado vuelve.** El cliente pide de nuevo algo que ya se había eliminado, y nadie recuerda que se descartó ni por qué.
- **No hay base para negociar.** Sin una foto del alcance firmado es difícil mostrar qué creció y justificar plazos o costos adicionales.
- **Las herramientas actuales no calzan.** Las planillas y los gestores de tareas sobrescriben el estado y pierden la historia. Los documentos no tienen estructura. Ninguno está pensado para que un LLM los mantenga.

## Visión y objetivos

La visión es que el alcance de un proyecto sea una fuente de verdad viva y auditable, que se actualiza sola a partir de lo que se conversa. Del lado humano, el trabajo se reduce a conversar y revisar.

Objetivos del producto completo:

1. **De la conversación al desglose sin trabajo manual.** Una transcripción, un correo o un acta se convierten en un changeset propuesto en minutos.
2. **Trazabilidad total.** Para cualquier nodo se puede responder qué es, de dónde salió, cómo cambió y por qué, incluso si ya no existe.
3. **Control del alcance.** Las baselines y las diferencias muestran qué entró, salió o cambió desde lo firmado, con impacto en estimación.
4. **Detección de olvidos y contradicciones.** El sistema advierte duplicados, requerimientos descartados que reaparecen, conflictos con lo existente y temas sin cubrir.
5. **Puente hacia la ejecución.** El desglose alimenta estimaciones, planificación y herramientas de gestión como Jira, Linear o GitHub Issues, sin perder la trazabilidad.

## Usuarios y casos de uso

| Usuario | Qué necesita | Cómo usa Req-Graph |
| --- | --- | --- |
| Jefe de proyecto o analista | Mantener el alcance al día y defenderlo ante el cliente | Pasa transcripciones al agente, revisa los changesets, crea baselines y presenta diferencias |
| Equipo de desarrollo | Saber qué construir y por qué | Busca tareas en el visor, lee criterios de aceptación e historial |
| Admin (jefe de proyecto) | Mantener el alcance al día y tomar las decisiones | Revisa propuestas, decide las preguntas del agente, dirige algunas al cliente, aprueba y gestiona usuarios |
| Cliente | Ver qué se acordó, qué cambió y aclarar dudas | Ve los proyectos que se le asignen y las preguntas que el admin le dirija; puede responderlas y comentar, pero sus respuestas no son decisiones: las confirma el admin |
| Agente LLM | Leer y modificar el grafo de forma segura | Usa la CLI `req` y su skill: lee, propone, hace preguntas cuando hay ambigüedad, y continúa en otra pasada a partir del estado en que quedó cada propuesta |

Casos de uso principales:

- **Kickoff.** Desde las notas de las primeras reuniones, el agente crea el desglose inicial y se fija la baseline "alcance-v1".
- **Reunión de seguimiento.** El agente lee la transcripción, detecta qué es nuevo, qué cambió y qué se descartó, y propone un changeset con el motivo y el origen.
- **Desglose progresivo.** Una tarea que resultó grande se convierte en módulo y se divide, sin cambiar de ID.
- **Auditoría.** "¿De dónde salió esto?" se responde con el historial del nodo.
- **Negociación de alcance.** La diferencia contra la baseline firmada muestra el crecimiento del proyecto, con estimación adjunta.
- **Viaje en el tiempo.** Se puede ver cómo estaba el alcance en cualquier fecha o en cualquier changeset.

## Principios de diseño

1. **La identidad se separa del contenido.** Un nodo tiene un ID estable que nunca cambia. Título, descripción, padre, tipo y estado son versiones que se acumulan.
2. **Nada se borra (append-only).** Cada cambio es un evento inmutable. Eliminar un nodo es un evento más: el nodo y su historia se conservan y se pueden restaurar.
3. **Todo cambio tiene un porqué.** Cada lote de cambios (changeset) lleva un motivo obligatorio y su origen: la reunión, el correo o el documento de donde salió.
4. **El LLM escribe y los humanos leen, deciden y aprueban.** No hay formularios de carga. La interfaz es para ver, buscar y comparar, y para resolver las preguntas que el agente deja. Las herramientas de escritura del grafo están diseñadas para un agente.
5. **Solo las decisiones llegan al grafo.** Los comentarios aclaran la idea y las respuestas del cliente informan, pero solo la decisión del admin se incorpora, en la siguiente pasada del agente.
6. **Herramientas pensadas para un LLM.** Hay una sola operación de escritura que recibe lotes y es atómica. Tiene dry-run, errores accionables, IDs legibles y salida compacta en texto con JSON opcional.
7. **Mover en vez de recrear.** Reorganizar el desglose nunca rompe la historia de un nodo.
8. **Simple primero.** Un archivo SQLite, sin dependencias en tiempo de ejecución, y el grafo proyectado en memoria. La complejidad se agrega solo cuando el uso la pide.

## Modelo conceptual

El grafo es la proyección de una secuencia de eventos. Cualquier estado pasado se reconstruye reproduciendo los eventos hasta ese punto.

| Concepto | Qué es | Ejemplo |
| --- | --- | --- |
| Nodo | Unidad con ID estable. Puede ser un **módulo** (agrupa) o una **tarea** (hoja verificable) | `M-PAGOS`, `T-0042` |
| Evento | Cambio inmutable sobre un nodo: crear, editar, mover, eliminar o restaurar | `T-0042` pasa de propuesto a aprobado |
| Changeset | Lote atómico de eventos con motivo, origen y autor | "Reunión 6-nov: cliente agrega retiro en tienda" |
| Propuesta | Changeset que el agente deja pendiente para revisión humana, con sus preguntas. Estados: `esperando-respuesta`, `revisar`, `lista`, y luego aplicada, rechazada o reemplazada | `P-0001` |
| Pregunta | Duda del agente, con alternativas o texto libre; sugiere si el cliente puede responderla | "¿El informe 10.1 y el reporte 13.11 son el mismo?" |
| Decisión | Respuesta del admin a una pregunta. Es lo único que pasa al grafo | "Mantener separados" |
| Respuesta del cliente y comentario | Información que orienta al agente; no es una decisión | "Para nosotros es lo mismo" |
| Baseline | Foto con nombre del grafo en un changeset | `alcance-v1` (firmado) |
| Momento | Punto en el tiempo para consultar: una baseline, un changeset o una fecha | `--at 2026-10-01` |
| Diferencia | Comparación entre dos momentos: creados, modificados, movidos, eliminados y restaurados | `req diff alcance-v1` |
| Relación *(futuro)* | Vínculo transversal entre nodos, también versionado | `depende_de`, `derivado_de`, `reemplaza` |

Campos de un nodo: tipo, título, descripción, estado, criterios de aceptación, etiquetas y padre. A futuro se suman estimación, prioridad, responsable y enlaces a sistemas externos.

## Arquitectura

Toda la lógica vive en una librería. La CLI y el visor son capas delgadas encima (el servidor MCP quedó descartado).

```mermaid
flowchart LR
    agente["Agente LLM<br/>(con la skill)"] -->|"lee y escribe"| cli["CLI req<br/>(acceso local de confianza)"]
    admin["Admin"] -->|"revisa y decide"| visor
    cliente["Cliente"] -->|"responde y comenta"| proxy["Proxy HTTPS<br/>(Caddy o cloudflared)<br/>solo si se expone"]
    proxy --> visor["Visor Vue<br/>req serve · 127.0.0.1:3000<br/>sesiones, roles y CSRF"]
    cli --> lib["Librería<br/>eventos, changesets, propuestas,<br/>consultas y diferencias"]
    visor -->|"lee el grafo; escribe solo<br/>respuestas, decisiones y comentarios"| lib
    lib --> db[("req-graph.db<br/>SQLite por proyecto<br/>append-only")]
    visor --> auth[("workspace/.req/<br/>usuarios y sesiones<br/>fuera de git")]
```

Una librería concentra las reglas, y la CLI y el visor son capas delgadas encima, así que el agente y el visor ven siempre lo mismo. El grafo solo cambia por la CLI.

**Decisión (7-nov-2026): uso local.** Req-Graph corre en el computador de quien lo usa. El agente escribe únicamente por la CLI `req`, y no habrá servidor MCP por ahora. El visor se levanta en local (`req serve`, puerto 3000).

**Actualización (9-nov-2026): preparado para abrirse.** Se planea abrir el visor a otras personas, así que la autenticación y los roles vuelven al alcance, sin MCP ni API de escritura del grafo. El diseño:

- **Roles:** `admin` y `cliente`. El cliente solo ve los proyectos que se le asignen y, dentro de ellos, las preguntas que el admin le dirija (no las propuestas completas ni los comentarios internos).
- **Escritura desde el visor:** limitada a respuestas, decisiones y comentarios. El grafo solo cambia por la CLI.
- **Credenciales:** usuarios y contraseñas (hash argon2id) y sesiones en una base propia fuera del git, en `workspace/.req/`, que ya se ignora. El workspace se versiona y no debe contener credenciales.
- **Red:** el servidor escucha solo en `127.0.0.1`. Para exponerlo se exige autenticación y HTTPS mediante un proxy (Caddy o cloudflared), con cookies seguras y protección CSRF.
- **CLI:** sigue siendo acceso local de confianza, como admin.

**Stack y despliegue.** TypeScript sobre Bun y SQLite embebido (`bun:sqlite`). El visor es una aplicación Vue 3 compilada con Vite+ (`web/ui/`): sus herramientas son solo de desarrollo y el servidor únicamente sirve el resultado (`web/ui/dist/`), así que en ejecución no hay dependencias. Se instala con `bun install` y `bun link`, que deja el comando `req` disponible; el visor se compila con `bun run web:install` y `bun run web:build`, y hay que repetir el build si cambia `web/ui/`. Cada proyecto guarda su grafo en un `req-graph.db`, que se respalda copiando el archivo.

## Alcance funcional

El MVP ya cubre el ciclo completo de escribir, versionar, consultar y ver el grafo, y además el flujo de propuestas con preguntas y decisiones. Lo que falta es lo que lo vuelve un producto para equipos: acceso controlado con roles, la interfaz para responder, estimaciones e integraciones.

| Área | Funcionalidad | Estado |
| --- | --- | --- |
| Núcleo | Eventos append-only en SQLite, protegidos por triggers | Hecho (MVP) |
| Núcleo | Changesets atómicos con dry-run, referencias temporales y validación con errores accionables | Hecho (MVP) |
| Núcleo | Advertencia de duplicados, incluidos nodos eliminados | Hecho (MVP) |
| Consulta | Árbol, detalle, historial por nodo, búsqueda sin tildes y log de changesets | Hecho (MVP) |
| Consulta | Baselines, viaje en el tiempo (`--at`) y diferencias (`--since`, `diff`) | Hecho (MVP) |
| Agente | CLI `req` con salida compacta y `--json`, más una skill con el flujo y las convenciones | Hecho (MVP) |
| Visor | Árbol y grafo, búsqueda, historial, comparación contra baseline y actualización en vivo | Hecho (MVP) |
| Despliegue | Instalación local con Bun, comando `req` global y visor en el puerto 3000 | Hecho |
| Agente | Servidor MCP con las mismas operaciones | Descartado por ahora: basta la CLI |
| Despliegue | API de escritura del grafo y servicio de arranque | Descartado: uso local |
| Seguridad | Usuarios admin y cliente, sesiones, permisos por proyecto, escucha solo en localhost, y HTTPS con proxy para abrirlo | Hecho |
| Agente | Preguntas del agente con alternativas, clasificación de las que puede responder el cliente, estados (`esperando-respuesta`, `revisar`, `lista`) y nueva pasada con `req propuesta revisar` y `--reemplaza` | Hecho (CLI) |
| Núcleo | Decisiones, respuestas del cliente y comentarios (tabla `anotaciones`, append-only); solo las decisiones llegan al grafo, y quedan en el motivo del changeset | Hecho (CLI) |
| Visor | Responder, decidir, comentar y redirigir preguntas desde el panel de Propuestas | Hecho |
| Visor | Ancho de paneles con el mouse y tamaño de letra por panel (A− / A+) | Hecho |
| Visor | Migración a Vue 3 con Vite+: componentes sin estilos, design tokens con tema claro y oscuro, árbol navegable con teclado, confirmaciones y toasts propios | Hecho |
| Agente | Flujo transcripción → changeset propuesto, con revisión humana antes de aplicar | En curso: propuestas con revisión y aprobación listas (`req propuesta`); falta probarlas con transcripciones reales |
| Núcleo | Varios clientes y varios proyectos por cliente, cada uno con su base, `imports/` y `exports/` (carpeta `workspace/` del repositorio, versionada junto con el código; el repositorio debe ser privado) | Hecho |
| Agente | `req importar`: el material de entrada queda en la carpeta del proyecto y su ruta sirve de `origen` | Hecho |
| Visor | Selector de proyecto y un solo visor para todo el workspace | Hecho |
| Visor | Informes desde plantillas (`req exportar`): cambios con su origen y decisiones, alcance firmado, especificación, trazabilidad y propuesta, en Markdown, HTML y PDF, más CSV | Hecho |
| Núcleo | Atributos por proyecto (clave y valor, con totales en los informes) y fuentes con hash: cada nodo dice de qué parte de qué documento salió | Hecho |
| Núcleo | La deliberación (propuestas, preguntas, triage, decisiones) en la base, con las decisiones enlazadas al changeset que las incorporó | Hecho |
| Núcleo | Relaciones transversales: dependencias, derivaciones por división o fusión, reemplazos | Fase 2 |
| Núcleo | Estimación por tarea y totales por módulo y baseline; impacto del diff en esfuerzo | Fase 2 |
| Agente | Detección de contradicciones y huecos: temas mencionados sin tarea, criterios en conflicto | Fase 2 |
| Visor | Comentarios del cliente también sobre nodos ya aplicados | Fase 2 |
| Integración | Sincronización con Jira, Linear o GitHub Issues, manteniendo el vínculo al nodo | Fase 3 |
| Integración | Ingesta directa desde grabaciones, correo y documentos compartidos | Fase 3 |
| Núcleo | Registro de quién aprobó cada changeset, con gestión de usuarios desde el visor | Fase 3 |

## Roadmap

El orden lo define el uso real: primero que un equipo pueda trabajar con Req-Graph de forma segura, después que ayude a controlar el alcance y al final que se conecte con las herramientas de ejecución.

```mermaid
flowchart LR
    f0["Fase 0 · MVP<br/>grafo versionado, CLI,<br/>visor, propuestas<br/>(hecha)"]
    f1["Fase 1 · Trabajo en equipo seguro<br/>roles, sesiones, preguntas<br/>y decisiones, visor Vue<br/>(hecha; falta uso real)"]
    f2["Fase 2 · Control del alcance<br/>estimación, relaciones,<br/>contradicciones y huecos"]
    f3["Fase 3 · Ejecución<br/>Jira, Linear o GitHub Issues,<br/>ingesta directa,<br/>registro de aprobaciones"]
    f0 --> f1
    f1 -->|"un proyecto real<br/>probado de punta a punta"| f2
    f2 -->|"estimación y huecos<br/>usados en una negociación"| f3
```

No hay fechas comprometidas. Cada fase empieza cuando se cumple la condición de la anterior, y el detalle de cada funcionalidad está en la tabla de alcance funcional.

## Métricas de éxito

El producto funciona si el alcance se mantiene al día sin esfuerzo y nadie pierde el porqué de una decisión. Las metas numéricas están por definir después de usarlo en un primer proyecto real.

| Métrica | Cómo se mide |
| --- | --- |
| Tiempo de reunión a grafo actualizado | Minutos entre tener la transcripción y el changeset aplicado |
| Changesets aceptados sin corrección | % de propuestas del agente que se aplican tal cual tras el dry-run |
| Requerimientos olvidados | Tareas que aparecen tarde y que sí se mencionaron en alguna reunión |
| Duplicados evitados | Advertencias de duplicado que terminaron en editar o restaurar en vez de crear |
| Trazabilidad | % de nodos con origen identificable en su historial (meta: 100 %) |
| Uso del visor | Personas del equipo y del cliente que lo abren cada semana |

## Riesgos y preguntas abiertas

**Riesgos**

| Riesgo | Mitigación |
| --- | --- |
| El agente interpreta mal una conversación e introduce requerimientos falsos | Dry-run obligatorio, revisión humana de changesets grandes, motivo y origen siempre visibles, y todo es reversible |
| El grafo se llena de ruido (tareas vagas o duplicadas) | Convenciones en la skill, advertencias de duplicados y la etiqueta `pendiente-confirmar` para lo ambiguo |
| Exponer requerimientos confidenciales del cliente | Hoy todo corre en local. Los `.db` del workspace se versionan, así que el repositorio debe ser privado. Antes de abrir el visor: autenticación, roles, permisos por proyecto, HTTPS y escucha solo en localhost |
| Una respuesta del cliente se trata como decisión | Solo el rol admin puede decidir; la respuesta del cliente queda marcada y no cuenta hasta que el admin la confirme |
| El cliente ve información interna (propuestas, comentarios) | Ve solo las preguntas que el admin le dirige, no las propuestas completas ni los comentarios internos |
| Credenciales dentro del repositorio | La base de usuarios vive en `workspace/.req/`, ignorada por git |
| El agente pierde preguntas o repite las ya decididas | `--reemplaza` rechaza una propuesta nueva que omita preguntas abiertas o repita decisiones; `aplicar` bloquea si hay preguntas sin resolver |
| Pérdida del archivo `.db` | El workspace está versionado en git (repositorio privado), que sirve de respaldo; los diffs de un `.db` son binarios, así que el historial legible está en `req log` y `req diff` |
| Escrituras concurrentes desde varios agentes | SQLite en modo WAL y changesets atómicos; si crece el uso, cola de escritura o Postgres |
| Rendimiento al reproducir muchos eventos | Hoy son milisegundos con miles de nodos. Si hace falta: snapshots periódicos y proyección incremental |
| Una tarea convertida en módulo conserva el prefijo `T-` | Aceptado a propósito para que los IDs sean estables; se puede pasar a un prefijo neutro |

**Preguntas abiertas**

- [x] ¿Dónde corre el agente que escribe? En local, por la CLI (resuelto el 7-nov-2026).
- [x] ¿El cliente verá el visor? Sí, con rol `cliente`: solo ve las preguntas que el admin le dirija (resuelto el 9-nov-2026).
- [x] ¿Quién decide y aprueba? El rol `admin`. Ninguna respuesta del cliente es una decisión (resuelto el 9-nov-2026).
- [ ] ¿El registro de quién aprobó cada changeset basta con el autor o se necesita un flujo de aprobación de varios pasos?
- [x] ¿Un proyecto por instancia o varios? Varios: workspace con `clientes/<cliente>/<proyecto>/`, una base por proyecto (resuelto el 7-nov-2026).
- [ ] ¿Qué herramienta de gestión se integra primero (Jira, Linear, GitHub Issues)?
- [ ] ¿Cómo se estima: horas, puntos o tallas, y lo propone el agente o lo define el equipo?

## Estado actual y siguientes pasos

El proyecto está en [github.com/vegacla/Req-Graph](https://github.com/vegacla/Req-Graph) (privado) con 123 tests del servidor y 400 del visor pasando. Está instalado en local (Bun 1.4.4 y comando `req` global), con la skill copiada a `~/.claude/skills/req-graph`. El workspace está en la carpeta `workspace/` del repositorio, con proyectos de ejemplo (`demo/autopartes`, `demo/intranet`) y el proyecto real `hospital-ancud/sgm`, cuyo anexo técnico ya se extrajo como propuesta. El visor (Vue 3, fusionado en `main`) corre en http://localhost:3000 tras `bun run web:build`.

- [x] Instalar Bun y dejar el MVP funcionando en local, con ejemplos
- [x] Decidir dónde corre el agente que escribe: en local, por la CLI
- [x] Migrar el visor a Vue 3 y fusionarlo en `main` (10-nov-2026)
- [x] Revisar a mano en un navegador lo que los tests no cubren: aspecto claro y oscuro, arrastre de la manija y del grafo, tooltips en los bordes, animaciones y diseño con menos de 900 px
- [ ] Probar el flujo completo con las transcripciones de un proyecto real y ajustar las convenciones de la skill
- [x] Decidir si el cliente verá el visor: sí, solo las preguntas dirigidas por el admin
- [x] Fase C: interfaz para responder, decidir, comentar y redirigir preguntas desde el visor
- [x] Fase D: usuarios admin y cliente, sesiones, permisos por proyecto, escucha en localhost y HTTPS
- [x] Volver a extraer el anexo de SGM con preguntas para las ambigüedades; rehecho el 10-nov con el esquema nuevo (atributos, fuentes y decisiones enlazadas)
- [x] Refactor del backend en capas, con esquema único, plantillas e informes en PDF (`Plan de refactor del backend.md`)
- [x] Definir el flujo de revisión: propuestas pendientes que una persona aplica o rechaza (`req propuesta`)
