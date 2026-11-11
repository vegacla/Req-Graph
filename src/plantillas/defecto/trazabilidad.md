# {{titulo}}

_Alcance: {{momento.etiqueta}}_

**{{resumen.conFuente}}** de {{resumen.total}} requerimientos tienen fuente ({{resumen.porcentaje}} %).

{{#fuentes}}
## `{{ruta}}`

{{#tipo}}
Tipo: {{tipo}} · SHA-256: `{{sha256}}`

{{/tipo}}
| Referencia | Requerimiento | Cita |
| --- | --- | --- |
{{#nodos}}
| {{ref}} | `{{id}}` {{titulo}} | {{cita}} |
{{/nodos}}

{{/fuentes}}
{{#haySinFuente}}
## Sin fuente ({{resumen.sinFuente}})

{{#sinFuente}}
- `{{id}}` {{titulo}}
{{/sinFuente}}
{{/haySinFuente}}
