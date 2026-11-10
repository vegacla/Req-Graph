# Plan: migrar el visor a Vue 3 con Vite+

Hoy el visor es un archivo, `web/index.html`, de unas 950 líneas con CSS, HTML y JavaScript mezclados, que reconstruye el DOM con `innerHTML`. Este plan lo migra por completo a Vue 3 con Vite+ (el toolchain unificado de VoidZero, comando `vp`), con cuatro reglas que se pueden comprobar con tests:

1. **Los componentes no tienen estilos.** Ningún `.vue` contiene `<style>`, `style=` ni `:style`. Solo aplican clases y atributos.
2. **Todo el aspecto sale de design tokens**, con un tema claro y uno oscuro definidos en un único archivo fuente.
3. **Los datos están separados de la presentación.** Una capa de API y de dominio, sin Vue ni DOM, alimenta a componentes que solo reciben props y emiten eventos.
4. **Se migra todo junto, en una rama.** El visor actual (`web/index.html`) sigue en `main` y funcionando hasta que la rama alcance la paridad completa. No hay dos interfaces conviviendo en el servidor. Dentro de la rama el trabajo se hace por fases, y cada una deja el build y los tests en verde.

## 1. Arquitectura

```
Capa            Qué hace                                    Conoce Vue   Conoce el DOM
──────────────  ──────────────────────────────────────────  ───────────  ─────────────
api/            fetch, CSRF, 401, tipos de las respuestas   no           no
domain/         reglas puras: jerarquía, diff, layout del   no           no
                grafo, fases de propuesta, avisos
viewmodels/     dominio → datos listos para mostrar         no           no
stores/         estado reactivo y casos de uso (polling,    sí           no
                preferencias, sesión, propuestas)
containers/     conectan stores con componentes             sí           no
components/     presentación pura: props ↓, eventos ↑       sí           no
styles/         tokens y CSS de cada componente             —            —
```

Reglas de dependencia, verificadas por un test que revisa los imports:

- `components/` **no importa** `api/`, `stores/` ni `domain/`. Recibe todo por props.
- `domain/` y `viewmodels/` **no importan** Vue ni tocan `document` ni `window`.
- Solo `containers/` y `stores/` saben de la red.

### Stack

| Pieza | Elección | Por qué |
|---|---|---|
| Framework | Vue 3, `<script setup>`, TypeScript | Un solo lenguaje con el servidor (Bun + TS) y tipos compartidos |
| Toolchain | **Vite+** (`vp`): Vite, Rolldown, Vitest, Oxlint y Oxfmt en un solo comando, con `@vitejs/plugin-vue` | Un único punto de entrada para desarrollo, build, tests, lint y formato. Las plantillas se precompilan, así que no hace falta `eval` y la CSP puede **endurecerse** |
| Gestor de paquetes | Bun (`bun install`), que `vp` envuelve | El resto del proyecto ya usa Bun |
| Estado | Composables con `reactive`, sin Pinia | El estado cabe en 10 módulos pequeños; una dependencia menos. La caché de datos del servidor se delega **más adelante** a TanStack Query (ver la sección 5) |
| Rutas | Ninguna | La URL ya es `/p/<cliente>/<proyecto>/?at=&since=&sel=&vista=`; la lee `useUrlState` |
| Tests | `vp test` (Vitest) + `@vue/test-utils` + happy-dom + `vitest-axe` | Compila SFC, a diferencia de `bun test`. Sin pruebas de navegador (Playwright queda fuera) |
| Tipos | `vue-tsc` como `devDependency`, ejecutado con `vp run` | No se asume que Vite+ revise los tipos de los `.vue` |
| Runtime | Todo es `devDependency`. `dist/` es estático | El servidor sigue sin dependencias en producción |

## 2. Design tokens y temas

**Una sola fuente de verdad:** `web/tokens/tokens.json`, en tres niveles.

1. **Primitivos:** rampas de color (neutro, índigo, verde, ámbar, azul, rojo), escala de espaciado, radios, tamaños de letra, sombras, duraciones, capas z. No se usan directamente en los componentes.
2. **Semánticos:** el significado, con valor para `light` y para `dark`. Es lo que usan los estilos.
3. **De componente:** `--rg-button-bg`, `--rg-chip-fg`… definidos en el CSS del componente, referenciando semánticos.

`scripts/build-tokens.ts` (Bun) genera `web/src/styles/generated/tokens.css`. Los tests fallan si:

- un token semántico existe en un tema y no en el otro;
- un par texto/fondo no cumple contraste WCAG AA (4.5:1) en alguno de los dos temas;
- el CSS generado está desactualizado respecto del JSON.

