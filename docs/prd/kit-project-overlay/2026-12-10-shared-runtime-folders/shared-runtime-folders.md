# PRD: Carpetas compartidas de los runtimes, delegados y entrada nativa del proyecto

**Ticket**: Seguimiento de la épica `kit-project-overlay` (cerrada con pendientes); no reabre la épica
**Autor**: Agente (sesión de contrato kit/proyecto)
**Fecha**: 2026-12-10
**Estado**: Aprobado (por el usuario el 2026-12-10: "Apruebo el PRD")
**Modo**: completo

---

## 1. Contexto y Objetivo

El kit separa lo suyo de lo del proyecto con un manifiesto y el overlay `.agents/project/**`. Quedan tres huecos para un equipo real. Primero, el manifiesto declara enteras como del kit las carpetas donde los runtimes buscan agentes y skills (`.claude/agents/`, `.claude/skills/`, `.github/agents/`, `.github/instructions/`, `.codex/agents/`): el CLI ya respeta los archivos propios que hay ahí, pero ni el contrato lo dice ni un test lo fija. Segundo, el overlay admite skills propias y no delegados propios, así que el orquestador nunca usa un agente del equipo. Tercero, una skill o runbook del proyecto solo se alcanza por el router; no se puede invocar por su nombre.

> **Alcance estricto**: (F1) el campo `shared` del manifiesto, los textos del contrato y los tests que fijan el comportamiento actual con archivos propios; (F2) la tabla `Delegates` del catálogo del proyecto y los adaptadores que `workflow-kit update` genera desde ella para Claude Code, Copilot y Codex, en modo repo y plugin, más la regla del orquestador; (F3) los wrappers de Claude Code para las skills del proyecto y la verificación documentada de Copilot y Codex. **No incluye**: versión mínima del kit en modo plugin, puntos de extensión nuevos en las skills del kit, `stack.md` con default del kit (los dos PRD siguientes), wrappers para Copilot o Codex, reemplazar un rol del kit con un delegado propio, ni un comando nuevo del CLI.

**Sketch heredado**: `docs/design/kit-project-overlay-sketch.md` (Locked, opción B); este PRD no lo invierte
**UI lock**: not-applicable
**Visible UI**: No. Cambia texto del plan y de `doctor` en la terminal; no hay pantalla ni página.

### Contexto de Épica Padre

**parent_epic**: `docs/epics/kit-project-overlay/kit-project-overlay.md`

| Invariante heredada | AC hijo | Estado | Change request aprobado |
| --- | --- | --- | --- |
| INV-OWN-01 | AC-2, AC-13, AC-18 | Mapeada | No aplica |
| INV-OWN-02 | AC-1, AC-5 | Mapeada | No aplica |
| INV-EXT-01 | AC-15 | Mapeada | No aplica |
| INV-EXT-02 | AC-20 | Mapeada (no cambia shadows; la suite existente sigue en verde) | No aplica |
| INV-PATH-01 | AC-9, AC-14, AC-17 | Mapeada | No aplica |
| INV-DIST-01 | AC-14, AC-20 | Mapeada | No aplica |
| INV-DIST-02 | AC-20 | Mapeada (`check:workflow` corre el build del plugin) | No aplica |
| INV-RUN-01 | AC-13 | Mapeada (el CLI no escribe runbooks ni el índice) | No aplica |
| INV-RUN-02 | AC-17 | Mapeada | No aplica |
| INV-NEUT-01 | AC-20 | Mapeada (`validate-stack-neutrality` dentro de `check:workflow`) | No aplica |
| INV-MIG-01 | AC-12, AC-20 | Mapeada (sin migración de layout; dry-run, backup, idempotencia y rollback) | No aplica |
| INV-SEQ-01 | No aplica | Gate cumplido antes de F1 | No aplica |
| INV-CUT-01 | AC-20 | Mapeada | No aplica |

Change request **CR-SRF-01** (usuario, 2026-12-10): revierte, solo para Claude Code, la decisión P1 del PRD 1 ("las skills del proyecto se alcanzan solo por el router, sin stubs ni symlinks"). No toca ninguna invariante. Motivo: un runbook propio debe poder invocarse por nombre en el runtime que lo permite. "Solo para Claude Code" dice qué genera el CLI (wrappers en la carpeta de skills de Claude Code y solo con el runtime `claude` instalado), no quién puede leerlos: otros runtimes leen esa misma carpeta (decisión 20). El límite de inversión de la épica (cuatro PRD) no se reabre: este PRD es un seguimiento aprobado por el usuario el 2026-12-10.

**Path vivo heredado**: el modo repo debe seguir funcionando igual (INV-DIST-01)
**Secuencia de corte heredada**: F1 → (F2 ∥ F3) → F4; este PRD va después de F4
**Este PRD respeta el corte**: Sí

### Contrato entre Fases

**Ledger leido**: `docs/epics/kit-project-overlay/kit-project-overlay-ledger.md`
**PRD anterior en la cola**: `docs/prd/kit-project-overlay/2026-11-22-plugin-mode-pilot/plugin-mode-pilot.md`

**Precondiciones**:

| ID | Precondición | Origen (PRD/ledger) | Verificado en discovery |
| --- | --- | --- | --- |
| PRE-1 | El CLI toma el ownership del manifiesto | PRD 2, INV-OWN-02 | Sí: `src/kit-manifest.mjs` (`classifyPath`) |
| PRE-2 | `install-state` 2.0.0 con `mode`, `delete_with_backup` y journal de rollback | PRD 2 | Sí: `src/planner.mjs` (`buildNextInstallState`, `planRetiredFiles`) |
| PRE-3 | Los renderers de agentes tienen variante plugin | PRD 4, D2 | Sí: `src/planner.mjs` (`pluginProfileAgentFiles`), `src/model-profiles.mjs` |
| PRE-4 | Tabla `Skills` con clases `Pattern` y `Runbook` | PRD 1 y PRD 3 | Sí: `scripts/validate-kit-boundary.mjs` (`validateProjectOverlay`) |
| PRE-5 | El CLI 0.25.1 no toca ni reporta un archivo propio en las carpetas de los runtimes | Discovery 2026-12-10 | Sí: `init`, `update`, cambio a plugin y `doctor` sobre repos temporales |

**Postcondiciones**:

| ID | Postcondición | Cómo se prueba |
| --- | --- | --- |
| POST-1 | El manifiesto marca las carpetas compartidas con `shared: true` y el CLI las lee de ahí | AC-1, AC-5 |
| POST-2 | El catálogo del proyecto admite la tabla `Delegates` con el formato de 2.2 | AC-9, AC-11 |
| POST-3 | Todo archivo generado desde el overlay lleva la marca `Generated by workflow-kit from .agents/project/index.md. Do not edit.` | AC-9, AC-17 |
| POST-4 | `doctor` tiene los códigos `project/delegate-invalid` y `project/generated-out-of-date` | AC-11, AC-16 |

### Estado Actual

| Capa | Componente | Archivo |
| --- | --- | --- |
| Contrato | Cinco carpetas de runtimes declaradas enteras como `derived` | `.agents/workflow-kit/manifest.json`, `.agents/workflow-kit/manifest.schema.json` |
| Contrato | Sin regla para archivos nativos propios; dice que una ruta sin dueño "nunca se toca" aunque el CLI mezcla `.gitignore` y dos claves de settings | `.agents/kit-boundary.md` |
| Docs | Afirma que el updater no lee el manifiesto (falso desde 0.22.0) | `docs/project-boundaries.md` |
| CLI | Lista de carpetas de agentes escrita a mano | `src/doctor.mjs` (`agentFolders`) |
| CLI | En modo plugin, una ruta propia faltante bajo una carpeta de runtime no se reporta | `src/workspace-diagnostics.mjs` |
| CLI | Archivos generados desde el overlay (wrappers de Copilot) | `src/project-instructions.mjs`, `src/planner.mjs` (`projectInstructionWrapperOperations`) |
| CLI | Renderers de delegados por runtime y perfil | `src/model-profiles.mjs`, `scripts/delegate-agent-catalog.json` |
| CLI | Lectura de las tablas `Skills` y `Shadows` | `src/migration.mjs` (`projectIndexTableRows`) |
| Validador | Reglas del catálogo del proyecto, solo en el repo fuente | `scripts/validate-kit-boundary.mjs` (`validateProjectOverlay`) |
| Kit | Wrappers de Claude solo para skills del kit | `scripts/sync-claude-skills.mjs` |
| Kit | Reglas de ruteo del overlay; "el router es la única vía" | `.agents/skills/00-router/workflow-router/reference/project-overlay.md` |
| Kit | Alta de skills del proyecto | `.agents/skills/06-patterns/authoring/add-project-pattern/SKILL.md` |

---

## 2. Requerimientos Funcionales

### 2.1 Elementos nuevos

