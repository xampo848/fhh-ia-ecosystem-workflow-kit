# Level N1 · Surgical change

Read only when the confirmed level is N1 (former `small/local`) and
`implement-change` was invoked explicitly or the input is a PRD iteration. An
N1 reached through the level pre-filter, with no workflow files loaded, follows
only the pre-filter's N1 rule and never loads this file.

## Entry criteria

All must hold; if one stops holding while working, stop and propose N2:

1. At most one or two production files, with the exact change already clear.
   The test file of each one goes with it and does not count toward that limit.
2. No database, API contract, authorization, tenancy, background job,
   analytics, cross-layer, or migration impact, and no `criticalConcern`.
3. The focused check (lint, build, or test) can be named before editing.

## Context budget

Load only: the target files, their tests, at most one PRD (or the bug or ticket
text), at most two matching `Standards` sources, and the narrowest validation
command. No tracker, no delegates, no Discovery, no execution locks, no delegate
matrix or prompt packs.

## Flow

1. Propose `N1 · surgical · <files>` and wait for a short "yes". With an approved PRD the user asked to implement, show the line and go on without waiting (`../SKILL.md`, Step 2). The test file for the target counts as a target file (it may be edited) but not toward the one-or-two-file limit: name it in the line when known. Before the yes, a bounded read-only lookup is allowed to locate the target, its test, and the check command; it also reads the `Standards` table when there is one, and the line names its sources (`· standards: …`, `not read: …`) as the N1 rule in `.agents/instructions.md` says; reading to design the change waits for the yes.
2. Read the sources named under `standards:`, the target files, and their tests.
3. Bug: reproduce, then write the test that fails before the fix. Behavior
   change: add or update the test. Non-semantic edit: no new test.
4. Edit only the target files.
5. Run the focused check and the existing tests of the touched area
   (regression). For an iteration, also run the tests listed in the PRD's
   section 10 for that feature.
6. Close with short evidence: what changed, which tests and checks ran with
   their result, and the change reference. If a PRD exists: a first implementation fills the table of its section 10; an iteration adds an "Iteración N" entry there, with the cause of the iteration, the delta, the acceptance criteria added or changed, the tests executed and the change reference (`input-types.md`, "Iteration"). At closure, set the `Estado` of section 10 to `Cerrada` when every acceptance criterion has its evidence, otherwise `En progreso`, and `Modo de ejecución` to `supervised`.

## Stop and escalate

Stop and propose N2 or N3 when any of these appear: another production file is needed beyond the one or two named (with an approved PRD: outside the scope its slice names), a
contract or shared type is involved, a test failure you cannot explain in one
step, a hazard from the list in `../SKILL.md`, or the check cannot run. Never
widen scope silently.