### Mapa de los colores actuales a tokens semánticos

| Hoy | Token semántico | Nota |
|---|---|---|
| `--bg` | `color.bg.canvas` | |
| `--panel` | `color.bg.surface` | |
| `--soft` | `color.bg.subtle` | |
| `--ink` / `--muted` / `--task` | `color.text.primary` / `.muted` / `.secondary` | |
| `--line` | `color.border.default` | |
| `--mod` / `--mod-soft` | `color.accent.default` / `.subtle` | módulos y enlaces |
| `--sel` | `color.focus.ring` y `color.selection.border` | hoy comparten valor por casualidad |
| `--nuevo` | `color.status.added.{fg,bg}` | |
| `--mod2` | `color.status.modified.{fg,bg}` | **hoy se usa también** para avisos y para el botón primario |
| `--movido` | `color.status.moved.{fg,bg}` | |
| `--elim` | `color.status.removed.{fg,bg}` | |
| (nuevo) | `color.warning.*` y `color.action.primary.*` | separa los usos que hoy comparten `--mod2` |

Además: `space.1…8`, `radius.sm/md/lg`, `font.size.xs…lg`, `font.family.sans/mono`, `shadow.1/2/3`, `size.control.h`, `z.popover/tooltip/modal/toast`.

Para el switch, el diálogo y los toasts se agregan: `color.status.success.*`, `color.status.info.*`, `color.status.danger.*` (cada uno con `fg`, `bg` y `border`), `color.overlay.scrim`, `color.switch.{track-off,track-on,thumb}`, `motion.duration.fast/base` y `motion.easing.standard`. Con `prefers-reduced-motion`, las duraciones se reducen a 0 desde un solo lugar.

### Temas

- `:root` define el tema claro y `[data-theme="dark"]` el oscuro. Sin atributo (modo **Auto**), manda `prefers-color-scheme`.
- Los tokens declaran `color-scheme` para que los controles nativos (select, checkbox, scrollbars) adopten el tema.
- `ThemeSwitch` (Auto / Claro / Oscuro) en la cabecera, guardado en `localStorage` (`req.tema`).
- Un script mínimo y **externo** (`/theme-init.js`) fija `data-theme` antes del primer pintado, sin parpadeo. Al ser externo, la CSP no necesita `'unsafe-inline'` para scripts.
- El grafo SVG también usa los tokens, a través de clases (`fill`, `stroke`). No hay colores en TypeScript.

## 3. Estilos fuera de los componentes

```
web/src/styles/
  index.css                 orden de capas: @layer tokens, base, layout, components, states
  generated/tokens.css      generado, no se edita
  base.css                  reset, tipografía, foco visible
  layout/                   app-shell.css, panes.css, splitter.css
  components/               un archivo por componente: button.css, chip.css, tree-node.css…
```

- **Convención de clases:** BEM con prefijo `rg-` (`rg-button`, `rg-button--primary`, `rg-tree-node__caret`). Las variantes y estados van en clases o `data-*`.
- **Valores dinámicos sin `style`:** hay tres casos (ancho del panel, escala de letra por panel, posición del tooltip). Un único composable, `useCssVars`, los escribe como variables CSS con `setProperty` (el CSSOM no lo bloquea la CSP). La geometría del grafo usa atributos SVG (`x`, `y`, `transform`).
- **Guardas con tests:**
  - ningún `.vue` contiene `<style`, ` style=` ni `:style`;
  - toda clase `rg-*` usada en un componente existe en el CSS, y toda clase del CSS se usa;
  - no hay colores literales (`#…`, `rgb(`) fuera de `tokens.json`.

## 4. Componentes extraídos de la interfaz actual

**Convención:** los de `components/` son presentacionales. Los de `containers/` conectan los stores. Entre paréntesis, de dónde sale cada uno en `web/index.html`.

### Primitivos (`components/ui/`)

