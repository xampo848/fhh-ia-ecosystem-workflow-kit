import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyInstallPlan } from '../src/apply.mjs';
import { buildInstallPlan } from '../src/planner.mjs';
import { validateOverlayDrift } from '../src/workflow-contract/drift.mjs';
import { validateWorkflowContract } from '../src/workflow-contract/index.mjs';
import { makeTempRepo } from './helpers.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Skills are split into a core file plus references read on demand. Content
// assertions read the core together with its sibling references.
async function readWithSiblings(filePath) {
  const isCore = path.basename(filePath) === 'SKILL.md';
  const directory = path.dirname(filePath);
  const files = [];
  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      // A template is read together with its conditional sections.
      if (entry.isDirectory()) { if ((isCore && entry.name !== 'scripts' && entry.name !== 'agents') || entry.name === 'template-sections') await walk(absolute); }
      else if (entry.name.endsWith('.md')) files.push(absolute);
    }
  }
  await walk(directory);
  files.sort((a, b) => (a === filePath ? -1 : b === filePath ? 1 : a.localeCompare(b)));
  return (await Promise.all(files.map((file) => fs.readFile(file, 'utf8')))).join('\n');
}

// implement-change is the general route; implement-prd is its alias. Content
// assertions read the whole bundle: core, level/input references, and alias.
async function readImplementBundle(base = repoRoot) {
  const changeDir = path.join(base, '.agents/skills/02-implement/implement-change');
  const references = (await fs.readdir(path.join(changeDir, 'reference'))).sort();
  const parts = await Promise.all([
    fs.readFile(path.join(changeDir, 'SKILL.md'), 'utf8'),
    ...references.map((file) => fs.readFile(path.join(changeDir, 'reference', file), 'utf8')),
    fs.readFile(path.join(base, '.agents/skills/02-implement/implement-prd/SKILL.md'), 'utf8')
  ]);
  return parts.join('\n');
}

async function installedTarget() {
  const target = await makeTempRepo();
  const plan = await buildInstallPlan({
    targetPath: target,
    runtime: 'codex,copilot,claude,antigravity'
  });
  await applyInstallPlan(plan);
  return target;
}

test('valid all-runtime installation satisfies workflow contract', async () => {
  const target = await installedTarget();
  const result = await validateWorkflowContract({
    root: target,
    runtimes: ['codex', 'copilot', 'claude', 'antigravity']
  });
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics, null, 2));
});

test('validator reports invalid Copilot front matter', async () => {
  const target = await installedTarget();
  const file = path.join(target, '.github/instructions/ai-workflow.instructions.md');
  await fs.writeFile(file, '# no front matter\n', 'utf8');
  const result = await validateWorkflowContract({ root: target, runtimes: ['copilot'] });
  assert.ok(result.diagnostics.some((item) => item.code === 'copilot/missing-apply-to'));
});

test('validator reports unregistered skills', async () => {
  const target = await installedTarget();
  const file = path.join(target, '.agents/skills/local/example/SKILL.md');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, '# Example\n', 'utf8');
  const result = await validateWorkflowContract({ root: target });
  assert.ok(result.diagnostics.some((item) => item.code === 'skills/unregistered-file'));
});

test('validator reports malformed capability manifests', async () => {
  const target = await installedTarget();
  const file = path.join(target, '.agents/capabilities/manifests/broken.md');
  await fs.writeFile(file, '# Capability manifest: broken\n', 'utf8');
  const result = await validateWorkflowContract({ root: target });
  assert.ok(result.diagnostics.some((item) => item.code === 'capabilities/malformed-manifest'));
});

test('package canonical files match the installable overlay', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const result = await validateWorkflowContract({ root, checkOverlayDrift: true });
  assert.equal(
    result.diagnostics.some((item) => item.code === 'overlay/content-drift'),
    false,
    JSON.stringify(result.diagnostics, null, 2)
  );
});