| Elemento | Tipo | Obligatorio | Descripción |
| --- | --- | --- | --- |
| `paths[].shared` | boolean del manifiesto | No | Solo en entradas de carpeta (terminan en `/`). El kit posee ahí únicamente los archivos que distribuye o que `install-state` registra; cualquier otro es del proyecto. |
| Tabla `## Delegates` | tabla de `.agents/project/index.md` | No | Columnas, en orden: `Delegate`, `Skill`, `Use when`, `Writes`, `Tier`. |
| `Delegate` | slug | Sí | `^[a-z0-9]+(-[a-z0-9]+)*$`, hasta 40 caracteres, único en la tabla, distinto de todo slug de `delegate-agent-catalog.json`. |
| `Skill` | nombre | Sí | Una fila de `Skills` con clase `Pattern` cuyo archivo existe. Su `Physical path` es el contrato de ejecución. |
| `Use when` | texto de una línea | Sí | Señal del slice; es la descripción del adaptador, con las comillas dobles cambiadas por simples como en los wrappers del kit. |
| `Writes` | enumeración `DelegateWrites` | Sí | `Yes` o `No`. |
| `Tier` | enumeración `ModelTier` (existente) | Sí | `Grande`, `Mediano` o `Liviano`. |
| `project/delegate-invalid` | código de `doctor` (warning) | n/a | Una fila de `Delegates` que no cumple el formato; nombra la fila y el motivo. |
| `project/generated-out-of-date` | código de `doctor` (warning) | n/a | Un archivo generado desde el overlay falta, o está registrado, sin editar y `update` lo reescribiría; nombra `workflow-kit update`. Uno editado a mano, o un archivo propio no registrado en esa ruta, no lleva este código: queda con el aviso pendiente `boundary/pending-*` y su decisión. |

### 2.2 Regla de Negocio: carpetas compartidas

> **Decisión confirmada**: en una carpeta con `shared: true` el kit posee solo los archivos que distribuye o que registró en `install-state`. Todo otro archivo es del proyecto: ningún comando lo escribe, mueve, borra ni reporta.

**Condición de aplicación**: `init`, `update` (incluidos los cambios de modo), `rollback` y `doctor`.
**Alcance de la regla**: `.claude/agents/`, `.claude/skills/`, `.github/agents/`, `.github/instructions/`, `.codex/agents/`.
**Datos afectados**: la clasificación de rutas en `doctor` y en el diagnóstico del contexto del proyecto.
**Datos NO afectados**: `.agents/skills/**` sigue sellada (un archivo propio ahí se reporta como `boundary/unowned-path`); el plan de `init` y `update` no cambia.
**Resultado**: choque de nombres con un archivo del kit no registrado: `init` lo sobrescribe con respaldo y lo muestra en el plan; `update` lo deja pendiente (`skip_modified`) sin tocarlo.

### 2.3 Regla de Negocio: archivos que el kit mezcla sin poseer

> **Decisión confirmada**: `.gitignore` y los archivos de settings del plugin (`.claude/settings.json`, `.github/copilot/settings.json`) son del proyecto y no tienen clase. El kit solo agrega las líneas de `ignore_entries` y las dos claves del plugin; el contrato lo dice así en vez de "nunca se toca".

**Condición de aplicación**: texto de `.agents/kit-boundary.md` y `docs/project-boundaries.md`.
**Datos NO afectados**: el comportamiento del CLI.
**Resultado**: el contrato y el CLI dicen lo mismo.

### 2.4 Regla de Negocio: delegados del proyecto

> **Decisión confirmada**: un delegado del proyecto es una skill `Pattern` del proyecto más una fila en `Delegates`. `workflow-kit update` genera, para cada runtime instalado entre `claude`, `copilot` y `codex`, su adaptador en la ruta estándar (`.claude/agents/<slug>.md`, `.github/agents/<slug>.agent.md`, `.codex/agents/<slug>.toml`). Los delegados propios se suman a los del kit y nunca reemplazan un rol del kit.

**Condición de aplicación**: `init` y `update`, en modo repo y plugin (en plugin, solo `claude` y `copilot`, con la variante que nombra la raíz del kit).
**Alcance de la regla**: filas válidas de `Delegates`.
**Nivel efectivo**: el `Tier` de la fila si está en `allowedTiers` del perfil del runtime; si no, el menor nivel permitido que sea superior (`Liviano` pasa a `Mediano` en `calidad` y `equilibrado`).
**Fila inválida**: no se escribe ni se borra nada de esa fila; el plan agrega una línea con la fila y el motivo; el comando no falla.
**Fila eliminada**: sus adaptadores se retiran como cualquier archivo generado: sin editar, `delete_with_backup`; editado, queda pendiente (`retired_edited`).
**Datos NO afectados**: `.agents/project/**` (solo se lee); los delegados del kit y la matriz de roles.
**Resultado**: el adaptador lleva la marca de POST-3, apunta a la skill del proyecto y a `.agents/delegation/delegate-contract.md`, y `install-state` lo registra con clase `derived`. El nombre del agente en cada runtime es el slug (un delegado propio no tiene alias).

**Regla del orquestador** (texto del kit): cuando el `Use when` de una fila calza con un slice o con una tarea acotada, el orquestador puede asignarla a ese delegado; lo nombra en el plan como `project delegate <slug>`, le pasa la ruta de la skill del proyecto como skill del rol en el slice lock y respeta `Writes`. Un delegado propio nunca ejecuta un runbook. Si el adaptador no existe para el runtime activo, el orquestador ejecuta la skill en línea y lo dice.

### 2.5 Regla de Negocio: entrada nativa a las skills del proyecto

> **Decisión confirmada**: con el runtime `claude` instalado, `workflow-kit update` genera `.claude/skills/<name>/SKILL.md` por cada fila válida de `Skills`. El wrapper lleva `disable-model-invocation: true`, la marca de POST-3 y la instrucción de cargar el `Physical path`. Para un `Runbook` exige aplicar antes del primer paso las reglas de runbooks del kit, así que la confirmación de los pasos irreversibles no cambia.

**Condición de aplicación**: `init` y `update`, modo repo y plugin. En modo plugin el wrapper nombra las reglas del kit a través de la skill `kit-root` del plugin, igual que los adaptadores.
**Fila válida de `Skills`**: el nombre no es el de una skill del kit (incluida `kit-root`, la skill raíz del plugin: decisión 21), la clase es `Pattern` o `Runbook`, la ruta está bajo `.agents/project/skills/` y el archivo existe (las reglas que hoy aplica `validateProjectOverlay`).
**Fila válida sin wrapper** (decisión 21): una fila válida no recibe wrapper cuando su nombre no sirve como nombre de skill (minúsculas, dígitos y guiones simples, hasta 64 caracteres; VS Code exige además que `name` sea igual a la carpeta), cuando el nombre se repite en la tabla o cuando su `Trigger` está vacío. La fila sigue alcanzable por el router; el plan lo dice con una nota y no escribe ni borra nada de ella. Las notas de `Skills` solo aparecen con el runtime `claude` instalado o con wrappers ya registrados, así que un repo sin `claude` no ve nada nuevo.
**Datos NO afectados**: las skills del proyecto; el ruteo por el router sigue igual.
**Validez fuera de Claude Code** (decisión 20): el wrapper se escribe para valer en cualquier runtime que lea esa carpeta. La regla de runbooks va en el cuerpo del wrapper y no depende de `disable-model-invocation`; en modo plugin el wrapper nombra la skill de la raíz del kit de las dos formas (`fhh:kit-root` y `kit-root`), como los adaptadores de delegados.
**Resultado**: `/name` en Claude Code carga la skill del proyecto. Según la documentación consultada en P3-S1 (2026-12-10), Copilot CLI y las sesiones de VS Code con el arnés de Claude también leen `.claude/skills/`, así que en un repo con el runtime `claude` instalado ven el mismo wrapper; su ejecución real no está verificada. El CLI no genera nada para Copilot ni para Codex: un repo sin el runtime `claude` sigue solo por router, y Codex solo lee `.agents/skills`.

### 2.6 Criterios de Aceptación

