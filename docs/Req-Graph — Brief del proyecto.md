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
| Cliente | Ver qué se acordó y qué cambió | Recibe un enlace de solo lectura o un informe de diferencias |
| Agente LLM | Leer y modificar el grafo de forma segura | Usa la CLI `req` y su skill: lee, propone, valida con dry-run y aplica |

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
4. **El LLM escribe y los humanos leen y aprueban.** No hay formularios de carga. La interfaz es para ver, buscar y comparar, y las herramientas de escritura están diseñadas para un agente.
5. **Herramientas pensadas para un LLM.** Hay una sola operación de escritura que recibe lotes y es atómica. Tiene dry-run, errores accionables, IDs legibles y salida compacta en texto con JSON opcional.
6. **Mover en vez de recrear.** Reorganizar el desglose nunca rompe la historia de un nodo.
7. **Simple primero.** Un archivo SQLite, sin dependencias en tiempo de ejecución, y el grafo proyectado en memoria. La complejidad se agrega solo cuando el uso la pide.

## Modelo conceptual

El grafo es la proyección de una secuencia de eventos. Cualquier estado pasado se reconstruye reproduciendo los eventos hasta ese punto.

| Concepto | Qué es | Ejemplo |
| --- | --- | --- |
| Nodo | Unidad con ID estable. Puede ser un **módulo** (agrupa) o una **tarea** (hoja verificable) | `M-PAGOS`, `T-0042` |
| Evento | Cambio inmutable sobre un nodo: crear, editar, mover, eliminar o restaurar | `T-0042` pasa de propuesto a aprobado |
| Changeset | Lote atómico de eventos con motivo, origen y autor | "Reunión 6-nov: cliente agrega retiro en tienda" |
| Baseline | Foto con nombre del grafo en un changeset | `alcance-v1` (firmado) |
| Momento | Punto en el tiempo para consultar: una baseline, un changeset o una fecha | `--at 2026-10-01` |
| Diferencia | Comparación entre dos momentos: creados, modificados, movidos, eliminados y restaurados | `req diff alcance-v1` |
| Relación *(futuro)* | Vínculo transversal entre nodos, también versionado | `depende_de`, `derivado_de`, `reemplaza` |

Campos de un nodo: tipo, título, descripción, estado, criterios de aceptación, etiquetas y padre. A futuro se suman estimación, prioridad, responsable y enlaces a sistemas externos.

## Arquitectura

Toda la lógica vive en una librería. La CLI, el servidor MCP y la API son capas delgadas encima, así que el agente y el visor ven siempre las mismas reglas.

&#91;embedded content: arquitectura · una librería, tres interfaces, un archivo\]

**Decisión (7-nov-2026): uso local.** Req-Graph corre en el computador de quien lo usa. El agente escribe únicamente por la CLI `req`, y no habrá servidor MCP por ahora. El visor se levanta en local (`req serve`, puerto 3000). Las ideas de servidor remoto, autenticación y HTTPS se descartaron: venían de una necesidad puntual de viaje. Si más adelante hace falta acceso remoto, se retoma desde cero.

Nota: el diagrama de arquitectura de arriba aún muestra un MCP y una API autenticada. Quedan fuera del alcance actual.

**Stack y despliegue.** TypeScript sobre Bun, SQLite embebido (`bun:sqlite`) y un visor en HTML y JavaScript sin dependencias. Se instala con `bun install` y `bun link`, que deja el comando `req` disponible. Cada proyecto guarda su grafo en un `req-graph.db`, que se respalda copiando el archivo.

## Alcance funcional

