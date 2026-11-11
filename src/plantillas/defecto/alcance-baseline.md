# {{titulo}}

**Alcance firmado:** {{baseline.nombre}} (changeset #{{baseline.changeset}}, {{baseline.fecha}}){{#baseline.descripcion}} — {{baseline.descripcion}}{{/baseline.descripcion}}

| | Módulos | Tareas |
| --- | ---: | ---: |
| Al firmar | {{conteo.base.modulos}} | {{conteo.base.tareas}} |
| Actual | {{conteo.actual.modulos}} | {{conteo.actual.tareas}} |
| Diferencia | {{conteo.deltaModulos}} | {{conteo.deltaTareas}} |

{{#hayTotales}}
## Totales de atributos

{{#totales}}
- **{{clave}}**: {{suma}} (al firmar: {{base}}; diferencia: {{delta}})
{{/totales}}
{{#distribucion}}
- **{{clave}}**: {{lista}}
{{/distribucion}}

{{/hayTotales}}
## Cambios desde la firma

| Nuevos | Restaurados | Modificados | Eliminados |
| ---: | ---: | ---: | ---: |
| {{resumen.creados}} | {{resumen.restaurados}} | {{resumen.modificados}} | {{resumen.eliminados}} |

{{^hayCambios}}
Sin cambios desde la firma.

{{/hayCambios}}
{{#grupos}}
### {{titulo}} ({{cantidad}})

{{#items}}
- **{{titulo}}** `{{id}}` — {{tipo}}{{#ruta}} en {{ruta}}{{/ruta}}
{{#campos}}
  - {{campo}}: ~~{{antes}}~~ → {{despues}}
{{/campos}}
{{#historial}}
  - _{{fecha}} · #{{changeset}}: {{motivo}}{{#razon}} ({{razon}}){{/razon}}_
{{/historial}}
{{/items}}

{{/grupos}}
{{#hayChangesets}}
## Origen de los cambios

{{#changesets}}
- #{{id}} · {{fecha}} — {{motivo}}{{#fuente}} (fuente: `{{fuente}}`){{/fuente}}
{{#nota.resumen}}
  - {{nota.resumen}}
{{/nota.resumen}}
{{#nota.pendientes}}
  - Pendiente: {{.}}
{{/nota.pendientes}}
{{#decisiones}}
  - **{{pregunta}}** {{textoPregunta}} → {{#opcion}}{{id}}) {{texto}}{{/opcion}}{{#comentario}} — {{comentario}}{{/comentario}}
{{/decisiones}}
{{/changesets}}
{{/hayChangesets}}