| ID | Dado | Cuando | Entonces | Evidencia esperada |
| --- | --- | --- | --- | --- |
| AC-1 | El manifiesto del kit | Se carga y se valida | Las cinco carpetas de 2.2 llevan `shared: true`; `shared` en una entrada de archivo hace fallar la carga con un mensaje que nombra la entrada | `test/kit-manifest.test.mjs` |
| AC-2 | Un repo con un archivo propio en cada carpeta compartida | `init`, `update`, `update --mode plugin`, `update --mode repo` y `rollback`, con `--apply` | Cada archivo propio queda byte a byte igual, no aparece en ninguna operación del plan ni en `install-state` | `test/shared-runtime-folders.test.mjs` |
| AC-3 | El mismo repo, sin install, en modo repo y en modo plugin | `doctor` | Ningún diagnóstico nombra un archivo propio de una carpeta compartida | `test/shared-runtime-folders.test.mjs` |
| AC-4 | Un archivo propio, no registrado, en la ruta de un archivo del kit | `init`; y `update` cuando el kit agrega esa ruta | `init`: `overwrite_with_backup` y el respaldo guarda el contenido propio. `update`: `skip_modified` con motivo `unrecorded_kit_file` y el archivo intacto | `test/shared-runtime-folders.test.mjs` |
| AC-5 | El código de `doctor` | Se busca una lista de carpetas de runtime | No hay ninguna escrita a mano: salen de las entradas `shared`; los tests de modo mezclado existentes pasan sin cambios | `test/plugin-mode-doctor.test.mjs`, guarda de `test/workflow-contract.test.mjs` |
| AC-6 | Modo plugin y un `context.md` que nombra una ruta propia inexistente bajo una carpeta compartida | `doctor` | Reporta `project-context/missing-path` para ella y no para una ruta que el kit distribuye | `test/doctor.test.mjs` |
| AC-7 | Los textos del contrato | `npm run check:workflow` y `npm run check:docs` | `kit-boundary.md` nombra cada carpeta `shared` y los archivos de 2.3; `docs/project-boundaries.md` ya no dice que el updater no lee el manifiesto; el validador falla si una entrada `shared` no está nombrada en `kit-boundary.md` | `test/kit-boundary.test.mjs` |
| AC-8 | Un plan que crea una ruta y un archivo propio que aparece en ella antes de la escritura | `apply` | El contenido propio no se pierde: queda en la ruta o en un `*.workflow-kit-backup-*` junto a ella | `test/shared-runtime-folders.test.mjs` |
| AC-9 | Una fila válida de `Delegates` y los runtimes `claude`, `copilot` y `codex` | `update` | El plan crea los tres adaptadores de 2.4 con la marca de POST-3, la ruta de la skill del proyecto y el contrato de delegados; `install-state` los registra `derived` con su sha | `test/project-delegates.test.mjs` |
| AC-10 | Una fila con `Tier: Liviano` | `update` con perfil `calidad` y luego `--profile claude=costo` | Primero el adaptador usa el modelo de `Mediano`; después, el de `Liviano` | `test/model-profiles.test.mjs`, `test/project-delegates.test.mjs` |
| AC-11 | Una fila inválida por cada causa de 2.1 (slug, slug del kit, duplicado, skill inexistente o `Runbook`, archivo faltante, `Writes`, `Tier`, tabla mal formada) | `update` y `doctor` | `update` termina con código 0, no escribe ni borra nada de esa fila y el plan la nombra con su motivo; `doctor` da `project/delegate-invalid` | `test/project-catalog.test.mjs`, `test/project-delegates.test.mjs` |
| AC-12 | Un delegado ya generado | Se borra su fila y se corre `update` dos veces; luego `rollback` | Sin editar: `delete_with_backup`; editado: pendiente `retired_edited`. El segundo `update` no escribe. `rollback` restaura | `test/project-delegates.test.mjs` |
| AC-13 | Cualquier escenario de AC-9 a AC-12 y AC-17 a AC-18 | Tras cada comando | El árbol `.agents/project/**` queda byte a byte igual | `test/project-delegates.test.mjs`, `test/project-skill-wrappers.test.mjs` |
| AC-14 | Un install en modo plugin con `claude` y `copilot` y una fila válida | `update` y `doctor` | Los adaptadores se escriben en el repo con la variante que nombra la raíz del kit; `doctor` no da `mode/repo-and-plugin` por ellos; no se escribe adaptador de Codex | `test/project-delegates.test.mjs`, `test/plugin-mode-doctor.test.mjs` |
| AC-15 | Los textos del kit | `npm run check:workflow` y el test de contrato | `project-overlay.md` tiene la sección de delegados con las seis reglas de 2.4; `instructions.md` y la matriz de delegados la señalan; `kit-boundary.md` describe la tabla; `add-project-pattern` tiene la variante delegado; `router-evals.md` suma L31 y L32 | `test/project-delegates-text.test.mjs` |
| AC-16 | Una fila válida cuyo archivo generado falta, o está registrado, sin editar y difiere de lo que se generaría | `doctor` | `project/generated-out-of-date` con la ruta y el comando `workflow-kit update`. Un archivo editado a mano, o uno propio no registrado en esa ruta, sale como `boundary/pending-*` con su decisión y sin este código | `test/project-delegates.test.mjs`, `test/project-skill-wrappers.test.mjs` |
| AC-17 | Filas `Pattern` y `Runbook` válidas y el runtime `claude`, en modo repo y plugin | `update` | Se crea `.claude/skills/<name>/SKILL.md` con `name`, `description` igual al `Trigger`, `disable-model-invocation: true`, la marca de POST-3 y la carga del `Physical path`; el de un `Runbook` exige las reglas de runbooks del kit antes del primer paso | `test/project-skill-wrappers.test.mjs` |
| AC-18 | Un wrapper ya generado | Se borra su fila; o existe un archivo propio no registrado en esa ruta | Fila borrada: se retira como en AC-12. Archivo propio: queda intacto y pendiente. Un segundo `update` no escribe | `test/project-skill-wrappers.test.mjs` |
| AC-19 | Los textos y docs de la entrada nativa | `npm run check:workflow` y `npm run check:docs` | `kit-boundary.md`, `instructions.md` y `project-overlay.md` dicen que el CLI genera los wrappers de Claude y que no se copian a mano; la matriz de capacidades registra, con su fuente, qué carpetas de skills leen VS Code Copilot, Copilot CLI y Codex | `test/project-delegates-text.test.mjs`, `test/docs.test.mjs` |
| AC-20 | El PR completo | `npm test`, `check:workflow`, `check:docs`, `check:legal`, `check:release` | Todo en verde; versión, `CHANGELOG.md` y registro legal al día; el fixture del modo plugin regenerado y su diff explicado; el plan de un repo sin tabla `Delegates` ni filas `Skills` es idéntico al de 0.25.1 salvo la versión | Salida de los comandos; `test/plugin-mode.test.mjs` |

### 2.7 Casos de Uso

| ID | Actor | Precondiciones | Flujo principal | Resultado observable (falsable) | AC vinculado |
| --- | --- | --- | --- | --- | --- |
| UC-1 | Equipo con agentes y skills nativos propios | Archivos propios en las carpetas de los runtimes | Instala, actualiza, cambia de modo y deshace | Los archivos propios no cambian ni aparecen en planes o diagnósticos; un choque de nombres nunca pierde contenido | AC-2, AC-3, AC-4, AC-8 |
| UC-2 | Mantenedor del kit | Repo fuente | Edita el manifiesto o el contrato y corre los checks | Un `shared` mal puesto o sin texto en el contrato hace fallar el check | AC-1, AC-5, AC-7 |
| UC-3 | Equipo en modo plugin | `context.md` nombra una ruta propia | Corre `doctor` | La ruta propia faltante se reporta | AC-6 |
| UC-4 | Tech lead | Una skill `Pattern` del proyecto | Agrega la fila en `Delegates` y corre `update` | El adaptador existe en cada runtime instalado, con el nivel del perfil, también en modo plugin | AC-9, AC-10, AC-13, AC-14 |
| UC-5 | Tech lead | Un delegado declarado | Escribe mal una fila, o la borra | El plan y `doctor` nombran el problema; nada se pierde; el retiro es reversible | AC-11, AC-12, AC-16 |
| UC-6 | Orquestador (agente) | Fila válida y adaptador presente | Un slice calza con `Use when` | El plan nombra `project delegate <slug>` y nunca reemplaza un rol del kit | AC-15 |
| UC-7 | Ingeniero en Claude Code | Skill o runbook del proyecto en `Skills` | Escribe `/name` | Se carga la skill del proyecto; un runbook pide confirmación en cada paso irreversible | AC-17, AC-18 |
| UC-8 | Mantenedor del kit | Las tres fases integradas | Prepara el release | Checks en verde y un repo sin tablas no ve ningún cambio | AC-19, AC-20 |

### 2.8 Estrategia de Tests

| Nivel | Objetivo | Caso de uso vinculado | Cobertura esperada | Comando o mecanismo de validación |
| --- | --- | --- | --- | --- |
| Unidad | Validación del manifiesto y `sharedFolders` | UC-2 | Campo aceptado en carpeta y rechazado en archivo | `node --test test/kit-manifest.test.mjs` |
| Unidad | Lectura y validación de `Delegates` y `Skills` | UC-4, UC-5 | Una fila válida y cada causa de invalidez de 2.1 | `node --test test/project-catalog.test.mjs` |
| Unidad | Nivel efectivo y contenido de los adaptadores | UC-4 | Los tres perfiles y los tres runtimes | `node --test test/model-profiles.test.mjs` |
| Integración | CLI sobre repos temporales con archivos propios | UC-1, UC-3 | `init`, `update`, cambios de modo, `rollback`, `doctor` | `node --test test/shared-runtime-folders.test.mjs test/doctor.test.mjs` |
| Integración | Ciclo de vida de los delegados | UC-4, UC-5 | Crear, cambiar perfil, invalidar, retirar, idempotencia, rollback, modo plugin | `node --test test/project-delegates.test.mjs test/plugin-mode-doctor.test.mjs` |
| Integración | Ciclo de vida de los wrappers | UC-7 | `Pattern` y `Runbook`, retiro, choque con archivo propio, modo plugin | `node --test test/project-skill-wrappers.test.mjs` |
| Contrato | Textos del kit, evals y docs | UC-2, UC-6, UC-8 | Secciones y reglas presentes; espejo de plantillas sin drift | `node --test test/kit-boundary.test.mjs test/project-delegates-text.test.mjs && npm run check:workflow && npm run check:docs` |
| Smoke manual | `/name` y un delegado propio en Claude Code real | UC-6, UC-7 | Una invocación de cada uno | Lo corre el mantenedor; un agente no puede (nunca verificado, como el resto de la ejecución en runtimes reales) |

