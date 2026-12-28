#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  extractDelegateContractSummary,
  generatedMarker,
  renderClaudeAgent,
  renderCodexAgent,
  renderCopilotAgent
} from '../src/model-profiles.mjs';
import { isMainModule } from './is-main-module.mjs';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Source of truth stays in scripts/; installed repositories get byte-identical copies under .agents/model-routing/.
const portableRoutingFiles = [
  'copilot-model-routing.mjs',
  'delegate-agent-catalog.json',
  'verify-copilot-model-evidence.mjs'
];
const overlayRoot = 'templates/repo-overlay-fhh-ia-ecosystem-full';

export async function validateDelegateRuntimeAdapters({ root = packageRoot } = {}) {
  const expected = await expectedDelegateRuntimeAdapters({ root });
  const failures = [];

  for (const [relativePath, content] of expected) {
    try {
      const actual = await fs.readFile(path.join(root, relativePath), 'utf8');
      if (actual !== content) failures.push(`Generated delegate adapter drift: ${relativePath}`);
    } catch {
      failures.push(`Generated delegate adapter missing: ${relativePath}`);
    }
  }

  failures.push(...await findOrphanedDelegateAdapters({ root, expected }));
  return { ok: failures.length === 0, failures, expected };
}

// Adapters of a delegate removed from the catalog would otherwise linger and
// keep being installed. Template agent folders only hold generated adapters; at
// the root only files carrying the generated marker are ours.
const generatedAgentDirectories = ['.codex/agents', '.github/agents', '.claude/agents'];

async function findOrphanedDelegateAdapters({ root, expected }) {
  const failures = [];
  for (const directory of generatedAgentDirectories) {
    const templateDirectory = `templates/runtime-adapters/${runtimeForPath(`${directory}/`)}/${directory}`;
    for (const [scanned, generatedOnly] of [[directory, false], [templateDirectory, true]]) {
      for (const relativePath of await listFiles(root, scanned)) {
        if (expected.has(relativePath)) continue;
        if (!generatedOnly && !(await fs.readFile(path.join(root, relativePath), 'utf8')).includes(generatedMarker)) continue;
        failures.push(`Orphaned generated delegate adapter: ${relativePath}`);
      }
    }
  }
  return failures;
}

async function listFiles(root, directory) {
  let entries;
  try {
    entries = await fs.readdir(path.join(root, directory), { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const files = [];
  for (const entry of entries) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await listFiles(root, relative));
    else if (entry.isFile() && entry.name !== '.DS_Store') files.push(relative);
  }
  return files;
}

export async function writeDelegateRuntimeAdapters({ root = packageRoot } = {}) {
  const expected = await expectedDelegateRuntimeAdapters({ root });
  for (const [relativePath, content] of expected) {
    const targetPath = path.join(root, relativePath);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, content, 'utf8');
  }
  return expected.size;
}

async function expectedDelegateRuntimeAdapters({ root }) {
  const catalog = JSON.parse(await fs.readFile(path.join(root, 'scripts/delegate-agent-catalog.json'), 'utf8'));
  // Read the installable overlay copy (the one that ships); the drift validator
  // keeps it identical to the canonical .agents/delegation/delegate-contract.md.
  catalog.delegateContractSummary = extractDelegateContractSummary(
    await fs.readFile(path.join(root, overlayRoot, '.agents/delegation/delegate-contract.md'), 'utf8')
  );
  const outputs = new Map();
  const matrix = renderMatrix(catalog.agents, catalog.runtimeCapabilities);

  for (const file of portableRoutingFiles) {
    const content = await fs.readFile(path.join(root, 'scripts', file), 'utf8');
    outputs.set(`.agents/model-routing/${file}`, content);
    outputs.set(`${overlayRoot}/.agents/model-routing/${file}`, content);
  }

  outputs.set('.agents/skills/02-implement/implement-prd/reference/delegate-skill-matrix.md', matrix);
  outputs.set('templates/repo-overlay-fhh-ia-ecosystem-full/.agents/skills/02-implement/implement-prd/reference/delegate-skill-matrix.md', matrix);

  for (const agent of catalog.agents) {
    for (const [relativePath, content] of runtimeAdapterFiles(agent, catalog)) {
      outputs.set(relativePath, content);
      outputs.set(path.join('templates/runtime-adapters', runtimeForPath(relativePath), relativePath), content);
    }
  }

  return outputs;
}

// Checked-in adapters use each runtime's default profile; installs re-render
// them for the project's chosen profile with the same functions.
function runtimeAdapterFiles(agent, catalog) {
  return [
    [`.codex/agents/${agent.slug}.toml`, renderCodexAgent(agent, catalog)],
    [`.github/agents/${agent.slug}.agent.md`, renderCopilotAgent(agent, catalog)],
    [`.claude/agents/${agent.slug}.md`, renderClaudeAgent(agent, catalog)]
  ];
}

function runtimeForPath(relativePath) {
  if (relativePath.startsWith('.codex/')) return 'codex';
  if (relativePath.startsWith('.github/')) return 'copilot';
  if (relativePath.startsWith('.claude/')) return 'claude';
  throw new Error(`Unsupported runtime adapter path: ${relativePath}`);
}

