# PRD: Estándares del proyecto ligados a rutas

**Ticket**: Seguimiento de la épica `kit-project-overlay` (cerrada con pendientes); no reabre la épica. Origen: auditoría del kit del 2026-12-28, recomendación 2
**Autor**: Agente (sesión de auditoría del kit)
**Fecha**: 2026-12-28
**Estado**: Aprobado (por el usuario el 2026-12-28: "si apruebo el prd")
**Modo**: completo

---

## 1. Contexto y Objetivo

El objetivo del kit es que un proyecto le entregue sus estándares y patrones al workflow. Hoy eso depende de que el agente lea el índice del proyecto y de que el texto de un trigger coincida con el pedido. Ningún estándar está ligado a los archivos donde aplica: una capa (`backend.md`, `frontend.md`, `stack.md`) solo tiene un glob si alguien escribió a mano el `applyTo` de un archivo de Copilot, una skill `Pattern` no tiene ninguno, y un cambio N1 no lee ningún estándar. Este PRD le da al overlay neutral un lugar para declarar a qué rutas aplica cada estándar, genera desde ahí la regla nativa de los runtimes que tienen una, y hace que N1, N2 y N3 lean el estándar que corresponde a los archivos que tocan.

> **Alcance estricto**: (F1) la tabla `Standards` del índice del proyecto, su lector, sus reglas de validez y los avisos de `doctor`; (F2) los archivos que `init` y `update` generan desde ella para Claude Code y Copilot, y `.claude/rules/` como carpeta compartida; (F3) los textos del workflow que leen la tabla en N1, N2 y N3, y la release `0.27.0-path-bound-standards`. **No entra**: checks ejecutables por patrón, el bloque de seguridad del quality gate, reglas nativas para Codex, OpenCode o Antigravity, la versión mínima del kit en modo plugin, los puntos de extensión en skills del kit, ni un comando nuevo del CLI.

**Sketch heredado**: `docs/design/kit-project-overlay-sketch.md` (Locked, opción B); este PRD no lo invierte
**UI lock**: not-applicable
**Visible UI**: No. Cambia texto del plan y de `doctor` en la terminal; no hay pantalla ni página.

### Contexto de Épica Padre

**parent_epic**: `docs/epics/kit-project-overlay/kit-project-overlay.md`

| Invariante heredada | AC hijo | Estado | Change request aprobado |
| --- | --- | --- | --- |
| INV-OWN-01 | AC-8, AC-11, AC-17 | Mapeada (`update` no escribe `.agents/project/**`; el glob vive en el índice, que escribe el proyecto) | No aplica |
| INV-OWN-02 | AC-12 | Mapeada (`.claude/rules/` sale del manifiesto) | No aplica |
| INV-EXT-01 | AC-1, AC-3 | Mapeada (una fila es un add desde el overlay; no toca el router ni `instructions.md` del proyecto) | No aplica |
| INV-EXT-02 | AC-18 | Mapeada (no cambia shadows; la suite existente sigue en verde) | No aplica |
| INV-PATH-01 | AC-6, AC-9, AC-14 | Mapeada (el archivo generado nombra solo rutas `.agents/project/...`) | No aplica |
| INV-DIST-01 | AC-14, AC-18 | Mapeada | No aplica |
| INV-DIST-02 | AC-18 | Mapeada (`check:workflow` corre el build del plugin) | No aplica |
| INV-RUN-01 | AC-3 | Mapeada (el CLI no escribe runbooks ni el índice) | No aplica |
| INV-RUN-02 | AC-3 | Mapeada (un runbook no puede ser fuente de una fila) | No aplica |
| INV-NEUT-01 | AC-18 | Mapeada (`validate-stack-neutrality` dentro de `check:workflow`; el kit no trae filas) | No aplica |
| INV-MIG-01 | AC-2, AC-17 | Mapeada (sin migración de layout; dry-run, backup, idempotencia y rollback) | No aplica |
| INV-SEQ-01 | No aplica | Gate cumplido en la épica | No aplica |
| INV-CUT-01 | AC-18 | Mapeada | No aplica |

**Path vivo heredado**: No aplica (la épica está cerrada; este PRD no corta ningún path)
**Secuencia de corte heredada**: No aplica
**Este PRD respeta el corte**: Sí

### Contrato entre Fases

**Ledger leído**: `docs/epics/kit-project-overlay/kit-project-overlay-ledger.md`
**PRD anterior en la cola**: `docs/prd/kit-project-overlay/2026-12-10-shared-runtime-folders/shared-runtime-folders.md`

**Precondiciones**:

| ID | Precondición | Origen (PRD/ledger) | Verificado en discovery |
| --- | --- | --- | --- |
| PRE-1 | El manifiesto marca carpetas compartidas con `shared: true` y el CLI las lee de ahí | PRD anterior, POST-1 | Sí: `.agents/workflow-kit/manifest.json` líneas 48 a 52 |
| PRE-2 | Un solo lector da las filas válidas del índice y un problema por regla rota | PRD anterior, 2.1 | Sí: `src/project-catalog.mjs` (`readProjectCatalog`) |
| PRE-3 | Todo archivo generado desde el overlay lleva la marca de generado y queda como `derived` en install state | PRD anterior, POST-3 | Sí: `src/model-profiles.mjs` (`projectGeneratedMarker`), `src/planner.mjs` (`projectSkillWrapperOperations`) |
| PRE-4 | `doctor` tiene `project/generated-out-of-date` y el lint del overlay | PRD anterior, POST-4; commit `9dd60be` | Sí: `src/doctor.mjs`, `src/project-overlay-lint.mjs` |
| PRE-5 | El pre-filtro de niveles tiene una sola fuente y se copia a los adapters | Roadmap de noviembre | Sí: `scripts/sync-level-prefilter.mjs` |
| PRE-6 | El CLI no lee `.agents/project/paths.json`; las rutas de las capas son fijas en el código | Discovery 2026-12-28 | Sí: sin usos en `src/` |

**Postcondiciones**:

| ID | Postcondición | Cómo se prueba |
| --- | --- | --- |
| POST-1 | El catálogo del proyecto admite la tabla `Standards` con el formato de 2.1 | AC-1, AC-3 |
| POST-2 | `.claude/rules/` es carpeta compartida; el kit escribe solo bajo `.claude/rules/workflow-kit/` | AC-11, AC-12 |
| POST-3 | `doctor` tiene los códigos `project/standard-invalid` y `project/standard-unmatched` | AC-3, AC-5 |
| POST-4 | N1, N2 y N3 leen las fuentes de `Standards` que coinciden con los archivos que tocan | AC-15, AC-16 |

### Estado Actual