### 2.9 Matriz de Edge Cases

| Categoría | Descripción | Caso de uso vinculado | Capa dueña | Validación | Estado |
| --- | --- | --- | --- | --- | --- |
| Datos vacíos | Repo sin carpetas de runtime, sin `index.md` o con tablas vacías: el plan es el de 0.25.1 | UC-8 | Planner | `test/plugin-mode.test.mjs` (fixture), AC-20 | Verificado: el fixture regenerado en cada fase solo cambia hashes de contenido, y `test/project-skill-wrappers.test.mjs` fija que un install sin índice no planifica ningún wrapper del proyecto |
| Límites | Choque de nombres con un archivo del kit; slug de 40 caracteres; slug igual a uno del kit; fila duplicada | UC-1, UC-5 | Planner y `project-catalog` | AC-4, AC-11 | Verificado: `test/shared-runtime-folders.test.mjs` (AC-4), `test/project-catalog.test.mjs` y `test/project-delegates.test.mjs` (AC-11); para wrappers, los casos de la decisión 21 en `test/project-skill-wrappers.test.mjs` |
| Errores | Tabla mal formada, skill que apunta a un archivo faltante, carpeta compartida que es enlace simbólico o archivo ilegible (se mantiene la guarda actual de rutas) | UC-5, UC-1 | `project-catalog` y `fs-safety` | AC-11; caso de enlace simbólico en `test/shared-runtime-folders.test.mjs` | Verificado: esos tests, más la tabla `Skills` mal formada en `test/project-skill-wrappers.test.mjs`. Sin test propio: la rama de wrappers para un `index.md` ilegible (sección 10) |
| Permisos/tenancy | No aplica: CLI local sin usuarios ni tenants; el único límite es `Writes`, que fija las herramientas del adaptador | UC-4 | Renderer | AC-9 | No aplica, por la razón de la fila; `Writes` verificado en `test/model-profiles.test.mjs` y `test/project-delegates.test.mjs` (AC-9) |
| Concurrencia/orden | Archivo propio que aparece entre el plan y la escritura; `update` corrido dos veces | UC-1, UC-5 | `apply` | AC-8, AC-12 | Verificado: `test/shared-runtime-folders.test.mjs` (AC-8), el segundo `update` de AC-12 y de AC-18 |
| Rollout/rollback | Installs existentes: sin migración; las filas `Skills` que ya existen generan wrappers en el siguiente `update`, visibles en el dry-run; `rollback` restaura | UC-7, UC-8 | Planner y `rollback` | AC-12, AC-18, AC-20 | Verificado: `rollback` en AC-12 y AC-18, el caso de estreno de AC-16 en `test/project-skill-wrappers.test.mjs` y `test/migration.test.mjs` (el `update` que sigue a una migración no escribe) |

### 2.10 Contrato Visual (UI lock)

**UI lock**: not-applicable. Solo cambia texto de terminal del plan y de `doctor`.

### 2.11 Supuestos e integraciones

| Supuesto | Fuente | Estado | Evidencia | Qué pasa si es falso |
| --- | --- | --- | --- | --- |
| Claude Code lista `.claude/skills/<name>/SKILL.md` del proyecto como `/name` aunque lleve `disable-model-invocation` | Código | verificado | Los wrappers del kit usan ese formato (`scripts/sync-claude-skills.mjs`) | AC-17 perdería su efecto; no aplica |
| En modo plugin, las skills del repo conviven con las del plugin (`fhh:<name>`) sin choque | Documentación del PRD 4 (S6 para Copilot) | asumido | Nunca se corrió un `claude plugin install` real | El smoke manual de F3 lo detecta; los wrappers siguen valiendo en modo repo y el límite se documenta |
| Copilot y Codex cargan agentes del proyecto en las mismas rutas y formatos que los del kit | Código | asumido | Mismos renderers que los delegados del kit; su ejecución real nunca fue verificada por un agente | Mismo riesgo que ya tienen los delegados del kit; no agrega uno nuevo |
| Existe una carpeta donde VS Code Copilot, Copilot CLI o Codex leen un wrapper de skill fuera de `.agents/skills/` | Documentación oficial de cada runtime (P3-S1, 2026-12-10) | verificado en documentación; sin ejecutar | Copilot CLI: `.github/skills`, `.claude/skills` o `.agents/skills`. VS Code: `.github/skills/` con el arnés Copilot, `.claude/skills/` con el arnés de Claude. Codex: solo `.agents/skills`. Fuentes y fecha en la matriz de capacidades | Decisión 20: el wrapper de Claude vale para quien lea esa carpeta; generar wrappers para repos sin el runtime `claude` queda en fase futura |
| `apply` no pierde un archivo que aparece después del plan | Código | asumido | No verificado en discovery | P1-S1 lo prueba primero; si falla, se corrige ahí. Parada: si el arreglo exige cambiar el formato del journal |
| Sin feature flag | Decisión | asumido | El dry-run muestra cada archivo nuevo antes de escribir | Si un equipo no quiere wrappers, se agrega una opción en un PRD posterior |

### 2.12 Qué queda obsoleto

| Elemento | Tipo | Ubicación | Reemplazado por | Acción | Consumidores | Slice | Búsqueda de verificación |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `agentFolders` | constante | `src/doctor.mjs` | `sharedFolders(manifest)` | eliminar | En el repo | P1-S3 | `rg -n "agentFolders" src` |
| "The updater does not read the manifest yet…" | documentación | `docs/project-boundaries.md` | Texto vigente | eliminar | En el repo | P1-S4 | `rg -n "does not read the manifest" docs` |
| "is reported, never touched" sin la excepción de 2.3 | documentación | `.agents/kit-boundary.md` y su espejo en `templates/` | Regla de 2.3 | adaptar | Repos instalados (texto del kit) | P1-S4 | `rg -n "never touched" .agents/kit-boundary.md` |
| Reglas de fila de `Skills` (choque de nombre, clase, ruta, archivo) | código | `scripts/validate-kit-boundary.mjs` (`validateProjectOverlay`) | `readProjectCatalog` | adaptar | En el repo | P2-S1 | `rg -n "reuses a kit skill name" scripts` |
| "the router is the only way to reach them" y "no runtime discovers that folder natively" | documentación | `reference/project-overlay.md`, `.agents/instructions.md`, `.agents/kit-boundary.md` y sus espejos | Regla de 2.5 | adaptar | Repos instalados (texto del kit) | P3-S3 | `rg -n "only way to reach" .agents` |

---

## 3. Diseño Técnico

### 3.1 Datos y Persistencia

**Persistencia**: no aplica. No hay base de datos. `install-state.json` no cambia de esquema: los archivos generados usan la clase `derived` que ya existe.

### 3.2 Firmas

El PRD agrega y cambia funciones; no introduce clases.

| Función | Entradas | Salida | Módulo |
| --- | --- | --- | --- |
| `sharedFolders` | `manifest` | `string[]` con las entradas `shared` | `src/kit-manifest.mjs` |
| `isInSharedFolder` | `manifest`, `relativePath` | `boolean` | `src/kit-manifest.mjs` |
| `readProjectCatalog` | `indexText`, `{ kitSkillNames, kitDelegateSlugs, fileExists }` | `{ skills, delegates, problems }`; cada problema trae `table`, `row` y `reason` | `src/project-catalog.mjs` (nuevo) |
| `effectiveTier` | `catalog`, `profile`, `declaredTier` | `ModelTier` | `src/model-profiles.mjs` |
| `projectDelegateAgent` | fila válida, ruta de su skill | objeto agente que aceptan los tres renderers, con su nivel declarado y la marca de POST-3 | `src/model-profiles.mjs` |
| `projectDelegateFiles` | `{ catalogRows, runtimes, catalog, modelProfiles, pluginMode }` | `{ relativePath, sourcePath: null, content }[]` | `src/planner.mjs` |
| `renderProjectSkillWrapper` | fila de `Skills`, `{ kitLocation }` | contenido del wrapper | `src/project-catalog.mjs` |
| `projectSkillWrapperFiles` | `{ catalogRows, runtimes, pluginMode }` | `{ relativePath, sourcePath: null, content }[]` | `src/planner.mjs` |
| `projectCatalogDiagnostics` | `{ targetPath, manifest, state, runtimes }` | diagnósticos `project/*` | `src/doctor.mjs` |

`validateProjectOverlay` (`scripts/validate-kit-boundary.mjs`) pasa a usar `readProjectCatalog` para las reglas de fila de `Skills` y `Delegates`, y conserva solo lo que es del repo fuente (secciones de un runbook, extensiones y shadows): así hay una sola definición de fila válida para el validador, el planner y `doctor`. Los renderers existentes no cambian de firma: leen el nivel del agente cuando lo trae y del catálogo cuando no.