| Componente | Origen actual |
|---|---|
| `Button` (variantes: `default`, `primary`, `ghost`) | `.pq button`, `.btn-prop`, `.fz button`, `.sesion button` |
| `Chip` (variantes: `estado`, `etiqueta`, `diff`, `aviso`) | `.chip`, `.marcaD`, etiquetas `#…` |
| `SegmentedControl` | `.seg` (Árbol / Grafo) |
| `SelectField`, `TextField`, `TextAreaField`, `RadioGroup` | `.ctrl select`, `#yoAutor`, `.pq textarea`, `.op` |
| `SwitchField` (**reemplaza a todos los checkbox**) | `#elim` («eliminados») y `#crudo` («Mostrar los avisos de parecido que el agente descartó») |
| `Dialog` (base modal) | — (hoy no existe) |
| `ConfirmDialog` | — (hoy no se confirma nada) |
| `PromptDialog` | `prompt()` de «Comentar la propuesta» |
| `Toast` + `ToastRegion` | `alert()` de errores y los `.msg` de fallos del servidor |
| `Kbd` | `.ayuda kbd` |
| `Tooltip` (con `Teleport`; abre con hover y foco) | `#tip` y su lógica `mostrarTip` |
| `Notice` (variantes: `info`, `warning`, `danger`) | `.aviso.elim`, `.aviso.cambio`, `.msg` |
| `EmptyState`, `LoadingState`, `ErrorState` | `.vacio`, «Cargando…», catch de errores |
| `Icon` (`caret`, `search`) | `CARET` y el SVG de búsqueda |

### Estructura y cabecera (`components/layout/` y `components/header/`)

| Componente | Origen actual |
|---|---|
| `AppShell` | `body` (grid de cabecera y `main`) |
| `AppHeader` | `<header>` |
| `Pane` (barra con título y control de letra) | `.pnl` + `.barra` |
| `PaneSplitter` | `#manija` y `iniciarManija` |
| `FontSizeControl` | `.fz` y `iniciarFuentes` |
| `BrandMark` | `.marca` |
| `ProjectSelect` | `#proyecto` |
| `SearchBox` + `SearchResults` | `.buscador`, `buscar`, `pintarResultados` |
| `MomentSelect` (se usa dos veces: Ver y Comparar) | `#at`, `#since`, `llenarSelectores` |
| `ProposalsButton` | `#btnProp` |
| `SessionMenu` | `#sesion`, `cargarYo`, «Salir» |
| `ThemeSwitch` (**nuevo**) | — |
| `LiveIndicator` + `SummaryText` | `.vivo`, `#resumen` |

### Panel izquierdo (`components/graph/`)

| Componente | Origen actual |
|---|---|
| `DiffLegend` | `.leyenda` |
| `TreeView` + `TreeNode` (recursivo) | `render`, `filaHTML`, `.fila`, `.caret`, `.cuenta` |
| `GraphView` | `renderGrafo`, `#svgwrap` |
| `GraphNode`, `GraphEdge`, `GraphToggle` | las cajas y enlaces del SVG |
| `ZoomControls` | `.zoom` |
| composable `useGraphViewport` | `aplicarZoom`, `ajustar`, `centrarEn`, `interaccionGrafo` |

### Panel de detalle (`components/detail/`)

| Componente | Origen actual |
|---|---|
| `NodeHeader` + `Breadcrumbs` | `.meta`, `<h2>`, `.migas` |
| `DescriptionSection`, `CriteriaList`, `TagList` | secciones de `renderPanel` |
| `ChildrenList` | «Contiene (n)» |
| `HistoryTimeline` + `HistoryEvent` | `eventoHTML`, `.linea`, `.ev` |
| `FieldChange` + `NodeRef` | `valor`, `.camb`, `.antes` / `.desp` |
| `HelpPanel` | `.ayuda` (cuando no hay nodo elegido) |

### Propuestas (`components/proposals/`)

| Componente | Origen actual |
|---|---|
| `ProposalsPanel` | `renderPanelPropuestas` y `pintarPropuestas` |
| `ProposalCard` | `propHTML`, `.prop` |
| `ChangeList` | lista de `cambios` |
| `NoticeList` + `NoticeItem` (veredicto distintos / solape) | `avisosHTML` |
| `QuestionCard` | `preguntasHTML`, `.pq` |
| `AffectedItems` + `ItemLink` | `refsHTML`, `a.ref` |
| `DecisionBlock`, `ClientAnswer`, `CommentItem` | `.dec`, `.resp`, `.com` |
| `AnswerForm` (modo nuevo / modo editar) | opciones, `textarea` y botones |
| `CliCommand` | `.cmd` |
| `SignAsField` | «Firmas como» (solo en acceso local sin usuarios) |

### Containers (`containers/`)

`TreeContainer`, `GraphContainer`, `DetailContainer`, `ProposalsContainer`, `HeaderContainer`, `FeedbackHost`, `LoginView`. Solo leen stores y pasan props.

`FeedbackHost` se monta una vez en `AppShell`. Conecta `useToasts` con `ToastRegion` y `useConfirm` con `ConfirmDialog` y `PromptDialog`, de modo que ninguna pantalla tiene que declarar sus diálogos.

