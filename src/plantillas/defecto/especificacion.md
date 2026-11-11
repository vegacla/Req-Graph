# {{titulo}}

_Alcance: {{momento.etiqueta}}_

{{#hayTotales}}
## Totales

{{#totales}}
- **{{clave}}**: {{suma}} ({{nodos}} nodos)
{{/totales}}
{{#distribucion}}
- **{{clave}}**: {{lista}}
{{/distribucion}}

{{/hayTotales}}
{{#nodos}}
{{h}} {{titulo}} `{{id}}`

_{{meta}}_

{{#descripcion}}
{{descripcion}}

{{/descripcion}}
{{#hayAtributos}}
{{#atributos}}
- {{clave}}: {{valor}}
{{/atributos}}

{{/hayAtributos}}
{{#hayFuentes}}
**Fuentes**

{{#fuentes}}
- {{ref}} — `{{ruta}}`{{#cita}} «{{cita}}»{{/cita}}
{{/fuentes}}

{{/hayFuentes}}
{{#hayCriterios}}
**Criterios de aceptación**

{{#criterios}}
- {{.}}
{{/criterios}}

{{/hayCriterios}}
{{/nodos}}