### 3.3 Diagrama de Flujo

```mermaid
flowchart LR
  A[update: dry-run] --> B[Leer index.md como quedará tras el plan]
  B --> C{Fila válida}
  C -- No --> D[Línea en el plan y diagnóstico de doctor]
  C -- Sí --> E[Renderizar por runtime instalado y perfil]
  E --> F{Ruta ocupada por archivo no registrado}
  F -- Sí --> G[skip_modified: intacto y pendiente]
  F -- No --> H[create u overwrite con respaldo, sha en install-state]
  B --> I[Archivos registrados sin fila] --> J[Retiro: delete_with_backup o pendiente]
```

---

## 4. Plan de Implementación por Fases

Un PR, un commit por fase. Cada fase se puede integrar sola; si una se integra sin las siguientes, su último slice absorbe el release de P3-S3.

El fixture del modo repo (`test/fixtures/plugin-mode/repo-mode-plans.json`) fija el contenido de cada archivo distribuido, así que se regenera al cierre de cada fase, desde el commit de esa fase y sin subir la versión, con su diff explicado en el commit; la versión sube una sola vez, en P3-S3. El registro de autoría del template (`docs/legal/overlay-authorship.json`) se renueva en ese mismo cierre cuando la fase cambió el template. Donde este PRD dice "plan idéntico" o "difiere del fixture" (AC-20, P2-S3, parada de la Fase 2) se compara operación, clase y ruta por archivo: el contenido solo puede cambiar en los textos del kit que este PRD edita.

### Fase 1 - Contrato y guardas de las carpetas compartidas

**Objetivo**: el contrato dice lo que el CLI ya hace con los archivos propios y un test lo fija.

**Slices ejecutables**:

| ID | Resultado | Depende de | Alcance / archivos probables | Criterios de aceptación | Casos de uso | Tests | Edge cases | Validación | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1-S1 | El comportamiento actual con archivos propios queda fijado por tests | ninguno | `test/shared-runtime-folders.test.mjs`; `src/apply.mjs` solo si AC-8 falla | AC-2, AC-3, AC-4, AC-8 | UC-1 | Integración (archivos propios) | Límites, Errores, Concurrencia/orden | `node --test test/shared-runtime-folders.test.mjs` | Salida en verde; si AC-8 falló, el test en rojo antes del arreglo |
| P1-S2 | El manifiesto declara las carpetas compartidas | P1-S1 | `.agents/workflow-kit/manifest.json`, `manifest.schema.json`, su espejo en `templates/`, `src/kit-manifest.mjs` | AC-1 | UC-2 | Unidad (manifiesto) | n/a | `node --test test/kit-manifest.test.mjs && npm run check:workflow` | Salida en verde |
| P1-S3 | `doctor` y el diagnóstico de contexto leen las carpetas del manifiesto | P1-S2 | `src/doctor.mjs`, `src/workspace-diagnostics.mjs` | AC-5, AC-6 | UC-2, UC-3 | Integración (`doctor`) | n/a | `node --test test/doctor.test.mjs test/plugin-mode-doctor.test.mjs test/workflow-contract.test.mjs` | Salida en verde y búsqueda de `agentFolders` en cero |
| P1-S4 | El contrato y los docs dicen lo mismo que el CLI | P1-S2 | `.agents/kit-boundary.md` y espejo, `docs/project-boundaries.md`, `docs/troubleshooting.md`, `docs/workflow/standards/setup-and-migration.md`, `scripts/validate-kit-boundary.mjs` | AC-7 | UC-2 | Contrato | n/a | `node --test test/kit-boundary.test.mjs && npm run check:workflow && npm run check:docs` | Salida en verde y búsquedas de 2.12 en cero |

**Fuera de alcance**: cualquier cambio al plan de `init` o `update`; `.agents/skills/**`.
**Chequeos de calidad**: contrato del manifiesto (el esquema y el loader aceptan lo mismo); `kit-boundary.md` no supera 200 líneas.
**Activación**: No aplica: los installs existentes no necesitan migración.

**Condiciones de parada**:

- Un test existente de modo mezclado cambia de resultado en P1-S3.
- El arreglo de AC-8 exige cambiar el formato del journal de `apply`.

**Definition of Done**:

- Cada slice está `VERIFIED`
- AC-1 a AC-8 tienen evidencia
- `npm test` y `check:workflow` en verde

### Fase 2 - Delegados del proyecto

**Objetivo**: un equipo declara un delegado en su catálogo y lo recibe en cada runtime; el orquestador lo usa.

**Slices ejecutables**:

| ID | Resultado | Depende de | Alcance / archivos probables | Criterios de aceptación | Casos de uso | Tests | Edge cases | Validación | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P2-S1 | Las filas de `Delegates` se leen y validan en un solo lugar | P1-S2 | `src/project-catalog.mjs`, `scripts/validate-kit-boundary.mjs` | AC-11 (causas) | UC-5 | Unidad (catálogo) | Límites, Errores | `node --test test/project-catalog.test.mjs test/kit-boundary.test.mjs` | Salida en verde |
| P2-S2 | Un delegado del proyecto se renderiza para los tres runtimes con su nivel efectivo | P2-S1 | `src/model-profiles.mjs` | AC-10 | UC-4 | Unidad (renderers) | Permisos (`Writes`) | `node --test test/model-profiles.test.mjs` | Salida en verde |
| P2-S3 | `update` en modo repo crea, actualiza, omite y retira adaptadores | P2-S2 | `src/planner.mjs` | AC-9, AC-11, AC-12, AC-13 | UC-4, UC-5 | Integración (delegados) | Datos vacíos, Concurrencia/orden, Rollout/rollback | `node --test test/project-delegates.test.mjs test/plugin-mode.test.mjs` | Salida en verde; fixture del modo plugin sin cambios de plan |
| P2-S4 | Modo plugin y diagnósticos de `doctor` | P2-S3 | `src/planner.mjs` (rama plugin), `src/doctor.mjs` | AC-14, AC-16, AC-11 (`doctor`) | UC-4, UC-5 | Integración (delegados, modo plugin) | n/a | `node --test test/project-delegates.test.mjs test/plugin-mode-doctor.test.mjs` | Salida en verde |
| P2-S5 | El kit le dice al orquestador cómo usar un delegado propio | P2-S3 | `reference/project-overlay.md`, `.agents/instructions.md`, texto de la matriz en `scripts/sync-delegate-runtime-adapters.mjs`, `.agents/kit-boundary.md`, `add-project-pattern/SKILL.md`, `reference/router-evals.md`, espejos, `docs/extending-the-workflow.md` | AC-15 | UC-6 | Contrato (textos) | n/a | `node --test test/project-delegates-text.test.mjs && npm run check:workflow && npm run check:docs` | Salida en verde |

**Fuera de alcance**: reemplazar un rol del kit; delegados para Antigravity (no declara formato de agente); un comando nuevo.
**Chequeos de calidad**: INV-OWN-01 (overlay intacto, AC-13); ningún `SKILL.md` ni referencia supera 200 líneas; neutralidad de stack.
**Activación**: No aplica: sin tabla `Delegates` nada cambia.

**Condiciones de parada**:

- El plan de un repo sin tabla `Delegates` difiere del fixture.
- Un renderer necesita un campo que la fila no tiene.
- `project-overlay.md` superaría 200 líneas: se parte el archivo y se avisa antes.

**Definition of Done**:

- Cada slice está `VERIFIED`
- AC-9 a AC-16 tienen evidencia
- `npm test`, `check:workflow` y `check:docs` en verde

### Fase 3 - Entrada nativa a las skills del proyecto

**Objetivo**: una skill o runbook del proyecto se invoca por nombre en Claude Code, y queda escrito qué pueden hacer Copilot y Codex.

**Slices ejecutables**:

| ID | Resultado | Depende de | Alcance / archivos probables | Criterios de aceptación | Casos de uso | Tests | Edge cases | Validación | Evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P3-S1 | Queda registrado, con fuente, qué carpetas de skills leen VS Code Copilot, Copilot CLI y Codex | ninguno | `docs/workflow/cross-runtime-capability-matrix.md` y espejo | AC-19 (matriz) | UC-8 | Contrato (docs) | n/a | `npm run check:docs` | Fila por runtime con enlace a la documentación consultada y fecha |
| P3-S2 | `update` genera, actualiza y retira los wrappers de Claude | P2-S3, P3-S1 | `src/project-catalog.mjs`, `src/planner.mjs`, `src/doctor.mjs` | AC-17, AC-18, AC-16, AC-13 | UC-7 | Integración (wrappers) | Rollout/rollback, Límites | `node --test test/project-skill-wrappers.test.mjs test/plugin-mode.test.mjs` | Salida en verde |
| P3-S3 | Textos de la entrada nativa y release | P3-S2 | `.agents/kit-boundary.md`, `.agents/instructions.md`, `reference/project-overlay.md`, espejos, `docs/extending-the-workflow.md`, `docs/quickstart.md`, `package.json`, `CHANGELOG.md`, `docs/versioning.md`, registro legal, fixture del modo plugin | AC-19, AC-20 | UC-8 | Contrato (textos y docs) | Datos vacíos | `npm test && npm run check:workflow && npm run check:docs && npm run check:legal && npm run check:release` | Salida en verde y diff del fixture explicado en el PR |