### Login (`LoginView`)

Segundo punto de entrada de Vite (`login.html`), con los mismos primitivos y tokens. Hoy tiene su propio CSS y sus propios colores.

### Switch, confirmación y toasts

**`SwitchField`** reemplaza a los dos checkbox actuales («eliminados» y «avisos descartados»). Es un `<input type="checkbox" role="switch">` nativo, así que conserva teclado (espacio), foco y lectura por lector de pantalla, con `aria-checked` y una etiqueta asociada. Lleva etiqueta a la derecha y una descripción opcional. Sus tokens (`color.switch.*`) tienen valor en ambos temas, y su animación respeta `prefers-reduced-motion`. No quedan checkbox sueltos en la interfaz.

**`Dialog`, `ConfirmDialog` y `PromptDialog`**:

- `Dialog` se construye sobre el elemento `<dialog>` nativo con `showModal()`: atrapa el foco, cierra con `Esc`, deja inerte el fondo y devuelve el foco a quien lo abrió. Sin librería.
- `ConfirmDialog` recibe `titulo`, `mensaje`, `confirmar`, `cancelar` y `variante` (`normal` o `destructiva`). En la destructiva, el foco inicial va al botón Cancelar.
- `PromptDialog` es lo mismo con un campo de texto, para reemplazar el `prompt()` del navegador.
- Se usan con una API imperativa que devuelve una promesa: `if (await confirm({ ... })) { … }`. La implementa `useConfirm` y la dibuja `FeedbackHost`.

Dónde se pide confirmación:

| Acción | Por qué confirma |
|---|---|
| **Dirigir una pregunta al cliente** | Es lo único que expone contenido a otra persona. El mensaje aclara qué verá el cliente y qué no (ni tu decisión ni los comentarios internos) |
| **Guardar un cambio en una decisión ya tomada** | Reemplaza la decisión vigente. La anterior queda en el historial, y si el agente ya la había incorporado hará falta otra pasada |
| **Salir con borradores sin enviar** | Se perdería lo escrito |

No piden confirmación las acciones reversibles: recoger una pregunta, comentar, decidir una pregunta abierta o cambiar de proyecto.

**`Toast` y `ToastRegion`**:

- `ToastRegion` es una región `aria-live="polite"`, y los errores usan `role="alert"`. Variantes: `success`, `info`, `danger`.
- Los de éxito se cierran solos a los 4 s y se pausan con el mouse o el foco. Los de error **no se cierran solos**, muestran el mensaje del servidor y tienen botón de cierre.
- Cola con un máximo de 3 visibles, y los mensajes idénticos seguidos se agrupan.
- Sustituyen a los `alert()` y a los mensajes de error sueltos. Los errores de validación de un formulario («elige una opción») siguen **en línea**, junto al campo.
- Se emiten con `useToasts().success('Decisión guardada en Q2')`, y los textos viven en `ui/labels.ts`.

Mensajes previstos: decisión guardada, respuesta registrada, comentario agregado, pregunta dirigida al cliente o devuelta al admin, y errores de red o de servidor.

## 5. Datos y estado

### `api/`

- `client.ts`: `fetch` con prefijo de proyecto, cabecera `x-csrf`, redirección a `/login` en 401 y errores tipados.
- `types.ts`: tipos de las respuestas (estado, grafo, nodo, historial, propuesta, pregunta, aviso, ítem). Reutiliza los tipos de `src/model.ts` y `src/propuestas.ts` con `import type`.
- `endpoints.ts`: una función `async` por endpoint, sin estado.
- `keys.ts`: fábrica de claves de consulta (`['grafo', ref, at, since]`, `['propuestas', ref]`, `['historial', ref, id]`…).

**Camino a TanStack Query.** Hoy `useGraph` y `useProposals` hacen la carga, el polling de 3 s y la recarga tras cada acción. Eso es exactamente lo que resuelve TanStack Query (`refetchInterval`, invalidación tras mutaciones, estados `loading` y `error`). Para que el cambio sea barato, el plan fija tres cosas desde el principio:

1. `endpoints.ts` y `keys.ts` no conocen ningún store, así que se reutilizan tal cual como `queryFn` y `queryKey`.
2. Los stores solo exponen datos y acciones (`grafo`, `propuestas`, `responder()`…), y los containers no saben cómo se obtienen.
3. Tras cada acción se llama a un único `refrescar(clave)`, que hoy vuelve a pedir los datos y mañana será `invalidateQueries`.