async function withOverlayDriftFixture(run) {
  const root = await makeTempRepo('workflow-kit-overlay-drift-');
  try {
    await fs.cp(path.join(repoRoot, '.agents'), path.join(root, '.agents'), { recursive: true });
    await fs.cp(
      path.join(repoRoot, 'templates/repo-overlay-fhh-ia-ecosystem-full'),
      path.join(root, 'templates/repo-overlay-fhh-ia-ecosystem-full'),
      { recursive: true }
    );
    await run(root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

test('overlay drift detects divergence in mirrored third-party skills', async () => {
  await withOverlayDriftFixture(async (root) => {
    const canonicalSkill = path.join(root, '.agents/skills/04-crosscutting/frontend-design/SKILL.md');
    await fs.appendFile(canonicalSkill, '\nUnmirrored content.\n', 'utf8');

    const diagnostics = await validateOverlayDrift({ root });

    assert.ok(diagnostics.some((item) => item.path.includes('frontend-design/SKILL.md')));
  });
});

test('overlay drift compares the whole .agents tree in both directions', async () => {
  await withOverlayDriftFixture(async (root) => {
    const overlayAgents = path.join(root, 'templates/repo-overlay-fhh-ia-ecosystem-full/.agents');
    await fs.mkdir(path.join(root, '.agents/memory/new-area'), { recursive: true });
    await fs.writeFile(path.join(root, '.agents/memory/new-area/only-canonical.md'), '# New\n', 'utf8');
    await fs.writeFile(path.join(overlayAgents, 'memory/only-overlay.md'), '# Stale\n', 'utf8');
    await fs.appendFile(path.join(overlayAgents, 'skills/01-product/create-prd/SKILL.md'), '\nOverlay-only edit.\n', 'utf8');

    const paths = (await validateOverlayDrift({ root })).map((item) => item.path);

    assert.ok(paths.includes('.agents/memory/new-area/only-canonical.md'), paths.join('\n'));
    assert.ok(paths.includes('.agents/memory/only-overlay.md'), paths.join('\n'));
    assert.ok(paths.includes('.agents/skills/01-product/create-prd/SKILL.md'), paths.join('\n'));
  });
});

// AC-13: only the manifest's kit, derived and seed paths are compared.
test('overlay drift ignores state and project files that are not seeds, and still sees a changed kit file', async () => {
  await withOverlayDriftFixture(async (root) => {
    await fs.mkdir(path.join(root, '.agents/workflow-kit/diagnostics'), { recursive: true });
    await fs.writeFile(path.join(root, '.agents/workflow-kit/install-state.json'), '{}\n', 'utf8');
    await fs.writeFile(path.join(root, '.agents/workflow-kit/diagnostics/run.json'), '{}\n', 'utf8');
    await fs.mkdir(path.join(root, '.agents/project/skills/own'), { recursive: true });
    await fs.writeFile(path.join(root, '.agents/project/skills/own/SKILL.md'), '---\nname: own\n---\n', 'utf8');
    await fs.writeFile(path.join(root, '.agents/project/index.md'), '# Project Catalog\n', 'utf8');
    await fs.appendFile(path.join(root, '.agents/README.md'), '\nCanonical-only edit.\n', 'utf8');

    const paths = (await validateOverlayDrift({ root })).map((item) => item.path);

    assert.deepEqual(paths, ['.agents/README.md']);
  });
});

// AC-14: update decides with the manifest; these modules keep no kit path
// literals or ownership sets. The one exception is the documented legacy
// 0.18 catalog list the layout migration reads.
test('the planner, migration, doctor, apply and rollback name no kit paths or ownership sets (AC-14)', async () => {
  const forbidden = /'\.agents\/skills\/|skillCatalogPreservePaths|skillCatalogRowPaths|protectedCustomizationPaths|project-context\.md/;
  const hits = [];
  for (const name of ['planner', 'migration', 'doctor', 'apply', 'rollback']) {
    const lines = (await fs.readFile(path.join(repoRoot, 'src', `${name}.mjs`), 'utf8')).split('\n');
    const legacyStart = name === 'migration' ? lines.findIndex((line) => line.startsWith('const legacyPreservedCatalogs = new Set([')) : -1;
    const legacyEnd = legacyStart === -1 ? -1 : lines.findIndex((line, index) => index > legacyStart && line.startsWith(']);'));
    lines.forEach((line, index) => {
      if (forbidden.test(line) && !(index > legacyStart && index < legacyEnd)) hits.push(`src/${name}.mjs:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(hits, []);
});

// AC-5: doctor and the context diagnostics take the runtime folders from the
// shared entries of the manifest; they keep no hand-written folder list.
test('doctor and the workspace diagnostics name no runtime folder literal and no agentFolders list (AC-5)', async () => {
  const forbidden = /['"]\.(claude\/(agents|skills)|github\/(agents|instructions)|codex\/agents)\/|agentFolders/;
  const hits = [];
  for (const name of ['doctor', 'workspace-diagnostics']) {
    const lines = (await fs.readFile(path.join(repoRoot, 'src', `${name}.mjs`), 'utf8')).split('\n');
    lines.forEach((line, index) => {
      if (forbidden.test(line)) hits.push(`src/${name}.mjs:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(hits, []);
});

test('workflow router keeps deterministic PR comments hard trigger policy', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const routerPath = path.join(root, '.agents/skills/00-router/workflow-router/SKILL.md');
  const router = await fs.readFile(routerPath, 'utf8');

  assert.match(router, /Deterministic intent resolution \(required in every route\)/);
  assert.match(router, /PR comments hard trigger/);
  assert.match(router, /Route to `pr-comments-resolution` when the user intent is to resolve, process, close, or work through PR\/review comments/);
});

test('workflow router keeps deterministic project-formation trigger and route-options menu', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const routerPath = path.join(root, '.agents/skills/00-router/workflow-router/SKILL.md');
  const menusPath = path.join(root, '.agents/skills/00-router/workflow-router/reference/route-menus.md');
  const registryPath = path.join(root, '.agents/skills/registry.md');
  const [core, menus, registry] = await Promise.all([
    fs.readFile(routerPath, 'utf8'),
    fs.readFile(menusPath, 'utf8'),
    fs.readFile(registryPath, 'utf8')
  ]);
  const router = `${core}\n${menus}`;

  assert.match(router, /Project formation hard trigger/);
  assert.match(router, /Route to `project-formation` as the recommended option/);
  assert.match(router, /Mandatory route-options block/);
  assert.match(router, /Elige una opción por número o por nombre de skill/);
  assert.match(registry, /`project-formation` \| Workflow \| `\.agents\/skills\/01-product\/project-formation\/SKILL\.md`/);
});

test('implement-prd keeps PRD-local coordination artifacts ignored and cleans them at closure', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const skillPath = path.join(root, '.agents/skills/02-implement/implement-prd/SKILL.md');
  const gitignorePath = path.join(root, '.gitignore');
  const [skill, gitignore] = await Promise.all([
    readImplementBundle(),
    fs.readFile(gitignorePath, 'utf8')
  ]);

  assert.match(gitignore, /^\.ai-work\/$/m);
  assert.match(gitignore, /docs\/prd\/\*\*\/_meta\//);
  assert.match(skill, /ignored immutable execution lock for each coding slice at `\.ai-work\/<prd-slug>\/locks\/<slice-id>\.toon`/);
  assert.match(skill, /\.ai-work\/<prd-slug>\/task_tracker\.toon/);
  assert.match(skill, /Nothing temporary goes under `docs\/` or into a PR/);
  assert.match(skill, /`\.ai-work\/<prd-slug>\/` is removed/);
  assert.match(skill, /Complete `## 10\. Evidencia de Implementación` in the PRD/);
});

test('neutral delegation envelope records requested and resolved models independently', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const routingPath = path.join(root, '.agents/model-routing/README.md');
  const handoffPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/handoff-schemas.md');
  const trackerPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/task-tracker-template.md');
  const [routing, handoffs, tracker] = await Promise.all([
    fs.readFile(routingPath, 'utf8'),
    readWithSiblings(handoffPath),
    fs.readFile(trackerPath, 'utf8')
  ]);

  assert.match(routing, /schema_version: delegation-envelope\/v1/);
  assert.match(routing, /invocation:/);
  assert.match(routing, /task:/);
  assert.match(routing, /context:/);
  assert.match(routing, /verification:/);
  assert.match(routing, /output:/);
  assert.match(routing, /requested_model.*resolved_model/s);
  assert.match(routing, /resolved_model: unknown/);
  assert.match(routing, /not an SDK schema, runtime invocation API.*automatic enforcement mechanism/s);
  assert.match(handoffs, /## Delegation Envelope Prefix/);
  assert.match(handoffs, /resolved_model_evidence/);
  assert.match(tracker, /# delegation_envelopes/);
});

test('neutral delegation envelope blocks VERIFIED for invalid locks but permits unknown resolved model', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const routingPath = path.join(root, '.agents/model-routing/README.md');
  const handoffPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/handoff-schemas.md');
  const trackerPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/task-tracker-template.md');
  const [routing, handoffs, tracker] = await Promise.all([
    fs.readFile(routingPath, 'utf8'),
    readWithSiblings(handoffPath),
    fs.readFile(trackerPath, 'utf8')
  ]);

  assert.match(routing, /must not be\n?\s*`none`, and must equal the active lock/s);
  assert.match(routing, /Missing,\n?\s*`none`, mismatched, stale, or missing lock\/evidence data blocks `VERIFIED`/s);
  assert.match(handoffs, /run_id: <orchestrator correlation id>/);
  assert.match(handoffs, /absent, `none`, mismatched, incomplete, stale, or\nmissing lock\/evidence data cannot promote its slice to `VERIFIED`/s);
  assert.match(tracker, /absent, `none`, mismatched, incomplete, stale, or missing lock\/evidence record blocks `VERIFIED`/s);
  assert.match(handoffs, /resolved_model: unknown.*not a `VERIFIED` blocker by itself/s);
  assert.doesNotMatch(routing, /ask a delegate to self-report its model identity/);
});

test('immutable per-slice execution locks require the run correlation used by delegation envelopes', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const skillPath = path.join(root, '.agents/skills/02-implement/implement-prd/SKILL.md');
  const overlayPath = path.join(root, 'templates/repo-overlay-fhh-ia-ecosystem-full/.agents/skills/02-implement/implement-prd/SKILL.md');
  const [skill, overlay] = await Promise.all([
    readImplementBundle(),
    readImplementBundle(path.join(root, 'templates/repo-overlay-fhh-ia-ecosystem-full'))
  ]);

  assert.match(skill, /immutable execution lock for each coding slice at `\.ai-work\/<prd-slug>\/locks\/<slice-id>\.toon`/);
  assert.match(skill, /`run_id` is stable for the PRD run; `lock_id` is stable for its slice/);
  assert.match(skill, /matches its immutable slice lock/);
  assert.equal(skill, overlay);
});

test('QA handoff workflow keeps explicit rerun and controlled-lite closure rules', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const qaPath = path.join(root, '.agents/skills/02-implement/qa-handoff-review/SKILL.md');
  const slicingPath = path.join(root, '.agents/skills/02-implement/implementation-slicing/SKILL.md');
  const [qaSkill, slicingSkill] = await Promise.all([
    readWithSiblings(qaPath),
    readWithSiblings(slicingPath)
  ]);

  assert.match(qaSkill, /## Executable Procedure/);
  assert.match(qaSkill, /### Decision And Re-entry/);
  assert.match(qaSkill, /The reviewer does not retry automatically/);
  assert.match(qaSkill, /## Permitted Exceptions/);
  assert.match(slicingSkill, /final QA checklist, closure gates, and TOON handoff remain mandatory/);
});

test('create-prd requires use cases, test strategy, and edge-case matrix before a PRD is ready', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const skillPath = path.join(root, '.agents/skills/01-product/create-prd/SKILL.md');
  const templatePath = path.join(root, '.agents/skills/01-product/create-prd/PRD_TEMPLATE.md');
  const [skill, template] = await Promise.all([
    readWithSiblings(skillPath),
    readWithSiblings(templatePath)
  ]);

  assert.match(skill, /Hard Gate: Use Cases, Test Strategy, and Edge Cases Are Non-Optional/);
  assert.match(skill, /Every acceptance criterion must link to at least one use case; every use case must link to at least one AC/);
  assert.match(skill, /datos vac[íi]os, l[íi]mites, errores, permisos\/tenancy, concurrencia\/orden, rollout\/rollback/);
  assert.match(skill, /### Casos de Uso \(mandatory\)/);
  assert.match(skill, /### Estrategia de Tests \(mandatory\)/);
  assert.match(skill, /### Matriz de Edge Cases \(mandatory\)/);

  assert.match(template, /### 2\.4 Casos de Uso/);
  assert.match(template, /### 2\.5 Estrategia de Tests/);
  assert.match(template, /### 2\.6 Matriz de Edge Cases/);
  assert.match(template, /\| Casos de uso \| Tests \| Edge cases \| Validación \| Evidencia \|/);
  assert.match(skill, /Hard Gate: Class Diagram Is Non-Optional/);
  assert.match(template, /### 3\.2 Diagrama de Clases/);
  assert.match(template, /classDiagram/);
  assert.match(template, /## 10\. Evidencia de Implementación/);
  assert.match(template, /\| Referencia de cambio \|/);
});

test('visible UI requires a locked visual contract before implementation', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const createPrdPath = path.join(root, '.agents/skills/01-product/create-prd/SKILL.md');
  const templatePath = path.join(root, '.agents/skills/01-product/create-prd/PRD_TEMPLATE.md');
  const calibrationPath = path.join(root, '.agents/skills/01-product/create-prd/reference/calibration.md');
  const ambiguityPath = path.join(root, '.agents/skills/01-product/create-prd/reference/ambiguity-detection.md');
  const selfAuditPath = path.join(root, '.agents/skills/01-product/create-prd/reference/self-audit.md');
  const implementPrdPath = path.join(root, '.agents/skills/02-implement/implement-prd/SKILL.md');
  const frontendPath = path.join(root, '.agents/skills/02-implement/frontend-phase-implementer/SKILL.md');
  const readinessPath = path.join(root, '.agents/skills/02-implement/prd-readiness-review/SKILL.md');
  const ticketPath = path.join(root, '.agents/skills/01-product/generate-pm-ticket/SKILL.md');
  const ticketTemplatePath = path.join(root, '.agents/skills/01-product/generate-pm-ticket/assets/ticket-template.md');
  const decisionPath = path.join(root, 'docs/workflow/decisions/2026-08-24-ui-visual-contract.md');
  const [
    createPrd,
    template,
    calibration,
    ambiguity,
    selfAudit,
    implementPrd,
    frontend,
    readiness,
    ticket,
    ticketTemplate,
    decision
  ] = await Promise.all([
    readWithSiblings(createPrdPath),
    readWithSiblings(templatePath),
    fs.readFile(calibrationPath, 'utf8'),
    fs.readFile(ambiguityPath, 'utf8'),
    fs.readFile(selfAuditPath, 'utf8'),
    readImplementBundle(),
    fs.readFile(frontendPath, 'utf8'),
    fs.readFile(readinessPath, 'utf8'),
    readWithSiblings(ticketPath),
    fs.readFile(ticketTemplatePath, 'utf8'),
    fs.readFile(decisionPath, 'utf8')
  ]);

  assert.match(calibration, /`visible_ui`/);
  assert.match(calibration, /`ui_lock`/);
  assert.match(ambiguity, /visible UI \/ visual contract/);
  assert.match(ambiguity, /A mockup, screenshot, Figma file, or photo is optional evidence/);
  assert.match(createPrd, /Hard Gate: Visible UI Requires A Visual Contract/);
  assert.match(createPrd, /A mockup, screenshot, or photo is an input to the lock, not the lock/);
  assert.match(template, /### 2\.7 Contrato Visual \(UI lock\)/);
  assert.match(template, /\*\*UI lock\*\*: locked \| not-applicable/);
  assert.match(selfAudit, /Contrato Visual \(UI lock\) is complete/);
  assert.match(implementPrd, /require a locked Contrato Visual before any coding slice/);
  assert.match(implementPrd, /never to invent the screen after JSX exists/);
  assert.match(frontend, /If it is missing or unlocked, return `blocked`/);
  assert.match(readiness, /Contrato Visual is missing, unlocked/);
  assert.match(ticket, /lock a compact visual contract/);
  assert.match(ticketTemplate, /## Contrato visual/);
  assert.match(decision, /Visible UI is a contract, not a Pixel Ninja invention/);
  assert.doesNotMatch(await fs.readFile(createPrdPath, 'utf8'), /demand high-fidelity mockups as a universal/);
});

test('create-epic locks live path and phase cut before the PRD queue', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const epicSkillPath = path.join(root, '.agents/skills/01-product/create-epic/SKILL.md');
  const epicTemplatePath = path.join(root, '.agents/skills/01-product/create-epic/references/epic-template.md');
  const playbookPath = path.join(root, '.agents/skills/01-product/create-epic/references/research-playbook.md');
  const prdSkillPath = path.join(root, '.agents/skills/01-product/create-prd/SKILL.md');
  const prdTemplatePath = path.join(root, '.agents/skills/01-product/create-prd/PRD_TEMPLATE.md');
  const [epicSkill, epicTemplate, playbook, prdSkill, prdTemplate] = await Promise.all([
    readWithSiblings(epicSkillPath),
    fs.readFile(epicTemplatePath, 'utf8'),
    fs.readFile(playbookPath, 'utf8'),
    readWithSiblings(prdSkillPath),
    readWithSiblings(prdTemplatePath)
  ]);

  assert.match(epicSkill, /### 6\. Lock Live Path And Phase Cut/);
  assert.match(epicSkill, /Do not ask the user to pick a named strategy/);
  assert.match(epicSkill, /A domain example from a prior conversation is not a standing rule/);
  assert.match(epicSkill, /Writes a PRD queue before locking the live path and phase cut/);
  assert.doesNotMatch(epicSkill, /id_bak|foundation-first|big-bang|Adapter-first/);

  assert.match(epicTemplate, /### Path vivo y corte de fases/);
  assert.match(epicTemplate, /INV-CUT-01/);
  assert.match(playbook, /Ask the user to choose between two sequences, not named strategies/);

  assert.match(prdSkill, /inherit the parent epic's locked live path and phase-cut sequence/);
  assert.match(prdSkill, /Inverting a parent epic's locked live path or phase-cut sequence/);
  assert.match(prdTemplate, /Path vivo heredado/);
  assert.match(prdTemplate, /Este PRD respeta el corte/);

  assert.match(epicSkill, /Use web research only when the epic depends on a vendor, regulation, public standard/);
  assert.match(epicSkill, /Persist a reusable evidence pack/);
  assert.doesNotMatch(epicSkill, /Use web research unless the user explicitly forbids it/);
  assert.match(playbook, /Use web research only when the epic depends on a vendor, regulation, public standard/);
});

test('token-efficiency cuts keep quality gates and compact discovery', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const calibrationPath = path.join(root, '.agents/skills/01-product/create-prd/reference/calibration.md');
  const createPrdPath = path.join(root, '.agents/skills/01-product/create-prd/SKILL.md');
  const modelRoutingPath = path.join(root, '.agents/model-routing/README.md');
  const matcherPath = path.join(root, '.agents/skills/02-implement/implementation-skill-matcher/SKILL.md');
  const implementPrdPath = path.join(root, '.agents/skills/02-implement/implement-prd/SKILL.md');
  const orchestrationPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/orchestration-flow.md');
  const qaPath = path.join(root, '.agents/skills/02-implement/qa-handoff-review/SKILL.md');
  const backendPath = path.join(root, '.agents/skills/02-implement/backend-phase-implementer/SKILL.md');
  const frontendPath = path.join(root, '.agents/skills/02-implement/frontend-phase-implementer/SKILL.md');

  const [
    calibration,
    createPrd,
    modelRouting,
    matcher,
    implementPrd,
    orchestration,
    qa,
    backend,
    frontend
  ] = await Promise.all([
    fs.readFile(calibrationPath, 'utf8'),
    readWithSiblings(createPrdPath),
    fs.readFile(modelRoutingPath, 'utf8'),
    fs.readFile(matcherPath, 'utf8'),
    readImplementBundle(),
    readWithSiblings(orchestrationPath),
    readWithSiblings(qaPath),
    fs.readFile(backendPath, 'utf8'),
    fs.readFile(frontendPath, 'utf8')
  ]);

  assert.match(calibration, /Use exists-or-skip/);
  assert.match(calibration, /only when this PRD changes workflow skills, capabilities, or integrations/);
  assert.match(createPrd, /### Compact Path Gate/);
  assert.match(createPrd, /Load each phase reference only when entering that phase/);
  assert.match(createPrd, /Prefer tables, IDs, and falsifiable statements/);
  assert.match(calibration, /bounded set of 8-15 owner artifacts/);
  assert.match(calibration, /prefer `cavecrew-investigator`/);
  assert.match(modelRouting, /use Liviano for Phase 1 calibration and Phase 2 ambiguity detection/);
  assert.match(modelRouting, /Grande only for Phase 4 drafting/);
  assert.match(modelRouting, /never claim an automatic switch otherwise/);
  assert.match(createPrd, /Split by failure, rollback, ownership, contract, or validation boundary/);
  assert.doesNotMatch(createPrd, /at least two execution slices/);
  assert.match(createPrd, /`implement-change` must read `## Calibration`, `## Pattern Lock`, and `## Self-Audit`/);
  assert.match(matcher, /\.agents\/skills\/06-patterns\/index\.md` as the first candidate catalog/);
  assert.match(matcher, /`\.agents\/skills\/registry\.md` only after the compact index yields at least one/);
  assert.match(implementPrd, /## Stage checklist \(N2 and N3\)/);
  assert.match(implementPrd, /At N2 this is a logical checklist, not a delegated pipeline/);
  assert.match(implementPrd, /Capitana Alcance → Sherlock Estructura → Arquitecta Fases → matcher → writer → validation → QA Relampago/);
  assert.match(implementPrd, /Do not omit a stage to save tokens/);
  assert.match(orchestration, /Do not omit a named stage/);
  assert.match(qa, /`## Self-Audit` residual risks/);
  assert.match(backend, /Use exists-or-skip for product docs/);
  assert.match(frontend, /only when it exists and the slice is cross-layer/);
});

test('implement-prd keeps compact delegation without weakening QA', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const implementPrdPath = path.join(root, '.agents/skills/02-implement/implement-prd/SKILL.md');
  const orchestrationPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/orchestration-flow.md');
  const modelRoutingPath = path.join(root, '.agents/model-routing/README.md');
  const [implementPrd, orchestration, modelRouting] = await Promise.all([
    readImplementBundle(),
    readWithSiblings(orchestrationPath),
    fs.readFile(modelRoutingPath, 'utf8')
  ]);

  assert.match(implementPrd, /N3 does\s+not\s+imply one delegate per named stage or per file/);
  assert.match(implementPrd, /Combine readiness, discovery, and slicing into one compact preflight/);
  assert.match(implementPrd, /Never load frontend instructions for a backend-only PRD/);
  assert.match(orchestration, /one cohesive implementation group per PRD phase/);
  assert.match(orchestration, /Run one full QA checklist/);
  assert.match(orchestration, /Re-entry QA is targeted to repaired findings/);
  assert.match(modelRouting, /## Implement-PRD role routing/);
  assert.match(modelRouting, /do not use `xhigh` for the whole session by default/);
});

test('implementation-slicing and implement-prd enforce use-case/edge-case traceability at closure', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const slicingPath = path.join(root, '.agents/skills/02-implement/implementation-slicing/SKILL.md');
  const implementPrdPath = path.join(root, '.agents/skills/02-implement/implement-prd/SKILL.md');
  const [slicingSkill, implementPrdSkill] = await Promise.all([
    readWithSiblings(slicingPath),
    readImplementBundle()
  ]);

  assert.match(slicingSkill, /Map every PRD use case \(`UC-N`\) to at least one slice/);
  assert.match(slicingSkill, /is a traceability gap; resolve it before handoff or report it as a stop condition/);
  assert.match(slicingSkill, /- Use cases:\n- Tests:\n- Edge cases:/);

  assert.match(implementPrdSkill, /every PRD edge-case matrix row is either verified with evidence or marked `No aplica`/);
  assert.match(implementPrdSkill, /An orphan acceptance criterion, use case, test-strategy row, or edge-case row blocks closure/);
});

test('qa-handoff-review reports edge-case coverage by mandatory category', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const qaPath = path.join(root, '.agents/skills/02-implement/qa-handoff-review/SKILL.md');
  const qaSkill = await readWithSiblings(qaPath);

  assert.match(qaSkill, /### Edge-Case Coverage Gate/);
  assert.match(qaSkill, /A category is `PASS` only when every PRD row for it has concrete validation evidence/);
  assert.match(qaSkill, /`ready_to_close: yes` is not allowed while a critical-category gap is open and unaccepted/);
  assert.match(qaSkill, /Use cases: every PRD use case links to an implemented\/verified slice and at least one executed test; report orphans by ID/);
});

test('implement-prd closure loop keeps a persistent findings ledger and blocks on open critical/high findings', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const implementPrdPath = path.join(root, '.agents/skills/02-implement/implement-prd/SKILL.md');
  const orchestrationFlowPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/orchestration-flow.md');
  const stopConditionsPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/validation-and-stop-conditions.md');
  const handoffSchemasPath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/handoff-schemas.md');
  const trackerTemplatePath = path.join(root, '.agents/skills/02-implement/implement-prd/reference/task-tracker-template.md');
  const qaPath = path.join(root, '.agents/skills/02-implement/qa-handoff-review/SKILL.md');
  const validationRunnerPath = path.join(root, '.agents/skills/02-implement/validation-runner/SKILL.md');

  const [
    implementPrdSkill,
    orchestrationFlow,
    stopConditions,
    handoffSchemas,
    trackerTemplate,
    qaSkill,
    validationRunnerSkill
  ] = await Promise.all([
    readImplementBundle(),
    readWithSiblings(orchestrationFlowPath),
    readWithSiblings(stopConditionsPath),
    readWithSiblings(handoffSchemasPath),
    fs.readFile(trackerTemplatePath, 'utf8'),
    readWithSiblings(qaPath),
    readWithSiblings(validationRunnerPath)
  ]);

  // findings ledger: persisted, never overwritten, consumed on QA re-entry
  assert.match(trackerTemplate, /# findings_ledger/);
  assert.match(trackerTemplate, /findings_ledger\[N\]\{id,severity,file,description,pattern_protected,status,source,first_reported,resolved_in_slice\}/);
  assert.match(trackerTemplate, /never overwrite or delete a row/);
  assert.match(orchestrationFlow, /append every finding from the previous handoff to `findings_ledger`/);
  assert.match(orchestrationFlow, /a finding missing from the ledger on re-entry is treated as still open, not as resolved/);

  // severity-blocking gate
  assert.match(handoffSchemas, /blocking_findings_open: yes \| no/);
  assert.match(qaSkill, /### Severity-Blocking Gate/);
  assert.match(qaSkill, /`ready_to_close: yes` is never allowed while `blocking_findings_open: yes`/);
  assert.match(implementPrdSkill, /which requires `blocking_findings_open: no`/);
  assert.match(stopConditions, /Findings gate: `findings_ledger` has no `critical`\/`high` row with `status: open`/);

  // waiver floor
  assert.match(qaSkill, /### Waiver Floor/);
  assert.match(qaSkill, /A generic acknowledgement \("ok", "proceed", "waived"\) without a named risk does not satisfy this floor/);
  assert.match(stopConditions, /### Waiver Floor/);

  // pre-existing/unrelated failures require an explicit user decision
  assert.match(validationRunnerSkill, /If `bin\/validate-slice` does not exist in the target repository, its absence is not a failure/);
  assert.match(validationRunnerSkill, /present exactly these three options to the user — \(A\) repair it now inside this PRD's scope, \(B\) log it as an explicit residual risk/);
  assert.match(handoffSchemas, /unrelated_failures\[N\]\{description,user_decision\}: <description>,<repair_now\|log_as_risk\|block\|pending> \| none/);
  assert.match(stopConditions, /A failure is classified as pre-existing\/unrelated to the current slice or PRD scope/);

  // closure evidence persisted before _meta/ cleanup
  assert.match(implementPrdSkill, /Include a "Resumen del Ledger de Hallazgos" subsection listing every `critical` and `high` `findings_ledger` row[^\n]*remaining rows as counts by status/);
  assert.match(orchestrationFlow, /Include a "Resumen del Ledger de Hallazgos" subsection listing every `critical` and `high` row from `findings_ledger`[^\n]*counts by status/);
});

test('solution-sketch is an offer-only sister skill with a commitable six-section template', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const skillPath = path.join(root, '.agents/skills/01-product/solution-sketch/SKILL.md');
  const templatePath = path.join(root, '.agents/skills/01-product/solution-sketch/references/sketch-template.md');
  const workflowReadmePath = path.join(root, 'docs/workflow/README.md');
  const decisionPath = path.join(root, 'docs/workflow/decisions/2026-08-24-solution-sketch-flow.md');
  const [skill, template, workflowReadme, decision] = await Promise.all([
    readWithSiblings(skillPath),
    readWithSiblings(templatePath),
    fs.readFile(workflowReadmePath, 'utf8'),
    fs.readFile(decisionPath, 'utf8')
  ]);

  assert.match(skill, /user-invocable: true/);
  assert.match(skill, /Never auto-start/);
  assert.match(skill, /docs\/design\/<slug>-sketch\.md/);
  assert.match(skill, /Stop after three turns/);
  assert.match(template, /## 1\. Problem in 3 lines/);
  assert.match(template, /## 2\. Options/);
  assert.match(template, /## 3\. Winner \+ discarded \+ why/);
  assert.match(template, /## 4\. Names that exist/);
  assert.match(template, /## 5\. What is not created now/);
  assert.match(template, /## 6\. Questions that still block the PRD/);
  assert.match(workflowReadme, /decisions\/2026-08-24-solution-sketch-flow\.md/);
  assert.match(workflowReadme, /ofrecer solution-sketch/);
  assert.match(decision, /flowchart TD/);
});

test('product hooks offer solution-sketch only on T2-T4 and inherit a locked sketch', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const createPrdPath = path.join(root, '.agents/skills/01-product/create-prd/SKILL.md');
  const patternLockPath = path.join(root, '.agents/skills/01-product/create-prd/reference/pattern-locking.md');
  const prdTemplatePath = path.join(root, '.agents/skills/01-product/create-prd/PRD_TEMPLATE.md');
  const epicPath = path.join(root, '.agents/skills/01-product/create-epic/SKILL.md');
  const shapingPath = path.join(root, '.agents/skills/01-product/project-formation/shaping/SKILL.md');
  const stancePath = path.join(root, '.agents/skills/01-product/shared/critical-stance.md');
  const implementPrdPath = path.join(root, '.agents/skills/02-implement/implement-prd/SKILL.md');
  const ticketPath = path.join(root, '.agents/skills/01-product/generate-pm-ticket/SKILL.md');
  const [
    createPrd,
    patternLock,
    prdTemplate,
    epic,
    shaping,
    stance,
    implementPrd,
    ticket
  ] = await Promise.all([
    readWithSiblings(createPrdPath),
    fs.readFile(patternLockPath, 'utf8'),
    readWithSiblings(prdTemplatePath),
    readWithSiblings(epicPath),
    readWithSiblings(shapingPath),
    fs.readFile(stancePath, 'utf8'),
    readImplementBundle(),
    readWithSiblings(ticketPath)
  ]);

  assert.match(patternLock, /## Solution Sketch Offer/);
  assert.match(patternLock, /Offer `solution-sketch` and stop before locking/);
  assert.match(patternLock, /record `sketch: skipped`/);
  assert.match(patternLock, /Do not mention `solution-sketch` when compact mode applies/);
  assert.match(createPrd, /do not mention `solution-sketch`/);
  assert.match(createPrd, /Inverting a locked sketch without an explicit critical-stance challenge is forbidden/);
  assert.match(prdTemplate, /Sketch heredado/);
  assert.match(epic, /offer `solution-sketch` once when the epic introduces an architecture or model shared by several child PRDs/);
  assert.match(shaping, /offer `solution-sketch` once/);
  assert.match(shaping, /Do not turn formation into endless brainstorming/);
  assert.match(stance, /solution-sketch/);
  assert.match(implementPrd, /docs\/design\/<slug>-sketch\.md/);
  assert.match(implementPrd, /Do not invert it without an explicit critical-stance challenge/);
  assert.match(implementPrd, /Missing sketch does not block historical PRDs/);
  assert.doesNotMatch(ticket, /solution-sketch/);
});

test('validation-runner keeps command output bounded', async () => {
  const runner = await fs.readFile(path.join(repoRoot, '.agents/skills/02-implement/validation-runner/SKILL.md'), 'utf8');
  assert.match(runner, /in quiet mode so only failures print/);
  assert.match(runner, /\.ai-work\/<prd-slug>\/logs\/<file>` and read only its last lines/);
});