**Fuera de alcance**: wrappers para Copilot o Codex, aunque P3-S1 encuentre una carpeta.
**Chequeos de calidad**: INV-RUN-02 (el wrapper de un runbook no quita ninguna confirmación); INV-DIST-02 (`check:workflow` corre el build del plugin).
**Activación**: versión `0.26.0-project-delegates`. El tag y la publicación de la rama `plugin` los decide el mantenedor (`RELEASE.md`). Los repos con filas en `Skills` ven los wrappers nuevos en el dry-run de su siguiente `update`.

**Condiciones de parada**:

- P3-S1 encuentra que un runtime ya carga `.claude/skills/` y eso duplicaría una skill: avisar antes de P3-S2.
- El wrapper de un runbook no puede nombrar las reglas del kit en modo plugin sin una ruta rota.

**Definition of Done**:

- Cada slice está `VERIFIED`
- AC-17 a AC-20 tienen evidencia
- Los cinco comandos de P3-S3 en verde

### Fase Futura _(fuera de alcance de este PRD)_

- Versión mínima del kit declarada por el repo en modo plugin (siguiente PRD).
- Puntos de extensión en las skills del kit que más se ajustan por proyecto, y `stack.md` con default del kit (PRD posterior).
- Entrada nativa a las skills del proyecto en repos sin el runtime `claude` (PRD de seguimiento). Evidencia de P3-S1: Copilot CLI lee `.github/skills`, `.claude/skills` o `.agents/skills`; el arnés Copilot de VS Code lee `.github/skills/`; Codex solo lee `.agents/skills`, del directorio de trabajo a la raíz del repo. Un wrapper para Copilot en un repo que también tiene `claude` repetiría el de Claude.
- Opción para desactivar los wrappers, si un equipo la pide.

---

## 5. Decisiones Tomadas

| # | Pregunta | Respuesta | Impacto en diseño |
| --- | --- | --- | --- |
| 1 | ¿Delegados propios dentro del alcance? | Sí (usuario: la herramienta debe quedar completa y lista para producción) | Fase 2 |
| 2 | ¿PRD o ticket? | PRD en modo completo | Este documento |
| 3 | ¿Cómo se expresa en el manifiesto? | `shared: true` en cinco carpetas; `.agents/skills/` sigue sellada. Descartado: enumerar archivos generados (se rompe con los perfiles) y solo texto (queda la lista a mano) | 2.1, 2.2 |
| 4 | Choque de nombres | Se mantiene lo actual y se documenta; sin prefijo reservado | AC-4 |
| 5 | `doctor` ante archivos propios | En silencio, fijado por test | AC-3 |
| 6 | Ubicación del PRD | Seguimiento bajo `docs/prd/kit-project-overlay/`, sin reabrir la épica | Contexto de épica |
| 7 | ¿Entra lo demás de la lista inicial? | No: son los dos PRD siguientes | Fase Futura |
| 8 | Fuente de un delegado | Skill del proyecto más fila en `Delegates`; el CLI genera los adaptadores. Descartado: archivos nativos a mano | 2.4 |
| 9 | ¿Reemplaza un rol del kit? | No, solo se suma; para cambiar un rol existe el shadow | 2.4, AC-15 |
| 10 | ¿Qué lo genera? | `workflow-kit update`, sin comando nuevo; una fila inválida se omite y se reporta | AC-11 |
| 11 | Entrada nativa | El CLI genera wrappers solo en la carpeta de skills de Claude Code y solo con el runtime `claude` instalado (CR-SRF-01); Copilot y Codex se verifican y documentan. Quién más lee esa carpeta: decisión 20 | Fase 3 |
| 12 | Forma de entrega | Un PRD, tres fases entregables por separado, un PR con un commit por fase | Sección 4 |
| 13 | Clase de los archivos generados | `derived`, la existente. Descartado: una clase nueva, que cambiaría el vocabulario de `install-state` | 3.1 |
| 14 | Nivel de modelo de un delegado propio | El de la fila, ajustado a los niveles que permite el perfil | AC-10 |
| 15 | Skill de un delegado | Solo `Pattern`: el kit prohíbe delegar un runbook | 2.1 |
| 16 | ¿Cuándo se regenera el fixture del modo repo? | Al cierre de cada fase, desde su commit y sin subir la versión (usuario, 2026-12-10, tras la revisión de readiness). Descartado: una versión por fase y dejar la guarda en rojo hasta el release | Sección 4, AC-20 |
| 17 | ¿Cuándo se renueva el registro de autoría del template? | Al cierre de cada fase que cambie el template, igual que el fixture (usuario, 2026-12-10, al ver `check:legal` en rojo en el cierre de la Fase 1). Descartado: dejarlo para el release, con `check:legal` y los tests del build del plugin en rojo durante dos fases | Sección 4 |
| 18 | ¿Qué ids llevan los dos evals nuevos del router? | L31 y L32 (usuario, 2026-12-10, en la Fase 2): L27 a L30 ya existían y tres tests fijan ids contiguos. Descartado: renumerar evals existentes | AC-15, sección 7 |
| 19 | ¿Qué reporta `doctor` para un adaptador editado a mano o un archivo propio no registrado en su ruta? | El aviso pendiente existente (`boundary/pending-*`), que nombra la fila `Delegates` y la decisión `keep` o `discard`; `project/generated-out-of-date` queda para el que falta o el que `update` reescribiría (usuario, 2026-12-10, tras el QA de la Fase 2). Descartado: sumar el código `project/*`, que daría dos avisos para un archivo y sugeriría un comando que no lo arregla | 2.1, AC-16 |
| 20 | P3-S1 encontró que Copilot CLI y las sesiones de VS Code con el arnés de Claude leen `.claude/skills/`. ¿Se sigue? | Sí, con lo que el PRD aprobó: wrappers solo en `.claude/skills/<name>/SKILL.md` y solo con el runtime `claude` (usuario, 2026-12-10, ante la condición de parada de la Fase 3). No se duplica ninguna skill: la skill del proyecto vive en `.agents/project/skills/`, que ningún runtime escanea, y una fila no puede usar un nombre del kit. El wrapper se escribe para valer en cualquier runtime que lea la carpeta, y la matriz y los textos del kit dicen quién más la lee, con fuente y fecha. Descartado: generar también para repos con `copilot` y sin `claude` (amplía CR-SRF-01; queda como PRD de seguimiento) y cerrar la fase solo con la matriz | 2.5, 2.11, AC-17, AC-19 |
| 21 | ¿Toda fila válida de `Skills` recibe wrapper? | No siempre: sin wrapper, y con una nota en el plan, la fila cuyo nombre no es un nombre de skill, se repite o no tiene `Trigger`; la validez de la fila y el ruteo no cambian. `kit-root` pasa a ser nombre reservado del kit, porque en Copilot CLI una skill del proyecto con ese nombre taparía la del plugin. Las notas de `Skills` salen solo con el runtime `claude` o con wrappers registrados (precisiones del troceo de la Fase 3; el usuario leyó su resumen el 2026-12-12 y no pidió cambios). Descartado: volver inválidas esas filas, que cambiaría el ruteo de repos existentes | 2.5, AC-17 |

---

## 6. Preguntas Abiertas

| # | Pregunta | Bloquea | Área |
| --- | --- | --- | --- |

_(Vacío = PRD listo para implementar)_

---

## 7. Riesgos y Mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
| --- | --- | --- | --- |
| Leer las carpetas del manifiesto cambia un resultado de modo mezclado en `doctor` | Media | Medio | P1-S3 no toca los tests existentes; si uno cambia, se detiene |
| Un typo en una fila retira adaptadores en uso | Media | Medio | Una fila inválida no borra nada (AC-11); solo una fila ausente retira, con respaldo y visible en el dry-run |
| El orquestador usa un delegado propio donde correspondía un rol del kit | Media | Medio | Regla "solo se suma" en el texto del kit y eval L32 |
| Los wrappers aparecen sin aviso en repos con filas `Skills` | Alta | Bajo | El dry-run los lista; nota en `CHANGELOG.md` y en `docs/quickstart.md` |
| Ejecución en runtimes reales sin verificar (Claude con plugin, Copilot, Codex) | Alta | Medio | Smoke manual del mantenedor; el límite queda escrito en la sección 10 y en la matriz de capacidades |
| El PRD supera el umbral de slices | Cierta | Bajo | Tres fases con corte propio; revisión al cierre de cada una |

---

## 8. Definition of Done Global

- [x] Las tres fases completadas, o las integradas con su release
- [x] `npm test` en verde
- [x] `npm run check:workflow`, `check:docs`, `check:legal` y `check:release` sin hallazgos
- [x] Retrocompatibilidad: el plan de un repo sin tabla `Delegates` ni filas `Skills` es idéntico al de 0.25.1 salvo la versión
- [x] Identificadores en inglés, como el código existente
- [x] Errores manejados como el resto del CLI: mensaje con la ruta y el comando siguiente
- [x] Todo AC tiene al menos un caso de uso vinculado y todo caso de uso tiene al menos un AC vinculado
- [x] Todo caso de uso tiene al menos un test en la Estrategia de Tests
- [x] La Matriz de Edge Cases cubre las seis categorías obligatorias
- [x] `UI lock: not-applicable` tiene su razón de una línea