Con eso, la adopción se limita a reescribir el interior de esos dos stores. Los componentes y los containers no cambian.

### `domain/` (puro, sin Vue)

Porta la lógica que hoy vive mezclada con el DOM:

- jerarquía: `hijosVisibles`, `ruta`, `contarTareas`;
- diff: `estadoDiff`;
- layout del grafo: `layout`;
- propuestas: filtro de avisos por veredicto, fase, `numeroItem`;
- formato de fechas.

### `viewmodels/`

Convierten dominio en datos listos para pintar. Por ejemplo, `toTreeRowVM(nodo, ctx)` devuelve `{ id, titulo, caret, estadoChip, marcaDiff, cuenta, seleccionado }`. Las plantillas no deciden nada. Las etiquetas (`ETQ`, `OPS`, `FASES`) viven en `ui/labels.ts`.

### `stores/` (composables)

`useSession`, `useWorkspace`, `useGraph` (carga, polling cada 3 s, `at`/`since`), `useSelection`, `useProposals` (lista, preguntas en edición, borradores), `usePreferences` (localStorage y URL), `useTheme`, `useLayoutPrefs`, `useToasts` y `useConfirm`.

**Compatibilidad:** las claves de `localStorage` (`req.*`) se mantienen tal cual, para que nadie pierda sus preferencias. La URL sigue mandando sobre lo guardado.

**Mejora de paso:** al ser reactivo, el borrador de una respuesta ya no se pierde cuando se reabre otra pregunta o llega un cambio por el polling.

## 6. Cambios en el servidor

- **`servidor.ts`** sirve `web/dist/` (HTML con `no-store`; los assets con nombre con hash, `immutable`). Si falta `dist/`, responde con un mensaje que indica `vp build`.
- **CSP más estricta:** `script-src 'self'` y `style-src 'self'`, sin `'unsafe-inline'`. El visor actual necesita `'unsafe-inline'`; el nuevo no.
- **Sin interruptor de transición:** en la rama, el servidor sirve `dist/` desde la primera fase. `main` conserva la interfaz actual hasta el merge, y en el merge se borra `web/index.html`.
- **Scripts del proyecto** (en `package.json`, delegando en `vp`): `bun run web:dev` (`vp dev`, con proxy a `:3000`), `bun run web:build` (`vp build`), `bun run web:test` (`vp test`), `bun run web:check` (`vp check`: lint y formato) y `bun run web:tokens` (generador de tokens).

## 7. Fases

Cada fase termina con el build y los tests en verde, y se integra con un commit en la rama. El tamaño es relativo: S es menos de un día de trabajo, M son uno o dos días y L varios.

| Fase | Entrega | Tamaño |
|---|---|---|
| **0. Base** | Rama `vue-viewer`. Paquete `web/` con Vite+, TS y `vue-tsc`. `dist/` servido por el servidor. Scripts. Guardas del repositorio (sin estilos en `.vue`, reglas de imports). **Verificaciones de Vite+** de la sección 11 | S |
| **1. Tokens y temas** | `tokens.json`, generador, `tokens.css`, base y capas. `ThemeSwitch` y `theme-init.js`. Tests de paridad entre temas y de contraste | M |
| **2. Datos** | `api/`, `domain/`, `viewmodels/`, `stores/`, con tests unitarios. Los casos de prueba salen de las funciones actuales, para fijar que el comportamiento no cambia | L |
| **3. Primitivos y galería** | Todo `components/ui/` con su CSS, incluidos `SwitchField`, `Dialog`, `ConfirmDialog`, `PromptDialog` y `Toast`, más `/gallery` (solo en desarrollo) que muestra cada variante en claro y oscuro, con chequeo de accesibilidad | M |
| **4. Estructura y cabecera** | `AppShell`, `FeedbackHost`, `Pane`, `PaneSplitter`, `FontSizeControl`, buscador, selectores, el switch de «eliminados», indicador en vivo, sesión | M |
| **5. Árbol** | `TreeView` con diff, colapso y selección. Navegación por teclado | M |
| **6. Grafo** | `GraphView` y `useGraphViewport` (zoom, arrastre, ajustar, centrar) | L |
| **7. Detalle e historial** | Todo `components/detail/` | M |
| **8. Propuestas** | Preguntas, formulario con modo editar, ítems con tooltip, avisos con veredicto, roles admin y cliente, confirmaciones y toasts de cada acción, `PromptDialog` para comentar | L |
| **9. Login y preferencias** | `LoginView` y migración completa de `usePreferences` y de la URL | S |
| **10. Cierre y merge** | Pasada por la lista de paridad (sección 8), CSP estricta, se borra `web/index.html` y se hace el merge a `main`. Se actualizan README y brief | M |