function renderMatrix(agents, runtimeCapabilities) {
  const primary = agents.filter((agent) => agent.section === 'Delegate Skill Matrix');
  const helpers = agents.filter((agent) => agent.section === 'Cavecrew Helper Delegates');
  const renderRow = (agent) => [
    agent.step,
    `\`${agent.skill}\``,
    agent.alias,
    `\`${agent.shared_skill_path}\``,
    `\`.codex/agents/${agent.slug}.toml\``,
    `\`.github/agents/${agent.slug}.agent.md\``,
    `\`.claude/agents/${agent.slug}.md\``,
    'Inline: no declared custom-agent file format',
    agent.writes
  ].map((cell) => `| ${cell} `).join('') + '|';

  return `# Delegate Skill Matrix

<!-- ${generatedMarker} -->

Read it when a delegation needs the exact adapter path, write boundary, or parallelization rule for a role.

Use the shared skill path as the execution contract. Native adapters are generated from the same catalog and only specialize runtime discovery and tool configuration.

Antigravity 2.0 documents project-scoped agents, worktrees, reusable skills, MCPs, and hooks, but does not declare a project custom-agent file format. Run the shared skill inline there until Google publishes one; do not create an undocumented adapter directory.

In plugin mode the adapter files below are not in the repository: the plugin delivers the same agents, named \`fhh:<slug>\` (for example \`fhh:turbo-backend\`). Launch a delegate by that name there; the shared skill path stays the execution contract.

A project adds its own delegates with the \`Delegates\` table of \`.agents/project/index.md\`: \`workflow-kit update\` (and \`init\`) generates their adapters at these same paths, named by the slug. In plugin mode it does too, in the repository, only for Claude Code and GitHub Copilot. Project delegates add to the roles below and never replace one (see "Project delegates" in \`.agents/skills/00-router/workflow-router/reference/project-overlay.md\`).

## Delegate Skill Matrix

| Step | Skill | Alias | Shared skill path | Codex adapter | Copilot adapter | Claude adapter | Antigravity 2.0 | Writes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${primary.map(renderRow).join('\n')}

## Cavecrew Helper Delegates

Use these as secondary helpers from the main implement-prd delegates when the narrower contract is enough:

| Helper | Skill | Shared skill path | Codex adapter | Copilot adapter | Claude adapter | Antigravity 2.0 | Typical use |
| --- | --- | --- | --- | --- | --- | --- | --- |
${helpers.map((agent) => `| ${agent.alias} | \`${agent.skill}\` | \`${agent.shared_skill_path}\` | \`.codex/agents/${agent.slug}.toml\` | \`.github/agents/${agent.slug}.agent.md\` | \`.claude/agents/${agent.slug}.md\` | Inline: no declared custom-agent file format | ${agent.typical_use} |`).join('\n')}

The primary owner skill remains accountable for the slice. Cavecrew helpers do not change ownership; they only compress a narrower subtask.

## Parallelization Rules

Good candidates for parallel work:

- Read-only readiness and discovery follow-up questions on different domains.
- Backend and frontend implementation only when API contracts are already fixed and file ownership is disjoint.
- Final QA review while the orchestrator prepares the delivery summary, if no more edits are expected.

Do not parallelize:

- Two writers on the same file.
- Frontend consuming an API shape that backend has not decided.
- Validation fixes that may alter implementation files another slice still owns.
- Destructive migrations or tenancy-sensitive work.

## Ownership Contract

Every writable delegate receives:

- Files owned.
- Files forbidden.
- Acceptance criteria.
- Validation expected.
- Handoff output format.

If ownership is unclear, stop and ask before editing.

## Delegation Efficiency Gate

Before launching any delegate, name the benefit in one short phrase:

- \`risk\`: independent review prevents a likely defect;
- \`context\`: delegate can solve with narrower context than the orchestrator;
- \`ownership\`: one writer owns a bounded file set;
- \`validation\`: delegate can run or stabilize focused checks;
- \`bias\`: fresh context review is materially useful.

If none apply, do the work inline in the orchestrator and record why delegation was skipped.

## Runtime Model Routing Capabilities

These values are \`configured\` in the kit's delegate catalog, not \`observed\` runtime evidence (documented in the workflow-kit repository, not installed in this project). They do not imply that a model was selected or switched for a specific run.

| Runtime | Discover catalog | Pin subagent model | Pin subagent tier | Auto fallback |
| --- | --- | --- | --- | --- |
${Object.entries(runtimeCapabilities).map(([runtime, capabilities]) => `| ${runtime} | ${capabilities.discoverCatalog} | ${capabilities.pinSubagentModel} | ${capabilities.pinSubagentTier} | ${capabilities.autoFallback} |`).join('\n')}
`;
}

if (isMainModule(import.meta.url)) {
  const shouldWrite = process.argv.includes('--write');
  const result = shouldWrite
    ? { ok: true, count: await writeDelegateRuntimeAdapters() }
    : await validateDelegateRuntimeAdapters();

  if (!result.ok) {
    console.error('Delegate runtime adapter validation failed:');
    for (const failure of result.failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log(shouldWrite
    ? `Wrote ${result.count} generated delegate runtime adapters.`
    : `Delegate runtime adapters are synchronized (${result.expected.size} files).`);
}