---

## 9. Matriz de Trazabilidad

| Criterio de aceptación | Caso de uso | Fase / slice | Evidencia de test | Edge case(s) | Evidencia de validación | Estado |
| --- | --- | --- | --- | --- | --- | --- |
| AC-1 | UC-2 | P1-S2 | `test/kit-manifest.test.mjs` | n/a | `check:workflow` | Completo (Fase 1) |
| AC-2 | UC-1 | P1-S1 | `test/shared-runtime-folders.test.mjs` | Errores | `node --test` | Completo (Fase 1) |
| AC-3 | UC-1 | P1-S1 | `test/shared-runtime-folders.test.mjs` | n/a | `node --test` | Completo (Fase 1) |
| AC-4 | UC-1 | P1-S1 | `test/shared-runtime-folders.test.mjs` | Límites | `node --test` | Completo (Fase 1) |
| AC-5 | UC-2 | P1-S3 | `test/plugin-mode-doctor.test.mjs`, `test/workflow-contract.test.mjs` | n/a | Búsqueda en cero | Completo (Fase 1) |
| AC-6 | UC-3 | P1-S3 | `test/doctor.test.mjs` | n/a | `node --test` | Completo (Fase 1) |
| AC-7 | UC-2 | P1-S4 | `test/kit-boundary.test.mjs` | n/a | `check:workflow`, `check:docs` | Completo (Fase 1) |
| AC-8 | UC-1 | P1-S1 | `test/shared-runtime-folders.test.mjs` | Concurrencia/orden | `node --test` | Completo (Fase 1) |
| AC-9 | UC-4 | P2-S3 | `test/project-delegates.test.mjs` | Permisos | `node --test` | Completo (Fase 2) |
| AC-10 | UC-4 | P2-S2 | `test/model-profiles.test.mjs`, `test/project-delegates.test.mjs` | n/a | `node --test` | Completo (Fase 2) |
| AC-11 | UC-5 | P2-S1, P2-S3, P2-S4 | `test/project-catalog.test.mjs`, `test/project-delegates.test.mjs` | Límites, Errores | `node --test` | Completo (Fase 2) |
| AC-12 | UC-5 | P2-S3 | `test/project-delegates.test.mjs` | Concurrencia/orden, Rollout/rollback | `node --test` | Completo (Fase 2) |
| AC-13 | UC-4 | P2-S3, P3-S2 | `test/project-delegates.test.mjs`, `test/project-skill-wrappers.test.mjs` | n/a | `node --test` | Completo (Fases 2 y 3) |
| AC-14 | UC-4 | P2-S4 | `test/project-delegates.test.mjs`, `test/plugin-mode-doctor.test.mjs` | n/a | `node --test` | Completo (Fase 2) |
| AC-15 | UC-6 | P2-S5 | `test/project-delegates-text.test.mjs` | n/a | `check:workflow` | Completo (Fase 2) |
| AC-16 | UC-5 | P2-S4, P3-S2 | `test/project-delegates.test.mjs`, `test/project-skill-wrappers.test.mjs` | n/a | `node --test` | Completo (Fases 2 y 3) |
| AC-17 | UC-7 | P3-S2 | `test/project-skill-wrappers.test.mjs`, `test/project-catalog.test.mjs` | n/a | `node --test` | Completo (Fase 3), con la precisión de la decisión 21 |
| AC-18 | UC-7 | P3-S2 | `test/project-skill-wrappers.test.mjs`, `test/planner.test.mjs` | Límites, Rollout/rollback | `node --test` | Completo (Fase 3) |
| AC-19 | UC-8 | P3-S1, P3-S3 | `test/project-delegates-text.test.mjs`, `test/docs.test.mjs` | n/a | `check:workflow`, `check:docs` | Completo (Fase 3) |
| AC-20 | UC-8 | P3-S3 | `test/plugin-mode.test.mjs`, `test/project-skill-wrappers.test.mjs` (fijación sin índice) | Datos vacíos | Los cinco comandos de P3-S3 | Completo (Fase 3) |

---

## 10. Evidencia de Implementación

**Estado**: Cerrada (las tres fases completas; el push, el PR, el tag y la publicación de la rama `plugin` los decide el mantenedor)