Orden: las fases 1 y 2 pueden ir en paralelo, pero la 3 depende de la 1, y de la 4 en adelante depende de la 2 y la 3.

## 8. Lista de paridad (hay que cumplirla antes del merge)

- **Árbol:** caret, colapsar y expandir, cuenta de tareas, chips de estado, marcas de diff, eliminados tachados, selección, auto-desplegar al seleccionar.
- **Grafo:** layout, cajas y enlaces, toggle por módulo, zoom con rueda y botones, arrastre, ajustar, centrar en el nodo.
- **Búsqueda:** atajo `/`, `Esc`, flechas, resultados con ruta, incluir eliminados.
- **Selectores:** Ver y Comparar con baselines y changesets; valores obsoletos vuelven a «Actual».
- **Detalle:** metadatos, migas, avisos de eliminado y de cambio, descripción, criterios, etiquetas, hijos, historial completo con antes → después.
- **Propuestas:**
  - cambios, avisos con veredicto e interruptor de crudos;
  - preguntas con ítems afectados y tooltip con el texto original;
  - decisión, respuesta de cliente y comentarios;
  - responder, comentar, redirigir; decidida muestra «Editar»;
  - vista de cliente sin decisiones ni comentarios internos.
- **Sesión:** login, «Salir», CSRF, 401 → `/login`, modo local abierto con «Firmas como».
- **Sin diálogos del navegador:** no queda ningún `alert()`, `prompt()` ni `confirm()`; los reemplazan toasts y diálogos propios.
- **Layout:** ancho del panel (arrastre, teclado, doble clic), tamaño de letra por panel.
- **Persistencia:** las mismas claves de `localStorage` y la URL por encima de lo guardado; la raíz reabre el último proyecto.
- **En vivo:** actualización cada 3 s y pulso del indicador.
- **Temas:** claro, oscuro y automático, sin parpadeo al cargar.

## 9. Pruebas

- **Dominio y viewmodels** (`vp test`): unitarias, sin DOM.
- **Componentes** (`vp test`, con happy-dom): un test por componente y variante (props → DOM y eventos), más `vitest-axe` por componente.
- **Switch, diálogos y toasts:** el switch cambia con espacio y clic y expone `aria-checked`. Los diálogos atrapan el foco, cierran con `Esc` y devuelven el foco. `confirm()` resuelve `true` o `false`. Los toasts respetan la cola, el cierre automático, la pausa con el mouse y el agrupamiento.
- **Guardas del repositorio:** estilos, imports, clases `rg-*`, colores literales, paridad y contraste de tokens, y que no haya `<input type="checkbox">` fuera de `SwitchField` ni `alert(`, `prompt(` o `confirm(` en `web/src`.
- **Contrato con el servidor:** un script de `bun test` genera fixtures JSON desde el workspace de demostración, y `vp test` los carga para validar que `api/types.ts` las acepta.
- **Sin pruebas de navegador.** Se descarta Playwright. Lo que cubre el recorrido completo es la lista de paridad, que se revisa a mano en claro y en oscuro, junto con la galería de componentes. La parte más delicada, el zoom y el arrastre del grafo, tiene su matemática aislada en `useGraphViewport` y `domain/`, así que se prueba con unitarias.

## 10. Riesgos

| Riesgo | Mitigación |
|---|---|
| Hay que ejecutar `vp build` (o `bun run web:build`) antes de `req serve` | Mensaje claro si falta `dist/` y documentado en el README. `main` no se toca hasta el merge |
| Vite+ es un toolchain joven: las fuentes consultadas discrepan sobre si está en beta o en 1.0, y no confirman Vue, Bun como runtime ni happy-dom | Se verifica todo en la fase 0 (sección 11), con la versión fijada. Como Vite+ envuelve Vite y Vitest, el plan de reserva es usarlos directamente con los mismos archivos de configuración |
| Sin pruebas de navegador, una regresión visual podría pasar | Galería de componentes en claro y oscuro, tests de componentes con accesibilidad y la lista de paridad revisada a mano antes del merge |
| Migrar todo junto retrasa el valor visible | Las fases mantienen la rama compilando y probada; el avance se puede ver con `vp dev` en cualquier momento |
| Rompe la idea de «sin build ni dependencias» | Todo queda en `devDependencies`; el servidor y el resultado servido siguen sin dependencias en ejecución |
| El grafo SVG (zoom y arrastre) es la parte más delicada | Fase propia (6); lógica aislada en `useGraphViewport` y en `domain/` |
| Perder preferencias de los usuarios | Se conservan las claves `req.*` y la precedencia URL > guardado |
| Regresiones silenciosas | Lista de paridad y fase 2 con tests extraídos del comportamiento actual |
| Tamaño del paquete | Vue 3 pesa alrededor de 50 KB comprimido; no se agregan más librerías de UI |

