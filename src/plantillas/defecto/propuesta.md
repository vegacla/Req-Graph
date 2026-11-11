# {{titulo}}

**Estado:** {{estado}}{{#fase}} · **Fase:** {{fase}}{{/fase}} · **Creada:** {{creada}}{{#autor}} · **Autor:** {{autor}}{{/autor}}

{{#origen}}
**Origen:** `{{origen}}`
{{/origen}}
{{#fuente}}
**Fuente:** `{{fuente}}`
{{/fuente}}

La propuesta trae {{cantidadOps}} operaciones.

{{#nota.resumen}}
{{nota.resumen}}

{{/nota.resumen}}
{{#nota.hayCriterios}}
**Criterios**

{{#nota.criterios}}
- {{.}}
{{/nota.criterios}}

{{/nota.hayCriterios}}
{{#nota.hayPendientes}}
**Pendientes**

{{#nota.pendientes}}
- {{.}}
{{/nota.pendientes}}

{{/nota.hayPendientes}}

{{#hayErrores}}
## Errores

{{#errores}}
- {{mensaje}}
{{/errores}}

{{/hayErrores}}
{{#hayPreguntas}}
## Preguntas

{{#preguntas}}
### {{id}} · {{estado}} · para {{asignadaA}}

{{texto}}

{{#contexto}}
_Contexto: {{contexto}}_

{{/contexto}}
{{#opciones}}
- {{id}}) {{texto}}
{{/opciones}}
{{#decision}}
**Decisión:** {{decision}}

{{/decision}}
{{#respuestasCliente}}
- Respuesta del cliente (no es una decisión): {{.}}
{{/respuestasCliente}}
{{#comentarios}}
- Comentario de {{autor}}: {{texto}}
{{/comentarios}}

{{/preguntas}}
{{/hayPreguntas}}
{{#hayAvisos}}
## Avisos de parecido

{{#avisos}}
- {{mensaje}} — **{{veredicto}}**{{#nota}}: {{nota}}{{/nota}}
{{/avisos}}

{{/hayAvisos}}
{{#hayCambios}}
## Cambios

{{#cambios}}
- {{accion}} `{{id}}` {{titulo}} — {{detalle}}
{{/cambios}}
{{/hayCambios}}
