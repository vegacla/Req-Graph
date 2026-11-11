# Reglas para agentes

Reglas de trabajo para quien modifique este repositorio. Se leen antes de tocar código y se respetan siempre.

## 1. No poner código para sostener legacy

No se escribe código cuyo único fin sea mantener funcionando algo anterior: migraciones de datos o de esquema, compatibilidad con formatos viejos, alias o exportaciones de nombres que ya no existen, banderas de transición, ramas `if (versionVieja)`, ni parsers que reconstruyan un formato abandonado.

Cuando algo cambia, se cambia por completo: se actualizan todos los usos y se borra lo anterior. Los datos que quedaron en el formato viejo se regeneran desde su fuente (por ejemplo, repitiendo la extracción), no se convierten.

**Por qué:** el proyecto es joven y tiene pocos datos reales. El código de compatibilidad cuesta más de lo que protege, esconde la forma real del sistema y nunca se borra.

## Dónde está lo demás

- `docs/knowledge.md`: reglas de negocio y decisiones de diseño, con su porqué. Si se toma una decisión, se registra ahí.
- `docs/Modelo de datos.md`: dónde y cómo se guarda cada dato.
- `docs/Plan de refactor del backend.md`: arquitectura en capas y estado del refactor.
- `README.md`: instalación y uso.