## 11. Decisiones

**Tomadas**

| Tema | Decisión |
|---|---|
| Lenguaje del front | TypeScript |
| Estado | Sin Pinia; composables. TanStack Query queda como paso posterior (sección 5) |
| Pruebas de navegador | Playwright no |
| Estrategia de migración | Migrar todo junto, en una rama, sin interruptor `REQ_UI` |
| Diálogos | `<dialog>` nativo |
| Confirmaciones | Sí: dirigir al cliente, cambiar una decisión tomada y salir con borradores |
| Toolchain | Vite+ (`vp`) |

**Supuestos míos, sin confirmar** (se cambian en la fase 0 si no te sirven)

- Clases CSS en BEM con prefijo `rg-`.
- `web/dist/` fuera de git, con build local.

**Verificado en la fase 0** (rama `vue-viewer`, Windows, Bun 1.4.4)

| Verificación | Resultado |
|---|---|
| Versión de Vite+ | `vite-plus` 1.5.1 (ya es estable, más allá de la 1.0). Se instala con `bun add -d vite-plus`, sin instalar nada global |
| `vp` con Bun como gestor, en Windows | Funciona: `vp build`, `vp test` y `vp check` corren desde `node_modules/.bin` |
| `.vue` con TypeScript y `@vitejs/plugin-vue` | `vp build` compila el componente |
| `vp test` con `@vue/test-utils` y happy-dom | Funciona. Vitest 5.1 viene dentro de Vite+ |
| Oxlint y Oxfmt | `vp check` revisa y formatea `.ts` y `.vue` sin quejas |
| `vue-tsc` | **No funciona con TypeScript 7** (el compilador nativo ya no expone `lib/tsc`), así que el paquete fija `typescript@~5.9`. Con 5.9 funciona, salvo que falla al revisar `vite.config.ts` (Vite+ trae tipos que lo rompen), por eso ese archivo queda fuera del chequeo de tipos |

**Cambios respecto del plan original**

- El paquete del visor vive en `web/ui/` (y no en `web/`), para que el visor anterior siga en `web/index.html` hasta el merge. El build sale a `web/ui/dist/`.
- Hasta el merge, si no existe `web/ui/dist/`, el servidor sigue sirviendo el visor anterior. No es un interruptor: desaparece al borrar `web/index.html` en la fase 10.
- Los diálogos se invocan con `confirmar()` y `pedirTexto()` (y no `confirm()` ni `prompt()`), para que la guarda que prohíbe los diálogos del navegador no tenga excepciones.
- `bun test` en la raíz solo ejecuta `test/` (`bunfig.toml`); las pruebas del visor van por `bun run web:test`.

## 12. Estado de la implementación

Las fases 0 a 10 se implementaron en la rama `vue-viewer`, ya fusionada en `main`, con un commit por fase. El visor anterior (`web/index.html` y `web/login.html`) se borró en la fase 10 y el servidor ya solo sirve `web/ui/dist/`.

| Fase | Commit | Resultado |
|---|---|---|
| 0. Base | Fase 0 | Paquete `web/ui` con Vite+ 1.5, TypeScript 5.9 y `vue-tsc`; el servidor sirve `dist/`; guardas del repositorio |
| 1. Tokens y temas | Fase 1 | `tokens.json`, generador, claro, oscuro y automático; contraste WCAG AA de 28 pares en ambos temas |
| 2. Datos | Fase 2 | `api/`, `domain/`, `viewmodels/` y los stores; 143 tests |
| 3. Primitivos | Fase 3 | 20 componentes de `components/ui` y la galería en claro y oscuro; revisión de accesibilidad con axe |
| 4. Estructura y cabecera | Fase 4 | `AppShell`, paneles, manija, buscador, selectores, `HeaderContainer` y `FeedbackHost` |
| 5. Árbol | Fase 5 | Árbol con roles ARIA y navegación por teclado (antes solo respondía al mouse) |
| 6. Grafo | Fase 6 | Grafo SVG con zoom, arrastre y encuadre en `useGraphViewport` |
| 7. Detalle | Fase 7 | Detalle del nodo e historial con enlaces entre nodos |
| 8. Propuestas | Fase 8 | Preguntas, decisiones con «Editar», ítems con el texto original, confirmaciones y toasts |
| 9. Login y preferencias | Fase 9 | `LoginForm` y compatibilidad verificada con las claves del visor anterior |
| 10. Cierre | Fase 10 | Se retira el visor anterior, CSP siempre estricta, documentación; fusionada en `main` el 10-nov-2026 |