| Campo | Evidencia durable |
| --- | --- |
| Cambios entregados | **Fase 1.** `shared: true` en las cinco carpetas de runtime del manifiesto, con la regla "solo en una carpeta" en el esquema y en el loader (`src/kit-manifest.mjs`: `sharedFolders`, `isInSharedFolder`). `doctor` y el diagnóstico de contexto leen esas carpetas del manifiesto (`src/doctor.mjs`, `src/workspace-diagnostics.mjs`); ya no existe la lista `agentFolders`. `.agents/kit-boundary.md` nombra las carpetas compartidas y los archivos de 2.3, y `scripts/validate-kit-boundary.mjs` falla si la regla omite una. `docs/project-boundaries.md` y `docs/troubleshooting.md` al día. `test/shared-runtime-folders.test.mjs` fija el comportamiento con archivos propios. **Fase 2.** `src/project-catalog.mjs` lee y valida las tablas `Skills` y `Delegates` en un solo lugar (el validador del kit lo usa). `src/model-profiles.mjs` renderiza un delegado del proyecto para los tres runtimes con su nivel efectivo y la marca del overlay; los adaptadores del kit no cambian un byte. `src/planner.mjs` los crea, actualiza, omite y retira en `init` y `update`, en modo repo y plugin (`projectDelegateOperations`). `doctor` reporta `project/delegate-invalid` y `project/generated-out-of-date`, y nombra la fila en el aviso pendiente de un adaptador editado. Los textos del kit (`project-overlay.md`, `instructions.md`, `kit-boundary.md`, `add-project-pattern`, la matriz de delegados, evals L31 y L32) y los docs (`extending-the-workflow.md`, `troubleshooting.md`) explican la función. **Fase 3.** La matriz de capacidades registra, con fuente y fecha, qué carpetas de skills lee cada runtime y qué quedó sin verificar (`docs/workflow/cross-runtime-capability-matrix.md`, sección "Project skill folders"). `src/project-catalog.mjs` renderiza el wrapper de una fila `Skills` y decide qué fila válida lo recibe (`renderProjectSkillWrapper`, `projectSkillWrapperProblem`); `kit-root` es nombre reservado del kit. `src/planner.mjs` crea, actualiza, omite y retira los wrappers en `init` y `update`, en modo repo y plugin (`projectSkillWrapperOperations`), con una nota en el plan por cada fila sin wrapper. Una fila válida sin wrapper no frena ningún retiro; una fila inválida cuyo nombre no puede nombrar una carpeta frena el retiro de todos los wrappers del proyecto hasta que se corrige, y su nota lo dice (como ya pasa con los delegados). `doctor` reporta `project/generated-out-of-date` para un wrapper que falta o que `update` reescribiría, y nombra la fila `Skills` en el aviso pendiente de uno editado. Un archivo generado desde el índice y ya retirado (wrapper o adaptador de delegado) se nombra como tal en el plan (`no longer generated from .agents/project/index.md`), en el error del cambio a modo plugin y en `boundary/pending-retired_edited`. Los textos del kit (`kit-boundary.md`, `instructions.md`, `project-overlay.md`, `add-project-pattern`) y los docs (`extending-the-workflow.md`, `troubleshooting.md`, `quickstart.md`) describen la entrada nativa. Release `0.26.0-project-delegates` preparado: versión, manifiestos, `CHANGELOG.md`, marketplace y, como hizo el release anterior, las menciones al último tag (`v0.25.1-pilot-leftovers`) |
| Criterios de aceptación | AC-1 a AC-8: COMPLETE, con los tests de la sección 9. AC-8 ya se cumplía: `apply` respalda junto a la ruta el contenido que aparece después del plan; no hubo cambio en `src/apply.mjs`. AC-9 a AC-16: COMPLETE, con los tests de la sección 9; la parte de wrappers de AC-13 y AC-16 llega con P3-S2. P2-S4 se ejecutó en dos slices (plan en modo plugin; `doctor`) y los tests de P2-S3 se escribieron antes, en rojo. AC-17 a AC-20: COMPLETE, con los tests de la sección 9, y con ellos la parte de wrappers de AC-13 y AC-16. AC-17 se cumple con la precisión de la decisión 21: una fila válida cuyo nombre no sirve como nombre de skill, se repite o no tiene `Trigger` no recibe wrapper y el plan lo dice. P3-S2 se ejecutó en cuatro slices (contenido del wrapper; test de aceptación escrito antes, en rojo; planner; `doctor`) y P3-S3 en dos (textos; release) |
| Validaciones ejecutadas | `npm test` sobre una copia del árbol de la fase: PASS, 951 de 951. `npm run check:workflow`, `check:docs` y `check:legal`: PASS. Tests de modo mezclado de `doctor`: mismo resultado antes y después del cambio. Fixture del modo repo regenerado: 44 valores cambian, todos hashes de contenido de `kit-boundary.md`, `manifest.json`, `manifest.schema.json`, `install-state.json` y `last-apply.json`; operación, clase y ruta iguales. **Fase 2**: `npm test` sobre una copia del árbol de la fase: PASS, 1006 de 1006. `check:workflow`, `check:docs` y `check:legal`: PASS. Fixture regenerado: 92 valores cambian, todos hashes de contenido de los seis textos del kit editados, `registry.cache.json`, `install-state.json` y `last-apply.json`; ninguna clave nueva, y operación, clase y ruta iguales (sin tabla `Delegates` el plan no cambia). **Fase 3**: `npm test` sobre una copia del árbol de la fase: PASS, 1045 de 1045 (1043 de 1043 antes de la reparación del QA, reproducido por el QA en su propia copia). `check:workflow`, `check:docs`, `check:legal` y `check:release`: PASS. Fixture regenerado: 68 valores cambian, todos hashes de contenido de los cuatro textos del kit editados, `registry.cache.json`, `install-state.json` y `last-apply.json`; ninguna clave nueva, ninguna ruta bajo la carpeta de skills de Claude que no sea del kit, y operación, clase y ruta iguales (sin filas `Skills` el plan no cambia). Registro de autoría del template renovado (179 archivos, los mismos) |
| Calidad y QA | Quality gate del kit aplicado en cada slice. QA de contexto fresco: una pasada completa y una reentrada dirigida; `ready_to_close: yes` para la Fase 1. Fase 2: una pasada completa y una reentrada dirigida; `ready_to_close: yes` para la Fase 2. Fase 3 y PRD completo: una pasada completa de contexto fresco (reprodujo la suite y ejercitó el CLI en modo repo y plugin) y una reentrada dirigida; `ready_to_close: yes` |
| Referencia de cambio | Un commit por fase (tres) en la rama `feat/shared-runtime-folders`; el push, el PR, el tag y la publicación de la rama `plugin` quedan en manos del mantenedor |
| Riesgos o waivers | Sin waivers. F-QA1-08 cerrado en la Fase 2: `kit-boundary.md` nombra los dos casos en que se quitan las claves del plugin, con respaldo y solo con los valores del kit. Residuales de la Fase 2: en modo repo, un runtime que sale del install conserva sus adaptadores de delegados aunque después se borre la fila, hasta que vuelve (fijado por test); `kit-boundary.md` queda en 190 de 200 líneas para la Fase 3; la rama de `doctor` para un `index.md` ilegible y el cambio a plugin con un adaptador editado no tienen test propio; el aviso `boundary/pending-retired_edited` de un adaptador de fila borrada y editado a mano dice que el kit ya no lo distribuye, cuando lo generaba una fila (la acción que indica es la correcta). Ejecución real de los delegados (del kit y propios) en Claude Code, Copilot y Codex: sin verificar (smoke manual del mantenedor). Cerrado en la Fase 3: el aviso `boundary/pending-retired_edited` de un generado del índice ya no dice que el kit dejó de distribuirlo. Residuales de la Fase 3: que Copilot CLI y las sesiones de VS Code con el arnés de Claude leen la carpeta de skills de Claude sale de su documentación (2026-12-10) y no se ejecutó; tampoco `/name` en Claude Code real, ni en modo plugin (smoke manual del mantenedor). Durante una migración de layout los wrappers se planifican al terminar la migración, así que un archivo propio en la ruta de un wrapper recibe sus decisiones `--edited` en el `update` siguiente. Un repo con filas `Skills` y el runtime `claude` ve `project/generated-out-of-date` por cada wrapper hasta su primer `update` (fijado por test y escrito en `CHANGELOG.md`). Sin test propio: la rama de wrappers para un `index.md` ilegible (copia la de delegados, que sí lo tiene). Bajos, sin cambio: si el registro de skills del paquete no se pudiera leer, los wrappers del kit se tratarían como del proyecto (se conservan, nunca se borran de más); el catálogo del proyecto se lee dos veces por plan; la frase final del error del cambio a modo plugin sigue aconsejando un shadow también para un generado del índice; un delegado que el kit retirara y que estuviera editado se describiría como generado desde el índice; `scripts/build-plugin.mjs` escribe el nombre `kit-root` como literal; `.agents/skills/README.md` y el `README.md` del adaptador de Codex conservan la frase anterior a esta fase ("read `.agents/skills/**` directly") y no nombran los wrappers del proyecto; `doctor` no avisa de una fila `Skills` inválida que frena los retiros (lo dice la nota del plan); la `description` del wrapper es el `Trigger` en una línea y con las comillas dobles cambiadas por simples, como en los delegados y en los wrappers del kit; `kit-boundary.md` queda en 198 de 200 líneas |
| Checks reutilizados | Ninguno |
| Iteraciones y causa | Fase 1: `hueco del PRD` (el fixture y el registro de autoría solo se renovaban en el release: decisiones 16 y 17; `kit-boundary.md` no podía citar los settings del plugin sin dos filas en la lista de excepciones de `scripts/validate-installed-paths.mjs`). `error de implementación` (una reentrada de QA: el esquema no expresaba la regla de carpeta, el texto del contrato omitía la remoción de las claves, y dos guardas eran más débiles que su mensaje). Fase 2: `hueco del PRD` (los ids L27 y L28 ya existían: decisión 18; AC-16 pedía el código nuevo también donde ya hay un aviso pendiente: decisión 19; el caché del registro de skills guarda el hash del `SKILL.md` completo, así que editar el cuerpo de `add-project-pattern` obliga a regenerarlo). `error de implementación` (una ronda de reparación en P2-S2: la variante plugin mandaba a leer la skill del proyecto en la raíz del kit; una ronda tras el QA: valores de la fila sin escapar en el YAML y TOML generados, una ruta de skill con `..`, y textos de `doctor` y docs que omitían un caso). Fase 3: `hueco del PRD` (2.5 daba por hecho que solo Claude Code lee su carpeta de skills, y P3-S1 encontró que Copilot CLI y las sesiones de VS Code con el arnés de Claude también: decisión 20; el PRD no decía qué pasa con una fila válida cuyo nombre no puede ser el de una skill, ni reservaba `kit-root`: decisión 21; un test de la Fase 2 corría `doctor` con filas `Skills` antes de cualquier `update` y esperaba cero avisos, lo que AC-16 cambia a propósito; el tope de 190 líneas de `kit-boundary.md` solo reservaba espacio para esta fase y pasó a 198; el tag de 0.25.1 ya existía y cinco docs nombraban 0.25.0 como el último). `error de implementación` (una ronda en el contenido del wrapper: el párrafo de modo plugin mandaba a leer "la ruta de arriba" en un wrapper que no nombra ninguna y repetía la regla de rutas; dos en el planner: tras una migración de layout el `update` siguiente creaba los wrappers, y el error del cambio a modo plugin llamaba archivo del kit a un generado del índice; una ronda tras el QA final: una fila válida sin wrapper por su nombre frenaba, sin decirlo, el retiro de todos los wrappers, y tres textos del kit daban por ejecutado lo que otros runtimes leen según su documentación) |
| Modo de ejecución | supervised |
| Fecha de cierre | Fase 1: 2026-12-10. Fase 2: 2026-12-10. Fase 3 y cierre del PRD: 2026-12-12 |

### Resumen del Ledger de Hallazgos

Fase 1: dos hallazgos `high`, ambos `repaired`. F-QA1-01: el índice de trabajo del PRD omitía el chequeo "el esquema y el loader aceptan lo mismo"; reparado antes de la reentrada. F-GATE-01: la suite completa fallaba 25 tests del build del plugin por el registro de autoría sin renovar; reparado en el cierre de la fase (decisión 17). El resto: 3 `medium` y 3 `low` `repaired`; 1 `low` abierto (F-QA1-08, arriba).

Fase 2: ningún hallazgo `critical` ni `high`. Un `medium`, `repaired` por decisión del usuario (F-QA2-01: la lectura de AC-16, decisión 19). Seis `low` `repaired`: F-QA2-02 (esta evidencia) y F-QA2-03 a F-QA2-07 (escape de valores de la fila, `name` entre comillas en el YAML, ruta de skill normal, y los textos de `doctor` y docs), cada arreglo de código con un test que falló antes. F-QA1-08: `repaired`.

Fase 3 y QA final del PRD completo: ningún hallazgo `critical` ni `high`. Un `medium`, `repaired` (F-QA3-01: una fila `Skills` válida sin wrapper por su nombre frenaba, sin decirlo, el retiro de todos los wrappers del proyecto; ahora no frena nada, y la fila inválida que sí lo hace lo dice en su nota; dos tests que fallaron antes). Cuatro `low` `repaired`: F-QA3-02 (la matriz de edge cases de 2.9 seguía en pendiente), F-QA3-03 y F-QA3-04 (tres textos del kit afirmaban como hecho lo que otros runtimes leen según su documentación) y F-QA3-05 (registro de trabajo desactualizado).