El MVP ya cubre el ciclo completo de escribir, versionar, consultar y ver el grafo. Lo que falta es lo que lo vuelve un producto para equipos: escritura remota, extracción desde transcripciones, estimaciones, integraciones y acceso controlado.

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
| Despliegue | API de escritura autenticada, servicio de arranque, autenticación del visor y HTTPS | Descartado: uso local |
| Agente | Flujo transcripción → changeset propuesto, con revisión humana antes de aplicar | En curso: propuestas con revisión y aprobación listas (`req propuesta`); falta probarlas con transcripciones reales |
| Núcleo | Varios clientes y varios proyectos por cliente, cada uno con su base, `imports/` y `exports/` (carpeta `workspace/` del repositorio, versionada junto con el código; el repositorio debe ser privado) | Hecho |
| Agente | `req importar`: el material de entrada queda en la carpeta del proyecto y su ruta sirve de `origen` | Hecho |
| Visor | Selector de proyecto y un solo visor para todo el workspace | Hecho |
| Visor | Informe de cambios en Markdown (`req exportar informe`), especificación (`spec`) y CSV | Hecho |
| Núcleo | Relaciones transversales: dependencias, derivaciones por división o fusión, reemplazos | Fase 2 |
| Núcleo | Estimación por tarea y totales por módulo y baseline; impacto del diff en esfuerzo | Fase 2 |
| Agente | Detección de contradicciones y huecos: temas mencionados sin tarea, criterios en conflicto | Fase 2 |
| Visor | Informe de cambios en PDF desde un diff | Fase 2 |
| Visor | Comentarios y aprobaciones del cliente sobre nodos o changesets | Fase 2 |
| Integración | Sincronización con Jira, Linear o GitHub Issues, manteniendo el vínculo al nodo | Fase 3 |
| Integración | Ingesta directa desde grabaciones, correo y documentos compartidos | Fase 3 |
| Núcleo | Usuarios, roles y registro de quién aprobó cada changeset | Fase 3 |

## Roadmap

El orden lo define el uso real: primero que un equipo pueda trabajar con Req-Graph de forma segura, después que ayude a controlar el alcance y al final que se conecte con las herramientas de ejecución.

&#91;embedded content: roadmap · 4 fases y 3 condiciones de paso\]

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
| Exponer requerimientos confidenciales del cliente | Todo corre en local y el visor no se expone a la red. Los `.db` están en `.gitignore`; no subirlos a repositorios públicos |
| Pérdida del archivo `.db` | Respaldos periódicos copiando el archivo; el repositorio no lo versiona |
| Escrituras concurrentes desde varios agentes | SQLite en modo WAL y changesets atómicos; si crece el uso, cola de escritura o Postgres |
| Rendimiento al reproducir muchos eventos | Hoy son milisegundos con miles de nodos. Si hace falta: snapshots periódicos y proyección incremental |
| Una tarea convertida en módulo conserva el prefijo `T-` | Aceptado a propósito para que los IDs sean estables; se puede pasar a un prefijo neutro |

**Preguntas abiertas**

- [x] ¿Dónde corre el agente que escribe? En local, por la CLI (resuelto el 7-nov-2026).
- [ ] ¿El cliente verá el visor (por ejemplo, en pantalla compartida) o solo recibirá informes?
- [ ] ¿Quién aprueba un changeset y queda registrado: basta con el autor o se necesita un flujo de aprobación?
- [x] ¿Un proyecto por instancia o varios? Varios: workspace con `clientes/<cliente>/<proyecto>/`, una base por proyecto (resuelto el 7-nov-2026).
- [ ] ¿Qué herramienta de gestión se integra primero (Jira, Linear, GitHub Issues)?
- [ ] ¿Cómo se estima: horas, puntos o tallas, y lo propone el agente o lo define el equipo?

## Estado actual y siguientes pasos

El MVP está en [github.com/vegacla/req-graph](https://github.com/vegacla/req-graph) con 15 tests pasando. Está instalado en local (Bun 1.4.4 y comando `req` global), con la skill copiada a `~/.claude/skills/req-graph` y datos de ejemplo en `demo/` (kickoff, baseline `alcance-v1` y una reunión de seguimiento). El visor corre en http://localhost:3000.

- [x] Instalar Bun y dejar el MVP funcionando en local, con ejemplos
- [x] Decidir dónde corre el agente que escribe: en local, por la CLI
- [ ] Probar el flujo completo con las transcripciones de un proyecto real y ajustar las convenciones de la skill
- [ ] Decidir si el cliente verá el visor o solo informes
- [x] Definir el flujo de revisión: propuestas pendientes que una persona aplica o rechaza (`req propuesta`)