Hay 79 componentes `.vue` (20 primitivos, 6 de layout, 9 de cabecera, 7 de árbol y grafo, 13 de detalle, 13 de propuestas, 1 de autenticación y 8 contenedores, más `App` y la galería) y 30 archivos CSS, ninguno dentro de un componente. El visor tiene 385 tests más 2 de humo contra un servidor real, y el servidor 52.

### Diferencias con el plan original

- **`NoticeList`** no existe como componente aparte: los avisos con veredicto (`NoticeItem`) se dibujan dentro de `ChangeList`, junto a los errores y los cambios de la propuesta.
- **El visor anterior no convivió con el nuevo.** Hasta la fase 9, si faltaba `dist/`, el servidor devolvía el visor anterior (sin interruptor `REQ_UI`); en la fase 10 se eliminó esa salida y ahora responde 503 con las instrucciones para compilar.
- **Sin Playwright.** En su lugar hay una prueba de humo (`tests/contract.test.ts`, solo con `REQ_SMOKE_URL`) que monta la aplicación completa contra el servidor real.
- **Prueba de humo → problema real.** Al revisar lo que servía el servidor se vio que la página raíz tenía un script incrustado que la CSP estricta bloquea; se resolvió con `/root.js` y un bloque JSON.

### Errores del visor anterior que salieron al portar

- El número del ítem en las preguntas salía con un punto final («13.19.»).
- La cabecera mostraba «Árbol» aunque la vista fuera el grafo.
- Usaba checkbox y diálogos nativos (`alert`, `prompt`), que ahora reemplazan el switch y los diálogos y toasts propios.

### Lista de paridad (sección 8): cómo se verifica cada punto

| Punto | Verificación |
|---|---|
| Árbol: caret, colapso, cuenta, chips, marcas, eliminados, selección, auto-desplegar | `tree.test.ts`, `tree-container.test.ts`, `selection` en `data-stores.test.ts` |
| Grafo: layout, cajas y aristas, plegado, zoom, arrastre, ajustar, centrar | `domain.test.ts`, `graph.test.ts`, `graph-container.test.ts` |
| Búsqueda: `/`, `Esc`, flechas, ruta, eliminados | `header.test.ts`, `search-app.test.ts`, `containers.test.ts` |
| Selectores Ver y Comparar; momento obsoleto vuelve a «Actual» | `viewmodels.test.ts`, `data-stores.test.ts` |
| Detalle, historial y enlaces entre nodos | `detail.test.ts`, `detail-container.test.ts` |
| Propuestas: cambios, avisos con veredicto y crudos, preguntas, ítems con tooltip, responder, comentar, redirigir, «Editar», vista del cliente | `proposals.test.ts`, `proposals-container.test.ts`, `test/auth.test.ts` (servidor) |
| Sesión: login, salir, CSRF, 401, «Firmas como» | `login.test.ts`, `api.test.ts`, `proposals-container.test.ts`, `test/auth.test.ts` |
| Layout: ancho del panel (mouse, teclado, doble clic) y letra por panel | `layout.test.ts`, `search-app.test.ts`, `containers.test.ts` |
| Persistencia: mismas claves, URL por encima de lo guardado, la raíz reabre el último proyecto | `compat.test.ts`, `root.test.ts`, `test/workspace.test.ts` |
| En vivo: sondeo cada 3 s y pulso | `data-stores.test.ts`, `header.test.ts` |
| Temas claro, oscuro y automático sin parpadeo | `tokens.test.ts`, `theme.test.ts` (incluye `theme-init.js`) |
| Sin diálogos del navegador | `guards.test.ts` |

**Lo que no se pudo verificar con pruebas automáticas** (hay que mirarlo en un navegador): el aspecto real en claro y oscuro (`/gallery.html` con `bun run web:dev`), el arrastre de la manija y del grafo con un mouse de verdad, el posicionamiento del tooltip cerca de los bordes, la animación del switch y de los toasts, y el diseño con menos de 900 px. Los tests cubren la lógica y las clases, pero happy-dom no calcula estilos ni geometría.
