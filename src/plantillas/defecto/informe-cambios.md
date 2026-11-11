# {{titulo}}

**De:** {{desde.etiqueta}} · **A:** {{hasta.etiqueta}}

| Nuevos | Restaurados | Modificados | Eliminados |
| ---: | ---: | ---: | ---: |
| {{resumen.creados}} | {{resumen.restaurados}} | {{resumen.modificados}} | {{resumen.eliminados}} |

{{^hayCambios}}
Sin cambios entre ambos momentos.

{{/hayCambios}}
{{#grupos}}
## {{titulo}} ({{cantidad}})

{{#items}}
- **{{titulo}}** `{{id}}` — {{tipo}}{{#ruta}} en {{ruta}}{{/ruta}}
{{#movido}}
  - Movido de {{desde}} a {{hacia}}
{{/movido}}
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
### #{{id}} · {{fecha}} — {{motivo}}

{{#fuente}}
Fuente: `{{fuente}}`
{{/fuente}}
{{#propuesta}}
Propuesta: {{propuesta}}
{{/propuesta}}

{{#decisiones}}
- **{{pregunta}}** {{textoPregunta}} → {{#opcion}}{{id}}) {{texto}}{{/opcion}}{{#comentario}} — {{comentario}}{{/comentario}}{{#autor}} ({{autor}}){{/autor}}
{{/decisiones}}

{{/changesets}}
{{/hayChangesets}}