| Capa | Componente | Archivo |
| --- | --- | --- |
| Formato del índice | `skillsTable`, `shadowsTable`, `delegatesTable`, `projectIndexTable` (encabezado validado exacto) | `src/migration.mjs` |
| Lector del catálogo | `readProjectCatalog`, `loadProjectCatalog` | `src/project-catalog.mjs` |
| Copia de capas para Copilot | `planCopilotWrappers`; el `applyTo` se conserva del archivo de Copilot; una capa sin frontmatter no genera copia | `src/project-instructions.mjs` |
| Archivos generados desde el índice | `projectSkillWrapperFiles`, `projectSkillWrapperOperations` | `src/planner.mjs` |
| Avisos | `project/generated-out-of-date`; lint del overlay | `src/doctor.mjs`, `src/project-overlay-lint.mjs` |
| Carpetas compartidas | `.claude/agents/`, `.claude/skills/`, `.github/agents/`, `.github/instructions/`, `.codex/agents/` | `.agents/workflow-kit/manifest.json`, `.agents/kit-boundary.md` |
| Regla N1 | "the target files, their tests, and at most one PRD"; no lee capas | `.agents/instructions.md` (bloque del pre-filtro y tabla de niveles) |
| Lectura de capas en N2 y N3 | "the layers it touches", a criterio del agente | `.agents/skills/02-implement/implement-change/SKILL.md` (paso 4) |
| Matcher de patterns | Solo por texto del trigger | `.agents/skills/00-router/workflow-router/reference/project-overlay.md` |

---

## 2. Requerimientos Funcionales

### 2.1 Tabla `Standards` del índice del proyecto

Sección `## Standards` de `.agents/project/index.md`, opcional, con este encabezado exacto:

```markdown
## Standards

| Source | Applies to |
| --- | --- |
| backend | `app/**/*.rb`, `lib/**` |
| money-rules | `app/models/billing/**` |
```

| Elemento | Tipo | Obligatorio | Descripción |
| --- | --- | --- | --- |
| `Source` | Texto | Sí | Una capa (`backend`, `frontend` o `stack`) o el nombre de una fila válida de `Skills` con clase `Pattern` |
| `Applies to` | Lista de globs separados por coma | Sí | Rutas del repositorio donde aplica la fuente; cada glob puede ir entre backticks |

Ruta de cada fuente (`StandardSourceKind`: `layer` o `pattern`):

| Fuente | Clase | Ruta |
| --- | --- | --- |
| `backend` | `layer` | `.agents/project/backend.md` |
| `frontend` | `layer` | `.agents/project/frontend.md` |
| `stack` | `layer` | `.agents/project/stack.md` |
| nombre de una skill `Pattern` | `pattern` | la `Physical path` de su fila en `Skills` |

### 2.2 Regla de Negocio: fila válida

> **Decisión confirmada**: una fila de `Standards` es válida cuando nombra una fuente conocida cuyo archivo existe, la fuente no se repite en la tabla y cada glob cumple la sintaxis neutral. Una fila inválida no genera, no retira y no cambia ningún archivo; el plan y `doctor` dicen la línea y la razón, y el comando no falla.

**Condición de aplicación**: cada vez que `init`, `update` o `doctor` leen el índice.
**Alcance de la regla**: las filas de la primera tabla bajo `## Standards`.
**Reglas** (un problema por regla rota):

1. La fila tiene dos celdas.
2. `Source` es `backend`, `frontend`, `stack` o el nombre de una fila válida de `Skills` con clase `Pattern`. Una skill `Runbook` nunca es fuente. Una skill llamada `backend`, `frontend` o `stack` no se puede nombrar: gana la capa.
3. El archivo de la fuente existe.
4. Cada fuente aparece en una sola fila.
5. `Applies to` tiene entre 1 y 20 globs. Cada glob: solo letras, dígitos, `_`, `-`, `.`, `/` y `*`; sin espacios; no empieza con `/` ni `./`; no tiene segmento `..` ni segmento vacío; `**` ocupa un segmento completo.
6. Si la tabla no tiene el encabezado de 2.1 o le falta la fila separadora, hay un solo problema de tabla y ninguna fila es válida.

**Datos afectados**: las filas de `Standards`. **Datos NO afectados**: las tablas `Skills`, `Shadows`, `Delegates` y `Extensions` (una tabla `Standards` rota no invalida las otras, y al revés solo afecta a las filas cuya fuente es una skill inválida).
**Resultado**: `readProjectCatalog` devuelve `standards` (filas válidas con `line`, `source`, `kind`, `path`, `globs`) y suma sus problemas a `problems` con `table: 'Standards'`.

**Semántica de un glob** (para `doctor` y para el agente): `*` coincide con cualquier texto dentro de un segmento; `**` coincide con cero o más segmentos; la coincidencia es sobre la ruta completa relativa a la raíz del repositorio, con `/` como separador, y distingue mayúsculas.

### 2.3 Regla de Negocio: archivos generados

> **Decisión confirmada**: `init` y `update` generan, por cada fila válida y cada runtime instalado que tiene reglas por ruta, un archivo nativo. Claude Code recibe siempre un puntero. Copilot recibe la copia de una capa y un puntero de una skill `Pattern`. Codex, OpenCode y Antigravity no reciben archivos.

| Runtime | Fuente | Archivo | Contenido |
| --- | --- | --- | --- |
| `claude` | cualquiera | `.claude/rules/workflow-kit/<source>.md` | Frontmatter `paths:` como lista YAML con cada glob entre comillas dobles; marca de generado; puntero |
| `copilot` | capa | `.github/instructions/<source>.instructions.md` (el archivo que ya existe para `backend` y `frontend`; nuevo para `stack`) | `applyTo` con los globs de la fila unidos por coma; copia del archivo de la capa |
| `copilot` | pattern | `.github/instructions/standard-<source>.instructions.md` | `applyTo` igual; marca de generado; puntero |

Texto del puntero (único, en inglés): `Project standard \`<source>\`, from its \`Standards\` row in \`.agents/project/index.md\`.` y `Before you change a file this rule applies to, read \`<path>\` and follow it. Change the standard there, never here.`

Reglas:

- Una capa cuyo archivo todavía es la plantilla (lleva `<!-- workflow-kit:project-instructions:template -->`) no genera archivo en ningún runtime; el plan lo dice en una nota.
- Capa con fila: el `applyTo` de la fila gana sobre el frontmatter que tenga el archivo de Copilot, y el archivo se reescribe con backup cuando cambia. Capa sin fila: el comportamiento es el actual (se conserva el frontmatter del archivo).
- Los archivos generados nuevos (`.claude/rules/workflow-kit/**` y `standard-*.instructions.md`) quedan como `derived` en install state. Fila quitada o que deja de ser válida por una edición del proyecto: una fila quitada retira su archivo con backup; un archivo generado que alguien editó queda pendiente (`boundary/pending-retired_edited`); una fila inválida no retira nada.
- Fila de capa quitada: la copia de Copilot se queda con su último `applyTo`, porque sin fila vale el frontmatter del archivo. `docs/troubleshooting.md` lo explica.
- Un nombre de skill que no sirve como nombre de archivo (no cumple minúsculas, dígitos y guiones simples, máximo 64 caracteres) deja la fila válida y sin archivo generado, con una nota en el plan, igual que los wrappers de skills.
- El contenido es el mismo en modo repo y en modo plugin: no nombra ninguna ruta del kit.
- `doctor` avisa `project/generated-out-of-date` cuando un archivo generado falta o difiere del que la fila produce.

### 2.4 Regla de Negocio: lectura en el workflow

> **Decisión confirmada**: en todo runtime, el texto del kit hace que el agente lea las fuentes cuyo glob coincide con los archivos que va a tocar. En N1 son como máximo dos, capas primero y luego en el orden de la tabla; las demás se nombran sin leerse. En N2 y N3 se leen todas.

**N1** (bloque del pre-filtro, copiado a todos los adapters): la búsqueda acotada previa al sí puede leer la tabla `Standards`; la línea N1 nombra las fuentes que coinciden (`N1 · surgical · <files> · standards: backend, money-rules`) y, si hay más de dos, las que no se leerán (`not read: <names>`); después del sí y antes de editar, el agente lee las fuentes nombradas como leídas.
**N2 y N3** (`implement-change`, paso 4): cuando el índice tiene `Standards`, las capas que se leen son las que coinciden con los archivos del slice; sin tabla o sin coincidencia vale el criterio actual.
**Matcher de patterns** (`project-overlay.md`): una skill `Pattern` con fila en `Standards` que coincide con un archivo tocado es candidata aunque su trigger no coincida con el pedido.

### 2.5 Avisos de `doctor`

| Código | Severidad | Cuándo | Ruta |
| --- | --- | --- | --- |
| `project/standard-invalid` | warning | Una fila o la tabla rompe una regla de 2.2 | `.agents/project/index.md` |
| `project/standard-unmatched` | warning | Un glob de una fila válida no coincide con ningún archivo del repositorio | `.agents/project/index.md` |
| `project/generated-out-of-date` (existente) | warning | Un archivo generado de 2.3 falta o difiere | el archivo |

`project/standard-unmatched` recorre el repositorio sin seguir enlaces simbólicos, salta `.git/` y `node_modules/`, se detiene en la primera coincidencia de cada glob y deja de recorrer a las 20.000 entradas; al llegar a ese tope no avisa de los globs que quedaron sin resolver.

### 2.6 Criterios de Aceptación

| ID | Dado | Cuando | Entonces | Evidencia esperada |
| --- | --- | --- | --- | --- |
| AC-1 | Un índice con una fila de capa y una de pattern válidas | Se lee el catálogo | `standards` trae las dos filas con `source`, `kind`, `path` y `globs`, y no hay problemas | Test de unidad del lector |
| AC-2 | Un repositorio sin tabla `Standards`, o con la tabla sin filas | `init`, `update` o `doctor` | El plan y la salida son idénticos a los de `0.26.0` salvo la versión y los textos del kit que cambian | Fixture de modo repo: sin operaciones nuevas |
| AC-3 | Filas que rompen cada regla de 2.2 (celdas, fuente desconocida, runbook, archivo faltante, fuente repetida, glob inválido, más de 20 globs) | `update` y `doctor` | Ninguna genera ni retira archivos; el plan trae una nota por fila; `doctor` da `project/standard-invalid` con línea y razón; el comando termina en 0 | Tests de unidad por regla y un test de CLI |
| AC-4 | Una tabla `Standards` con encabezado distinto o sin separador | `update` y `doctor` | Un solo problema de tabla; ninguna fila válida; los archivos ya generados no se retiran; las otras tablas se leen igual | Test de unidad y test de CLI |
| AC-5 | Una fila válida con un glob que no coincide con ningún archivo | `doctor` | `project/standard-unmatched` nombra la línea y el glob; el archivo de la fila se genera igual | Test de `doctor` |
| AC-6 | Runtime `claude` y una fila válida | `update --apply` | Existe `.claude/rules/workflow-kit/<source>.md` con `paths` en lista, la marca de generado y el puntero a la ruta de la fuente; queda como `derived`; un segundo `update` no escribe nada | Test de CLI en repositorio temporal |
| AC-7 | Un repositorio sin el runtime `claude` | `update --apply` | No se crea nada bajo `.claude/` | Test de CLI |
| AC-8 | Runtime `copilot`, una capa llena y su fila | `update --apply` | El archivo de Copilot de la capa tiene el `applyTo` de la fila y la copia de la capa; si tenía otro frontmatter, se reescribe con backup; sin fila, el frontmatter se conserva como hoy; `.agents/project/**` no cambia | Tests en `test/project-instructions.test.mjs` y de CLI |
| AC-9 | Runtime `copilot` y una fila de pattern | `update --apply` | Existe `.github/instructions/standard-<source>.instructions.md` con `applyTo`, marca y puntero | Test de CLI |
| AC-10 | Una fila cuya capa todavía es la plantilla | `update` | No se genera archivo en ningún runtime y el plan lo dice | Test de CLI |
| AC-11 | Un archivo generado y luego (a) la fila se quita, (b) el archivo se edita y la fila se quita, (c) el proyecto tiene un archivo propio en `.claude/rules/` | `update --apply` y `doctor` | (a) se retira con backup; (b) queda pendiente y `doctor` lo nombra; (c) no se toca ni se reporta | Test de CLI |
| AC-12 | El manifiesto del kit | `check:workflow` | `.claude/rules/` está marcada `shared: true`; `validate-kit-boundary` falla si `.agents/kit-boundary.md` no la nombra | Test del validador |
| AC-13 | Un archivo generado que falta o difiere | `doctor` | `project/generated-out-of-date` lo nombra con su fila | Test de `doctor` |
| AC-14 | Modo plugin con `claude` o `copilot` | `update --apply` | Los archivos de 2.3 se generan en el repositorio con el mismo contenido que en modo repo | Test en `test/plugin-mode-*.test.mjs` |
| AC-15 | Los textos del kit | `check:workflow` | El bloque del pre-filtro de `.agents/instructions.md` y de cada adapter trae la regla N1 de 2.4, la tabla de niveles la refleja y los espejos de `templates/` son idénticos | `node scripts/sync-level-prefilter.mjs` y test de texto |
| AC-16 | Los textos del kit | `check:workflow` | `implement-change` (paso 4) y `project-overlay.md` nombran la tabla `Standards` como en 2.4; `validate-skill-size` pasa | Test de texto y validador |
| AC-17 | Un repositorio instalado en `0.26.0` con texto propio fuera de los marcadores | `update --apply` y luego `rollback` | Solo cambia el bloque entre marcadores; el texto propio queda byte a byte; `rollback` restaura el estado anterior | Test de CLI |
| AC-18 | El árbol de la release | Suite completa y checks | `node --test test/`, `check`, `check:workflow`, `check:docs`, `check:release` y `check:legal` pasan; el fixture de modo repo cambia solo en hashes de los textos tocados y en la versión | Salida de los comandos |

### 2.7 Casos de Uso

| ID | Actor | Precondiciones | Flujo principal | Resultado observable (falsable) | AC vinculado |
| --- | --- | --- | --- | --- | --- |
| UC-1 | Mantenedor del proyecto | Kit instalado, capa llena | Agrega una fila de capa a `Standards` y corre `update --apply` | Aparecen los archivos de 2.3 para sus runtimes; `doctor` sin avisos nuevos | AC-1, AC-6, AC-8, AC-14 |
| UC-2 | Mantenedor del proyecto | Una skill `Pattern` válida | Agrega su fila y corre `update --apply` | Aparecen el puntero de Claude Code y el de Copilot | AC-1, AC-6, AC-9 |
| UC-3 | Mantenedor del proyecto | Una fila mal escrita o con un glob sin archivos | Corre `update` y `doctor` | El plan y `doctor` dicen línea y razón; no se escribe ni se borra nada por esa fila | AC-3, AC-4, AC-5, AC-10 |
| UC-4 | Mantenedor del proyecto | Archivos generados | Quita una fila, o edita un archivo generado, y corre `update --apply` | Retiro con backup, o pendiente; el archivo propio del proyecto intacto | AC-11, AC-13 |
| UC-5 | Mantenedor del proyecto | Kit en `0.26.0`, sin tabla `Standards` | Corre `update --apply` a `0.27.0` y luego `rollback` | Solo cambian textos del kit; ningún archivo generado nuevo; `rollback` restaura | AC-2, AC-7, AC-17 |
| UC-6 | Agente en un cambio N1 | Tabla con filas que coinciden con el archivo objetivo | Hace la búsqueda acotada, emite la línea N1 con `standards:`, recibe el sí, lee las fuentes y edita | La línea N1 nombra las fuentes; con más de dos, nombra las no leídas | AC-15 |
| UC-7 | Agente en un cambio N2 o N3, o el matcher | Tabla con filas que coinciden con archivos del slice | Lee las fuentes que coinciden; el matcher propone el pattern | El texto del kit lo ordena en `implement-change` y `project-overlay.md` | AC-16 |
| UC-8 | Mantenedor del kit | Árbol de la release | Corre la suite y los checks | Todo en verde; la carpeta compartida nueva está en manifiesto y contrato | AC-12, AC-18 |

### 2.8 Estrategia de Tests

Framework del proyecto: `node --test`. Los tests de CLI usan `makeTempRepo`, `runCli` y `runDoctor` como `test/project-skill-wrappers.test.mjs`.

| Nivel | Objetivo | Caso de uso vinculado | Cobertura esperada | Comando o mecanismo de validación |
| --- | --- | --- | --- | --- |
| Unidad | Lector de `Standards`: fila válida y cada regla de 2.2, tabla rota, independencia de las otras tablas | UC-1, UC-2, UC-3 | Una aserción por regla | `node --test test/project-standards.test.mjs` |
| Unidad | Coincidencia de un glob con una ruta (`*`, `**`, segmento, mayúsculas) | UC-3 | Tabla de casos | `node --test test/project-standards.test.mjs` |
| Integración (CLI) | Generación para `claude` y `copilot`: crear, sin cambios, capa en plantilla, retiro, pendiente, archivo propio | UC-1, UC-2, UC-4 | Un test por fila de 2.3 y por caso de AC-11 | `node --test test/project-standard-rules.test.mjs` |
| Integración (CLI) | `applyTo` de la fila sobre el frontmatter existente, y sin fila | UC-1 | Dos casos | `node --test test/project-instructions.test.mjs` |
| Integración (CLI) | `doctor`: `standard-invalid`, `standard-unmatched`, `generated-out-of-date`; overlay limpio sin avisos | UC-3, UC-4 | Un test por código | `node --test test/project-overlay-lint.test.mjs test/project-standard-rules.test.mjs` |
| Integración (CLI) | Modo plugin genera lo mismo | UC-1 | Un test por runtime de plugin | `node --test test/plugin-mode-doctor.test.mjs test/project-standard-rules.test.mjs` |
| Integración (CLI) | `update` desde `0.26.0` y `rollback`; repositorio sin tabla | UC-5 | Texto propio intacto; sin operaciones nuevas | `node --test test/project-standard-rules.test.mjs` y el fixture de modo repo |
| Contrato (texto) | Regla N1 en la fuente y en cada adapter; textos de N2, N3 y matcher | UC-6, UC-7 | Presencia de la regla y espejos idénticos | `node --test test/level-prefilter-router.test.mjs` y `npm run check:workflow` |
| Contrato | Manifiesto y `kit-boundary.md` nombran `.claude/rules/` | UC-8 | Falla cuando falta | `node scripts/validate-kit-boundary.mjs` y su test |
| Smoke | Suite y checks de release | UC-8 | Todo en verde | `node --test test/` y `npm run check && npm run check:workflow && npm run check:docs && npm run check:release && npm run check:legal` |

UC-6 y UC-7 son conducta del agente: se prueban como contrato de texto. Su ejecución en un runtime real no la cubre ningún test (ver 2.10).

### 2.9 Matriz de Edge Cases

| Categoría | Descripción | Caso de uso vinculado | Capa dueña | Validación | Estado |
| --- | --- | --- | --- | --- | --- |
| Datos vacíos | Sin sección, sin tabla o sin filas: mismo plan que hoy | UC-5 | Lector del catálogo | Test de unidad y fixture de modo repo | Pendiente |
| Datos vacíos | Capa todavía en plantilla: no genera | UC-3 | Planificador | Test de CLI (AC-10) | Pendiente |
| Límites | Glob sin archivos; más de 20 globs; `**` como único glob; tope de 20.000 entradas | UC-3 | Lector y `doctor` | Tests de unidad y de `doctor` | Pendiente |
| Límites | Más de dos fuentes coinciden en N1: lee dos y nombra el resto | UC-6 | Texto del pre-filtro | Test de texto | Pendiente |
| Errores | Fila inválida, tabla rota, índice ilegible: nada se escribe ni se retira y el comando no falla | UC-3 | Lector del catálogo | Tests de unidad y de CLI (AC-3, AC-4) | Pendiente |
| Errores | Un glob con caracteres que romperían el YAML del frontmatter | UC-3 | Lector (regla 5) | Test de unidad: se rechaza antes de generar | Pendiente |
| Permisos/tenancy | Archivo propio en `.claude/rules/` y en `.github/instructions/`: ni se toca ni se reporta; enlace simbólico en la ruta de destino: se rechaza como hoy | UC-4 | Planificador y manifiesto | Test de CLI (AC-11) | Pendiente |
| Concurrencia/orden | Fila quitada con archivo editado; fila que pasa a inválida; cambio de runtime instalado | UC-4 | Planificador | Test de CLI (AC-11) | Pendiente |
| Rollout/rollback | `update` desde `0.26.0` cambia solo el bloque entre marcadores; `rollback` restaura; sin flag | UC-5 | Planificador y `rollback` | Test de CLI (AC-17) | Pendiente |

### 2.10 Contrato Visual (UI lock)

**UI lock**: not-applicable. No hay pantalla de usuario; solo texto del plan y de `doctor` en la terminal.

### 2.11 Supuestos e integraciones

| Supuesto | Fuente | Estado | Evidencia | Qué pasa si es falso |
| --- | --- | --- | --- | --- |
| Claude Code lee `.claude/rules/**/*.md`, incluidas subcarpetas, y `paths` acepta una lista YAML | Documentación oficial, consultada el 2026-12-28 | verificado | `code.claude.com/docs/en/memory` | No aplica |
| Una regla con `paths` carga cuando Claude lee, escribe o edita un archivo que coincide, y no cuando lo cambia un comando de shell | Documentación oficial | verificado | Misma fuente | No aplica; el texto de N1, N2 y N3 cubre el caso del shell |
| Un frontmatter que no se puede leer carga la regla sin alcance | Documentación oficial | verificado | Misma fuente | Por eso la regla 5 de 2.2 limita los caracteres de un glob |
| Un plugin no puede traer reglas | Documentación oficial | verificado | `code.claude.com/docs/en/plugins-reference` | Por eso el archivo se genera en el repositorio en ambos modos |
| Copilot une varios globs en `applyTo` con coma | Uso actual del kit y su documentación | verificado | `.github/instructions/*.instructions.md` | No aplica |
| En modo plugin el CLI ya genera en el repositorio los archivos derivados del índice | Código | asumido | `projectSkillWrapperFiles` recibe `pluginMode` | P2-S2 lo verifica primero; si en ese modo no se generan las copias de Copilot, se detiene y se consulta |
| Un subagente de Claude Code recibe las reglas por ruta en sus propias lecturas | Documentación oficial | asumido (no documentado) | No hay | No afecta ningún AC: el delegado lee las fuentes por el texto de `implement-change` |
| El agente obedece el puntero y hace la lectura en un runtime real | Nadie lo ha medido | asumido | No hay | No afecta ningún AC; queda como no verificado en la sección 10 y como prueba manual del mantenedor |
| Sin feature flag | Decisión del usuario, 2026-12-28 | verificado | Ambiguity Log | No aplica |

### 2.12 Qué queda obsoleto

| Elemento | Tipo | Ubicación | Reemplazado por | Acción | Consumidores | Slice | Búsqueda de verificación |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Comentario "Layers without a default get no generated copy until the project declares its own glob" | código | `src/project-instructions.mjs` | La fila de `Standards` como fuente del glob, con el frontmatter como respaldo | adaptar | En el repo | P2-S3 | `grep -n "declares its own glob" src/` da cero |
| Frase de las plantillas de capa "runtimes that load instructions from their own folder get a generated copy" | documentación | `templates/repo-overlay-fhh-ia-ecosystem-full/.agents/project/backend.md` y `frontend.md` | La misma frase más la referencia a `Standards` | adaptar | Repos instalados conservan su copia (son `seed`) | P3-S2 | Revisión del diff |
| "at most one PRD" como lista completa de lo que lee N1 | documentación | `.agents/instructions.md`, tabla de niveles | La misma celda con las fuentes de `Standards` | adaptar | Todos los adapters | P3-S1 | `node scripts/sync-level-prefilter.mjs` |

El `applyTo` escrito a mano no queda obsoleto: sigue valiendo sin fila (decisión 7).

---

## 3. Diseño Técnico

### 3.1 Datos y Persistencia

**Persistencia**: no aplica. No hay base de datos; los archivos generados se registran en `install-state.json` con el mecanismo existente, sin campo nuevo.

### 3.2 Firmas

El PRD solo agrega o cambia funciones.

| Función | Entradas | Salida | Módulo |
| --- | --- | --- | --- |
| `standardsTable` (constante) | — | `{ heading: 'Standards', columns: ['Source', 'Applies to'] }`, sumada a las tablas que `projectIndexTable` conoce | `src/migration.mjs` |
| `parseStandardGlobs(cell)` | Texto de la celda | `{ globs: string[], problems: string[] }` | `src/project-catalog.mjs` |
| `readStandards(indexText, { skills, fileExists })` | Índice y filas de `Skills` ya leídas | `{ rows, problems }` | `src/project-catalog.mjs` |
| `readProjectCatalog` (cambia) | Igual | Suma `standards` y sus problemas | `src/project-catalog.mjs` |
| `globMatches(glob, relativePath)` | Glob neutral y ruta | `boolean` | `src/project-catalog.mjs` |
| `projectStandardRulePath(runtime, row)` | `'claude'` o `'copilot'`, fila | Ruta de 2.3, o `null` cuando el nombre no sirve | `src/project-catalog.mjs` |
| `renderProjectStandardRule(runtime, row)` | Runtime y fila de pattern, o cualquier fila para `claude` | Contenido del puntero | `src/project-catalog.mjs` |
| `projectStandardRuleFiles({ catalogRows, runtimes, layerContents })` | Filas válidas, runtimes, contenido de las capas | `[{ relativePath, content }]` | `src/planner.mjs` |
| `projectStandardRuleOperations(args)` | Los mismos argumentos que `projectSkillWrapperOperations` | Operaciones del plan y notas | `src/planner.mjs` |
| `planCopilotWrappers` (cambia) | Suma `standards` | El `applyTo` de la fila gana; suma `stack` cuando tiene fila | `src/project-instructions.mjs` |
| `projectStandardDiagnostics({ targetPath, catalog })` | Destino y catálogo | Avisos `project/standard-invalid` y `project/standard-unmatched` | `src/project-overlay-lint.mjs` |

### 3.3 Diagrama de Flujo

```mermaid
flowchart LR
  A[index.md, tabla Standards] --> B[readProjectCatalog]
  B -->|filas válidas| C[planificador]
  B -->|problemas| D[notas del plan y doctor]
  C --> E[.claude/rules/workflow-kit/]
  C --> F[.github/instructions/]
  A --> G[texto del kit: N1, N2, N3 y matcher]
  G --> H[el agente lee la fuente que coincide]
  E --> H
  F --> H
```

---

## 4. Plan de Implementación por Fases

Un PR con un commit por fase; cada commit deja el árbol en verde. El fixture de modo repo se regenera al cierre de cada fase y la versión sube una vez, en P3-S3 (decisión 16 del PRD anterior).

### Fase 1 - Contrato y lector

**Objetivo**: el índice admite `Standards`, el CLI la valida y `doctor` avisa; todavía no se genera nada.

| ID | Resultado | Depende de | Alcance / archivos probables | Criterios de aceptación | Casos de uso | Tests | Edge cases | Validación | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1-S1 | El lector devuelve `standards` y un problema por regla | ninguno | `src/migration.mjs` (`standardsTable`), `src/project-catalog.mjs` | AC-1, AC-3, AC-4 | UC-1, UC-2, UC-3 | Unidad del lector y de `globMatches` | Datos vacíos (sin tabla), Errores, Límites (20 globs, `**`) | `node --test test/project-standards.test.mjs test/project-catalog.test.mjs` | Salida en verde |
| P1-S2 | `doctor` avisa `project/standard-invalid` y `project/standard-unmatched` | P1-S1 | `src/project-overlay-lint.mjs`, `docs/troubleshooting.md` | AC-3, AC-5 | UC-3 | `doctor` por código y overlay limpio | Límites (glob sin archivos, tope de entradas) | `node --test test/project-overlay-lint.test.mjs` | Salida en verde |
| P1-S3 | El contrato escrito describe la tabla | P1-S1 | `.agents/kit-boundary.md`, `workflow-router/reference/project-overlay.md` (formato del catálogo), sus espejos en `templates/`, `scripts/validate-kit-boundary.mjs` si valida el formato | AC-1, AC-2 | UC-1, UC-5 | Test del validador | Datos vacíos | `npm run check:workflow` y fixture regenerado | Diff del fixture: solo hashes |

**Fuera de alcance**: generar archivos; tocar los textos de niveles.
**Chequeos de calidad**: contrato del catálogo (las otras tablas se leen igual); espejos de `templates/` idénticos; `No aplica` para tenancy, i18n y rendimiento.
**Activación**: No aplica; sin tabla no hay cambio.

**Condiciones de parada**:

- `projectIndexTable` no admite una cuarta tabla sin cambiar la lectura de las otras tres.
- Un test existente de las tablas `Skills`, `Shadows` o `Delegates` cambia de resultado.

**Definition of Done**:

- Cada slice está `VERIFIED`, no solo implementado
- AC-1, AC-3, AC-4 y AC-5 tienen evidencia; AC-2 se cumple para el lector
- Los tests enfocados y `check:workflow` pasan
- El fixture de modo repo se regeneró y su diff tiene solo hashes

### Fase 2 - Reglas generadas

**Objetivo**: una fila válida produce el archivo nativo de cada runtime que lo admite, con su ciclo de vida.

| ID | Resultado | Depende de | Alcance / archivos probables | Criterios de aceptación | Casos de uso | Tests | Edge cases | Validación | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P2-S1 | `.claude/rules/` es carpeta compartida en manifiesto y contrato | P1-S3 | `.agents/workflow-kit/manifest.json`, `templates/template-manifest.json` si la lista vive ahí, `.agents/kit-boundary.md`, `scripts/validate-kit-boundary.mjs` | AC-12 | UC-8 | Test del validador | Permisos (archivo propio) | `node scripts/validate-kit-boundary.mjs` y su test | Salida en verde |
| P2-S2 | El puntero de Claude Code se crea, queda sin cambios, se retira y queda pendiente; `doctor` lo vigila | P2-S1 | `src/project-catalog.mjs` (ruta y render), `src/planner.mjs`, `src/doctor.mjs` | AC-6, AC-7, AC-10, AC-11, AC-13, AC-14 | UC-1, UC-2, UC-4, UC-5 | CLI en repositorio temporal; modo plugin | Datos vacíos (plantilla), Permisos, Concurrencia/orden | `node --test test/project-standard-rules.test.mjs test/project-skill-wrappers.test.mjs` | Salida en verde |
| P2-S3 | Copilot: `applyTo` de la fila en la copia de la capa, copia de `stack`, y puntero `standard-*` de un pattern | P2-S2 | `src/project-instructions.mjs`, `src/planner.mjs` | AC-8, AC-9, AC-10, AC-11, AC-14 | UC-1, UC-2, UC-4 | `test/project-instructions.test.mjs` y CLI | Concurrencia/orden, Permisos | `node --test test/project-instructions.test.mjs test/project-standard-rules.test.mjs` y fixture regenerado | Diff del fixture: solo hashes |

**Fuera de alcance**: archivos para Codex, OpenCode y Antigravity; una opción para desactivar las reglas.
**Chequeos de calidad**: INV-OWN-01 (nada bajo `.agents/project/**`); un solo lector de filas; el contenido generado no nombra rutas del kit; `No aplica` para tenancy e i18n.
**Activación**: No aplica; un repositorio instalado no recibe archivos hasta que su índice tenga filas.

**Condiciones de parada**:

- En modo plugin el CLI no genera hoy las copias de Copilot (supuesto de 2.11): detenerse y consultar antes de P2-S3.
- Un archivo generado nuevo choca con uno que el kit ya entrega en `.github/instructions/`.
- Retirar un archivo generado exige cambiar el formato de install state.

**Definition of Done**:

- Cada slice está `VERIFIED`, no solo implementado
- AC-6 a AC-14 tienen evidencia
- Los tests enfocados pasan y la suite completa no baja
- El fixture de modo repo se regeneró y su diff tiene solo hashes

### Fase 3 - Textos del workflow y release

**Objetivo**: N1, N2 y N3 leen las fuentes que coinciden, en todo runtime, y sale `0.27.0-path-bound-standards`.

| ID | Resultado | Depende de | Alcance / archivos probables | Criterios de aceptación | Casos de uso | Tests | Edge cases | Validación | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P3-S1 | La regla N1 de 2.4 está en la fuente y en cada adapter | P1-S3 | `.agents/instructions.md` (bloque del pre-filtro y tabla de niveles), adapters y espejos vía `node scripts/sync-level-prefilter.mjs --write` | AC-15, AC-17 | UC-5, UC-6 | Contrato de texto; `update` desde `0.26.0` y `rollback` | Límites (más de dos fuentes), Rollout/rollback | `node --test test/level-prefilter-router.test.mjs test/project-standard-rules.test.mjs` y `node scripts/sync-level-prefilter.mjs` | Salida en verde |
| P3-S2 | N2, N3 y el matcher leen la tabla; las plantillas de capa la nombran | P3-S1 | `implement-change/SKILL.md` (paso 4), `workflow-router/reference/project-overlay.md`, plantillas `backend.md` y `frontend.md`, espejos | AC-16 | UC-7 | Contrato de texto | No aplica: solo texto | `npm run check:workflow` | Salida en verde |
| P3-S3 | Release `0.27.0-path-bound-standards` | P2-S3, P3-S2 | `package.json`, manifiestos, `CHANGELOG.md`, `README.md` y `docs/quickstart.md` (cómo declarar un estándar), `docs/versioning.md`, `docs/legal/overlay-authorship.json`, fixture de modo repo | AC-2, AC-18 | UC-5, UC-8 | Suite completa y checks | Rollout/rollback | `node --test test/` y `npm run check && npm run check:workflow && npm run check:docs && npm run check:release && npm run check:legal` | Salida en verde y diff del fixture |

**Fuera de alcance**: el tag, la rama `plugin` y el merge (son del mantenedor); la prueba en runtimes reales.
**Chequeos de calidad**: tamaño de las skills (`validate-skill-size`); neutralidad de stack; el bloque del pre-filtro no crece más de tres líneas; `No aplica` para tenancy y rendimiento.
**Activación**: `workflow-kit update --apply` en cada repositorio instalado regenera el bloque entre marcadores; `workflow-kit rollback` lo revierte. Sin paso para datos existentes.

**Condiciones de parada**:

- La regla N1 no cabe en el bloque del pre-filtro sin pasar el límite de tamaño de un adapter.
- `implement-change/SKILL.md` pasa el límite de `validate-skill-size`.
- El diff del fixture trae algo distinto de hashes y versión.

**Definition of Done**:

- Cada slice está `VERIFIED`, no solo implementado
- AC-2 y AC-15 a AC-18 tienen evidencia
- La suite completa y los cinco checks pasan
- La sección 10 lista lo no verificado en runtimes reales

### Fase Futura _(fuera de alcance de este PRD)_

- Checks ejecutables por patrón (recomendación 5 de la auditoría).
- Bloque de seguridad y operabilidad en el quality gate (recomendación 6).
- Versión mínima del kit en modo plugin; puntos de extensión en skills del kit y `stack.md` con default; entrada nativa a skills del proyecto sin el runtime `claude` (acordados el 2026-12-10).
- Reglas por ruta para Codex, OpenCode y Antigravity, si llegan a tener un mecanismo que no escriba en carpetas del proyecto.
- Opción para desactivar las reglas generadas, si un equipo la pide.

---

## 5. Decisiones Tomadas

| # | Pregunta | Respuesta | Impacto en diseño |
| --- | --- | --- | --- |
| 1 | ¿Va antes de los PRD acordados el 2026-12-10? | Sí (usuario, 2026-12-28) | Fase Futura los conserva |
| 2 | ¿Entran los checks por patrón y el bloque de seguridad? | No, PRD propios | Alcance estricto |
| 3 | ¿Dónde vive el glob? | Tabla nueva `Standards`. Descartado: quinta columna en `Skills`, que rompe los índices existentes | 2.1 |
| 4 | ¿Qué puede nombrar una fila? | Capas y skills `Pattern`; nunca un runbook | 2.2 |
| 5 | ¿Qué runtimes reciben regla nativa? | Claude Code y Copilot. Descartado: `AGENTS.md` anidados para Codex (carpetas del proyecto) | 2.3 |
| 6 | ¿Copia o puntero? | Copilot conserva la copia de una capa; Claude Code recibe puntero; un pattern es puntero en los dos | 2.3 |
| 7 | ¿Qué pasa con un `applyTo` escrito a mano? | La fila gana; sin fila sigue valiendo; sin migración | 2.3, AC-8 |
| 8 | ¿Qué lee N1? | Las fuentes que coinciden, máximo dos, capas primero; el resto se nombra | 2.4 |
| 9 | Columnas de la tabla | `Source` y `Applies to`. La columna `Standard` propuesta en la ronda de preguntas se quitó al fijar el patrón: una fuente tiene una sola fila, así que su nombre ya identifica la regla. Mostrada al usuario con el borrador; el PRD se aprobó con ella | 2.1 |
| 10 | ¿La fuente se escribe como nombre o como ruta? | Nombre, como la columna `Skill` de `Delegates`; el CLI no lee `paths.json` | 2.1 |
| 11 | ¿Dónde escribe el kit en `.claude/rules/`? | Solo bajo `workflow-kit/`, para no chocar con reglas del proyecto | 2.3, POST-2 |
| 12 | Sintaxis de un glob | Subconjunto común: `*`, `**`, sin llaves ni corchetes | 2.2 regla 5 |
| 13 | Casos borde | Confirmados por el usuario el 2026-12-28 | 2.9 |
| 14 | Feature flag | No | 2.11 |
| 15 | Forma de entrega | Un PRD, tres fases, un PR con un commit por fase; versión `0.27.0-path-bound-standards` | Sección 4 |

---

## 6. Preguntas Abiertas

| # | Pregunta | Bloquea | Área |
| --- | --- | --- | --- |

_(Vacío = PRD listo para implementar)_

---

## 7. Riesgos y Mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
| --- | --- | --- | --- |
| El agente ignora el puntero y no lee la fuente | Media | Medio | El texto de N1, N2 y N3 ordena la misma lectura; la línea N1 la hace visible al usuario; queda como no verificado en runtimes reales |
| La copia de Copilot y la capa divergen | Baja | Medio | `project-instructions/wrapper-stale` ya lo avisa |
| Un glob mal escrito carga la regla de Claude Code sin alcance | Baja | Medio | La regla 5 limita los caracteres y el render pone comillas; test de unidad |
| N1 deja de ser liviano | Media | Medio | Tope de dos fuentes; la tabla es lo único que se lee antes del sí |
| El bloque del pre-filtro crece y sube el costo fijo de cada sesión | Media | Bajo | Chequeo de calidad de la fase 3: no más de tres líneas |
| `doctor` tarda en un repositorio grande | Baja | Bajo | Se detiene en la primera coincidencia y a las 20.000 entradas |
| Otro lote cambia los mismos textos mientras tanto | Baja | Medio | Un solo PR; el fixture se regenera por fase |

---

## 8. Definition of Done Global

- [ ] Todas las fases completadas
- [ ] `node --test test/` en verde
- [ ] `npm run check`, `check:workflow`, `check:docs`, `check:release` y `check:legal` sin hallazgos
- [ ] Retrocompatibilidad: un repositorio sin tabla `Standards` recibe el mismo plan que antes, verificado con el fixture de modo repo
- [ ] Identificadores en inglés, según el Pattern Lock
- [ ] Errores manejados según la convención del proyecto: una fila inválida es una nota y un aviso, nunca una falla del comando
- [ ] Todo AC tiene al menos un caso de uso vinculado y todo caso de uso tiene al menos un AC vinculado
- [ ] Todo caso de uso tiene al menos un test en la Estrategia de Tests
- [ ] La Matriz de Edge Cases cubre las seis categorías obligatorias
- [ ] `UI lock: not-applicable` tiene una razón de una línea

---

## 9. Matriz de Trazabilidad

| Criterio de aceptación | Caso de uso | Fase / slice | Evidencia de test | Edge case(s) | Evidencia de validación | Estado |
| --- | --- | --- | --- | --- | --- | --- |
| AC-1 | UC-1, UC-2 | P1-S1, P1-S3 | `test/project-standards.test.mjs` | Datos vacíos | Test en verde | Pendiente |
| AC-2 | UC-5 | P1-S3, P3-S3 | Fixture de modo repo | Datos vacíos | Diff del fixture | Pendiente |
| AC-3 | UC-3 | P1-S1, P1-S2 | `test/project-standards.test.mjs`, `test/project-overlay-lint.test.mjs` | Errores, Límites | Tests en verde | Pendiente |
| AC-4 | UC-3 | P1-S1 | `test/project-standards.test.mjs` | Errores | Test en verde | Pendiente |
| AC-5 | UC-3 | P1-S2 | `test/project-overlay-lint.test.mjs` | Límites | Test en verde | Pendiente |
| AC-6 | UC-1, UC-2 | P2-S2 | `test/project-standard-rules.test.mjs` | Concurrencia/orden | Test en verde | Pendiente |
| AC-7 | UC-5 | P2-S2 | `test/project-standard-rules.test.mjs` | Datos vacíos | Test en verde | Pendiente |
| AC-8 | UC-1 | P2-S3 | `test/project-instructions.test.mjs` | Concurrencia/orden | Test en verde | Pendiente |
| AC-9 | UC-2 | P2-S3 | `test/project-standard-rules.test.mjs` | Permisos | Test en verde | Pendiente |
| AC-10 | UC-3 | P2-S2, P2-S3 | `test/project-standard-rules.test.mjs` | Datos vacíos (plantilla) | Test en verde | Pendiente |
| AC-11 | UC-4 | P2-S2, P2-S3 | `test/project-standard-rules.test.mjs` | Permisos, Concurrencia/orden | Test en verde | Pendiente |
| AC-12 | UC-8 | P2-S1 | Test de `validate-kit-boundary` | Permisos | `node scripts/validate-kit-boundary.mjs` | Pendiente |
| AC-13 | UC-4 | P2-S2 | `test/project-standard-rules.test.mjs` | Concurrencia/orden | Test en verde | Pendiente |
| AC-14 | UC-1 | P2-S2, P2-S3 | `test/project-standard-rules.test.mjs`, `test/plugin-mode-doctor.test.mjs` | Rollout/rollback | Test en verde | Pendiente |
| AC-15 | UC-6 | P3-S1 | `test/level-prefilter-router.test.mjs` | Límites (más de dos) | `node scripts/sync-level-prefilter.mjs` | Pendiente |
| AC-16 | UC-7 | P3-S2 | Test de texto | No aplica: solo texto | `npm run check:workflow` | Pendiente |
| AC-17 | UC-5 | P3-S1 | `test/project-standard-rules.test.mjs` | Rollout/rollback | Test en verde | Pendiente |
| AC-18 | UC-8 | P3-S3 | Suite completa | Rollout/rollback | Los cinco checks | Pendiente |

---

## 10. Evidencia de Implementación

**Estado**: Cerrada

| Campo | Evidencia durable |
| --- | --- |
| Cambios entregados | F1: tabla `Standards` en `src/migration.mjs`, lector y globs en `src/project-catalog.mjs`, avisos en `src/project-overlay-lint.mjs`, notas del plan en `src/planner.mjs`. F2: `.claude/rules/` compartida en el manifiesto; punteros de Claude Code y de Copilot y su ciclo de vida en `src/planner.mjs`, `src/project-catalog.mjs` y `src/doctor.mjs`; `applyTo` desde la fila y copia de `stack` en `src/project-instructions.mjs`. F3: regla N1 en `.agents/instructions.md` y los cuatro adapters, `implement-change`, `workflow-router`, plantillas de capa; versión `0.27.0-path-bound-standards`, `CHANGELOG.md`, `README.md`, `docs/quickstart.md`, `docs/versioning.md`. Fuera del PRD, en la misma release: `actions/setup-node` 7.2.0 en `ci.yml` (el PR de Dependabot no podía unirse sin subir versión) |
| Criterios de aceptación | AC-1 a AC-18: COMPLETE. Tests en `test/project-standards.test.mjs`, `test/project-standard-rules.test.mjs`, `test/project-overlay-lint.test.mjs`, `test/project-instructions.test.mjs`, `test/kit-boundary.test.mjs`, `test/kit-manifest.test.mjs`, `test/shared-runtime-folders.test.mjs`, `test/level-prefilter-router.test.mjs` y el fixture de modo repo. AC-15 y AC-16 son contratos de texto |
| Validaciones ejecutadas | `node --test test/*.test.mjs` sobre una copia del commit de reparaciones 1: 1089 de 1089 PASS; sobre `35e40f7`: 1090 de 1091, con un fallo de `test/apply-recovery.test.mjs` (dos `apply` simultáneos) mientras otro proceso corría el CLI en la misma máquina; ese archivo, que la rama no toca, pasó 30 de 30 tres veces seguidas en solitario. CI del PR: las tres versiones de Node. `npm run check`, `check:workflow`, `check:docs`, `check:release`, `check:legal`: PASS. Fixture de modo repo regenerado en cada commit: su diff tiene solo hashes de los textos tocados |
| Calidad y QA | QA con contexto fresco: F1 (`ready_to_close: yes`, 5 hallazgos bajos reparados), F2 (`no`: 1 medio y 1 bajo, reparados), revisión final de la rama (`no`: 2 medios y 5 bajos, reparados), reentrada acotada (`ready_to_close: yes`, 2 bajos de changelog reparados). Sin regresión para un repo sin tabla: planes y archivos idénticos a `main` en 4 formas de repo, 2 modos y 3 comandos |
| Referencia de cambio | Rama `feat/path-bound-standards`: `083eb93` (F1), `bde989f` (F2), `60a58a8` (F3), `82b7e7f` y `35e40f7` (reparaciones) |
| Riesgos o waivers | Sin waivers. No verificado en un runtime real: que un agente siga el puntero, las lecturas de N1, N2 y N3 (UC-6, UC-7) y que un subagente reciba las reglas por ruta. AC-17 se prueba simulando el bloque anterior del kit, no con una instalación real de `0.26.0` |
| Checks reutilizados | Ninguno |
| Iteraciones y causa | Reparación de F1: `hueco del PRD` (segmento `.` en un glob, nombre de skill repetido, AC-3 contradecía la regla 2). Reparaciones 1 y 2: `error de implementación` (retiro con fila inválida; copia de `stack` en cambio de modo; textos de N1 sin actualizar fuera del pre-filtro) y `hueco del PRD` (archivo propio en la ruta de la copia de `stack`) |
| Modo de ejecución | autonomous |
| Fecha de cierre | 2026-12-28 |

### Comportamiento entregado que el PRD no describía

- Un `stack.instructions.md` propio (sin la nota de generado): `update` no genera la copia y lo dice en una nota; `init` lo sobrescribe con backup.
- Mientras la tabla tenga una fila inválida o no se pueda leer, no se retira ningún puntero; es más amplio que "una fila inválida no retira nada".
- La copia de `stack` ya creada comparte el destino de la copia de `backend` en `update`, cambio de modo y cambio de runtimes; sin fila válida deja de actualizarse y no se vuelve a crear.
- En N2 y N3 una capa sin fila se sigue leyendo a criterio, además de las fuentes que coinciden.
- `doctor` no avisa de los globs que quedan sin resolver al llegar a 20.000 entradas o a una carpeta ilegible.

### Resumen del Ledger de Hallazgos

Ningún hallazgo `critical` ni `high`. Medios: 3, todos `repaired` (copia propia de `stack` sobrescrita; copia de `stack` borrada en cambio de modo; pasos de `level-n1.md` sin la lectura de `Standards`). Bajos: 13, todos `repaired`.

### Pendiente del mantenedor

Tag `v0.27.0-path-bound-standards`, publicación de la rama `plugin`, el hash del merge en `docs/versioning.md` y la prueba en runtimes reales.
