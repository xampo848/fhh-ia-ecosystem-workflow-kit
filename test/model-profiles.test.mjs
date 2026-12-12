import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyInstallPlan } from '../src/apply.mjs';
import { parseArgs } from '../src/cli/args.mjs';
import { runDoctor } from '../src/doctor.mjs';
import { agentTierFor, loadDelegateCatalog, parseProfileOption, resolveModelProfiles } from '../src/model-profiles.mjs';
import { decideContextualTier } from '../scripts/copilot-model-routing.mjs';
import { buildInstallPlan, buildUpdatePlan, installStateRelativePath } from '../src/planner.mjs';
import { parse as parseYaml } from 'yaml';
import { makeTempRepo } from './helpers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function readCatalog() {
  return JSON.parse(await fs.readFile(path.join(root, 'scripts/delegate-agent-catalog.json'), 'utf8'));
}

async function readTarget(target, relativePath) {
  return fs.readFile(path.join(target, relativePath), 'utf8');
}

test('catalog defines calidad and costo profiles per D-05a', async () => {
  const catalog = await readCatalog();
  const { profiles, defaultByRuntime, runtimeTierSettings } = catalog.modelProfiles;
  assert.deepEqual(defaultByRuntime, { claude: 'calidad', codex: 'calidad', copilot: 'costo', antigravity: 'costo' });
  for (const agent of catalog.agents) {
    assert.ok(profiles.calidad.agentTiers[agent.slug], `calidad tier for ${agent.slug}`);
    assert.ok(profiles.costo.agentTiers[agent.slug], `costo tier for ${agent.slug}`);
  }
  assert.equal(Object.values(profiles.calidad.agentTiers).includes('Liviano'), false, 'calidad never uses Liviano');
  for (const slug of ['turbo-backend', 'pixel-ninja', 'testinator-5000', 'guardia-contrato', 'arquitecta-fases', 'qa-relampago']) {
    assert.equal(profiles.calidad.agentTiers[slug], 'Grande', slug);
  }
  assert.deepEqual(profiles.costo.agentTiers, catalog.copilotModelRouting.agentTiers, 'costo matches the Copilot routing tiers');
  assert.equal(Object.values(defaultByRuntime).includes('equilibrado'), false, 'equilibrado is opt-in, never a runtime default');
  assert.deepEqual(runtimeTierSettings.claude, { Liviano: 'haiku', Mediano: 'sonnet', Grande: 'opus' });
  assert.equal(catalog.runtimeCapabilities.claude.pinSubagentModel, true);
  assert.equal(catalog.runtimeCapabilities.codex.pinSubagentTier, true);
});

test('profile option parsing and resolution precedence', async () => {
  assert.deepEqual(parseProfileOption('claude=costo, codex=calidad'), { claude: 'costo', codex: 'calidad' });
  assert.deepEqual(parseProfileOption(undefined), {});
  assert.throws(() => parseProfileOption('claude=cheap'), /Use one of: calidad, equilibrado, costo/);
  assert.deepEqual(parseProfileOption('claude=equilibrado,codex=equilibrado'), { claude: 'equilibrado', codex: 'equilibrado' });
  assert.throws(() => parseProfileOption('antigravity=costo'), /Unsupported --profile runtime/);
  assert.equal(parseArgs(['update', '--profile', 'claude=costo']).profile, 'claude=costo');

  const catalog = await loadDelegateCatalog();
  assert.deepEqual(resolveModelProfiles({ catalog, runtimes: ['claude', 'copilot', 'neutral'] }), { claude: 'calidad', copilot: 'costo' });
  assert.deepEqual(resolveModelProfiles({ catalog, runtimes: ['claude'], stored: { claude: 'costo' } }), { claude: 'costo' });
  assert.deepEqual(resolveModelProfiles({ catalog, runtimes: ['claude'], stored: { claude: 'costo' }, requested: { claude: 'calidad' } }), { claude: 'calidad' });
});

test('install renders agents for the chosen profile, update keeps it, and --profile switches it', async () => {
  const target = await makeTempRepo();
  const plan = await buildInstallPlan({ targetPath: target, runtime: 'claude,codex', profile: 'claude=costo' });
  assert.deepEqual(plan.modelProfiles, { claude: 'costo', codex: 'calidad' });
  await applyInstallPlan(plan);

  let state = JSON.parse(await readTarget(target, installStateRelativePath));
  assert.deepEqual(state.modelProfiles, { claude: 'costo', codex: 'calidad' });
  assert.match(await readTarget(target, '.claude/agents/sherlock-estructura.md'), /^model: haiku$/m);
  assert.match(await readTarget(target, '.claude/agents/turbo-backend.md'), /^model: sonnet$/m);
  assert.match(await readTarget(target, '.codex/agents/turbo-backend.toml'), /^model_reasoning_effort = "xhigh"$/m);

  const keep = await buildUpdatePlan({ targetPath: target, runtime: 'claude,codex' });
  assert.deepEqual(keep.modelProfiles, { claude: 'costo', codex: 'calidad' });
  assert.equal(keep.operations.find((item) => item.relativePath === '.claude/agents/sherlock-estructura.md').operation, 'unchanged');

  const switched = await buildUpdatePlan({ targetPath: target, runtime: 'claude,codex', profile: 'claude=calidad' });
  const sherlock = switched.operations.find((item) => item.relativePath === '.claude/agents/sherlock-estructura.md');
  assert.equal(sherlock.operation, 'overwrite_with_backup');
  assert.match(sherlock.content, /^model: sonnet$/m);
  await applyInstallPlan(switched);
  state = JSON.parse(await readTarget(target, installStateRelativePath));
  assert.deepEqual(state.modelProfiles, { claude: 'calidad', codex: 'calidad' });

  const healthy = await runDoctor({ targetPath: target, runtime: 'claude,codex' });
  assert.deepEqual(healthy.modelProfiles, { claude: 'calidad', codex: 'calidad' });
  assert.equal(healthy.diagnostics.some((item) => item.code === 'model-profile/agent-mismatch'), false);
});

test('doctor fails when an agent model does not match the project profile', async () => {
  const target = await makeTempRepo();
  await applyInstallPlan(await buildInstallPlan({ targetPath: target, runtime: 'claude' }));
  const agentPath = path.join(target, '.claude/agents/turbo-backend.md');
  const content = await fs.readFile(agentPath, 'utf8');
  await fs.writeFile(agentPath, content.replace(/^model: opus$/m, 'model: haiku'), 'utf8');

  const result = await runDoctor({ targetPath: target, runtime: 'claude' });
  assert.equal(result.ok, false);
  assert.ok(result.diagnostics.some((item) => item.code === 'model-profile/agent-mismatch' && item.path === '.claude/agents/turbo-backend.md'));
});

test('update and doctor without --runtime reuse the runtimes stored at install', async () => {
  const { runCli } = await import('../src/cli.mjs');
  const { createMemoryIo } = await import('./helpers.mjs');
  const target = await makeTempRepo();
  await applyInstallPlan(await buildInstallPlan({ targetPath: target, runtime: 'claude,copilot' }));

  const io = createMemoryIo();
  assert.equal(await runCli(['update', '--target', target], io), 0);
  assert.match(io.output.stdout, /Runtimes: claude,copilot/);
  assert.match(io.output.stdout, /Model profiles: claude=calidad,copilot=costo/);

  const doctor = await runDoctor({ targetPath: target });
  assert.deepEqual(doctor.runtimes, ['claude', 'copilot']);
  assert.equal(doctor.ok, true);
});

// T02: equilibrado keeps Grande for planning and final QA and moves the
// writers and the test/contract roles to Mediano. Never Liviano.
const equilibradoMediano = ['turbo-backend', 'pixel-ninja', 'testinator-5000', 'guardia-contrato'];
const equilibradoGrande = ['arquitecta-fases', 'qa-relampago'];

test('catalog defines the equilibrado profile between calidad and costo', async () => {
  const catalog = await readCatalog();
  const { calidad, equilibrado } = catalog.modelProfiles.profiles;
  assert.equal(equilibrado.billing, 'subscription');
  assert.deepEqual(equilibrado.allowedTiers, ['Mediano', 'Grande']);
  assert.deepEqual(Object.keys(equilibrado.agentTiers).sort(), catalog.agents.map((agent) => agent.slug).sort());
  for (const slug of equilibradoMediano) assert.equal(equilibrado.agentTiers[slug], 'Mediano', slug);
  for (const slug of equilibradoGrande) assert.equal(equilibrado.agentTiers[slug], 'Grande', slug);
  for (const [slug, tier] of Object.entries(equilibrado.agentTiers)) {
    assert.ok(equilibrado.allowedTiers.includes(tier), `${slug} uses an allowed tier`);
    if (![...equilibradoMediano, ...equilibradoGrande].includes(slug)) {
      assert.equal(tier, calidad.agentTiers[slug], `${slug} keeps its calidad tier`);
    }
  }
});

test('update --profile claude=equilibrado renders sonnet writers and opus planning/QA, and update keeps it', async () => {
  const { runCli } = await import('../src/cli.mjs');
  const { createMemoryIo } = await import('./helpers.mjs');
  const target = await makeTempRepo();
  await applyInstallPlan(await buildInstallPlan({ targetPath: target, runtime: 'claude' }));
  assert.match(await readTarget(target, '.claude/agents/turbo-backend.md'), /^model: opus$/m, 'existing install starts on calidad');

  const io = createMemoryIo();
  assert.equal(await runCli(['update', '--target', target, '--profile', 'claude=equilibrado', '--apply', '--yes'], io), 0);
  for (const slug of equilibradoMediano) {
    assert.match(await readTarget(target, `.claude/agents/${slug}.md`), /^model: sonnet$/m, slug);
  }
  for (const slug of equilibradoGrande) {
    assert.match(await readTarget(target, `.claude/agents/${slug}.md`), /^model: opus$/m, slug);
  }
  assert.match(await readTarget(target, '.claude/agents/sherlock-estructura.md'), /^model: sonnet$/m, 'never haiku');
  assert.match(await readTarget(target, '.claude/agents/turbo-backend.md'), /Model profile: equilibrado · tier: Mediano\./);
  let state = JSON.parse(await readTarget(target, installStateRelativePath));
  assert.deepEqual(state.modelProfiles, { claude: 'equilibrado' });

  const keep = await buildUpdatePlan({ targetPath: target });
  assert.deepEqual(keep.modelProfiles, { claude: 'equilibrado' });
  for (const slug of [...equilibradoMediano, ...equilibradoGrande]) {
    assert.equal(keep.operations.find((item) => item.relativePath === `.claude/agents/${slug}.md`).operation, 'unchanged', slug);
  }
  const keepIo = createMemoryIo();
  assert.equal(await runCli(['update', '--target', target, '--apply', '--yes'], keepIo), 0);
  assert.match(keepIo.output.stdout, /Model profiles: claude=equilibrado/);
  state = JSON.parse(await readTarget(target, installStateRelativePath));
  assert.deepEqual(state.modelProfiles, { claude: 'equilibrado' });
  assert.match(await readTarget(target, '.claude/agents/turbo-backend.md'), /^model: sonnet$/m);

  const doctor = await runDoctor({ targetPath: target });
  assert.equal(doctor.ok, true);
  assert.deepEqual(doctor.modelProfiles, { claude: 'equilibrado' });
});

test('criticalConcerns still escalate equilibrado Mediano roles to Grande', async () => {
  const catalog = await loadDelegateCatalog();
  const routing = catalog.copilotModelRouting;
  const slice = (overrides = {}) => ({
    objective: 'Implement the owned backend slice',
    workKind: 'implementation',
    risk: 'medium',
    ambiguity: 'low',
    contextCompleteness: 'complete',
    bounded: true,
    ...overrides
  });
  for (const slug of equilibradoMediano) {
    const agentDefaultTier = agentTierFor(catalog, 'equilibrado', slug);
    assert.equal(agentDefaultTier, 'Mediano', slug);
    assert.equal(decideContextualTier({ routing, agentDefaultTier, taskContext: slice() }).tier, 'Mediano', `${slug} without concerns`);
    for (const concern of routing.contextPolicy.criticalConcerns) {
      const decision = decideContextualTier({ routing, agentDefaultTier, taskContext: slice({ criticalConcerns: [concern] }) });
      assert.equal(decision.tier, 'Grande', `${slug} with ${concern}`);
      assert.equal(decision.posture, 'critical');
    }
  }
});

// The generated Claude Code agent pins the profile tier, so the escalation has
// to happen at launch time: the N3 runtime-parity rule and the routing policy
// must tell the orchestrator to pass `model: opus` for a critical concern.
test('Claude Code escalates criticalConcerns at launch time for roles below Grande', async () => {
  for (const base of ['', 'templates/repo-overlay-fhh-ia-ecosystem-full/']) {
    const levelN3 = await fs.readFile(path.join(root, base, '.agents/skills/02-implement/implement-change/reference/level-n3.md'), 'utf8');
    const claudeRule = levelN3.split('\n- **').find((item) => item.startsWith('Claude Code:**'));
    assert.ok(claudeRule, `${base}level-n3.md has a Claude Code launch rule`);
    assert.match(claudeRule, /`criticalConcern`/);
    assert.match(claudeRule, /pass `model: opus` in the launch call/);

    const policy = await fs.readFile(path.join(root, base, '.agents/model-routing/README.md'), 'utf8');
    const section = policy.split('### Claude Code critical-concern escalation')[1]?.split('\n## ')[0];
    assert.ok(section, `${base}model-routing README has the Claude Code escalation section`);
    assert.match(section, /launches it with `model: opus`/);
    assert.match(section, /`requested_model: opus`/);
    assert.match(section, /`equilibrado` and `costo`/);
  }

  const catalog = await loadDelegateCatalog();
  assert.equal(catalog.runtimeCapabilities.claude.pinSubagentModel, true, 'the rule relies on per-call model pinning');
  assert.equal(catalog.modelProfiles.runtimeTierSettings.claude.Grande, 'opus', 'Grande maps to the model the rule passes');
});

// P2-S2: project delegates. The new exports are read through the module
// namespace so each test fails on its own when one is missing.
const profilesModule = await import('../src/model-profiles.mjs');
const projectMarker = 'Generated by workflow-kit from .agents/project/index.md. Do not edit.';
const projectSkillPath = '.agents/project/skills/billing-rules/SKILL.md';

function delegateRow(overrides = {}) {
  return { line: 3, slug: 'billing-reviewer', skill: 'billing-rules', useWhen: 'A slice touches invoice totals.', writes: 'No', tier: 'Liviano', skillPath: projectSkillPath, ...overrides };
}

function projectAgent(overrides = {}) {
  return profilesModule.projectDelegateAgent(delegateRow(overrides), projectSkillPath);
}

test('effectiveTier keeps an allowed tier and raises a disallowed one to the next allowed tier, for every profile and tier', async () => {
  const catalog = await loadDelegateCatalog();
  const { effectiveTier, modelTiers } = profilesModule;
  const expected = {
    calidad: { Liviano: 'Mediano', Mediano: 'Mediano', Grande: 'Grande' },
    equilibrado: { Liviano: 'Mediano', Mediano: 'Mediano', Grande: 'Grande' },
    costo: { Liviano: 'Liviano', Mediano: 'Mediano', Grande: 'Grande' }
  };
  assert.deepEqual(Object.keys(expected), Object.keys(catalog.modelProfiles.profiles), 'one row per catalog profile');
  for (const [profile, byTier] of Object.entries(expected)) {
    const allowed = catalog.modelProfiles.profiles[profile].allowedTiers;
    for (const declared of modelTiers) {
      const tier = effectiveTier(catalog, profile, declared);
      assert.equal(tier, byTier[declared], `${declared} in ${profile}`);
      assert.ok(allowed.includes(tier), `${profile} allows ${tier}`);
      assert.ok(modelTiers.indexOf(tier) >= modelTiers.indexOf(declared), `${tier} is not below ${declared}`);
    }
  }
  assert.throws(() => effectiveTier(catalog, 'premium', 'Mediano'), /^Error: No premium profile defined\.$/);
  assert.throws(() => effectiveTier(catalog, 'calidad', 'Enorme'), /^Error: No calidad tier at or above Enorme\.$/);
  const narrowed = structuredClone(catalog);
  narrowed.modelProfiles.profiles.calidad.allowedTiers = ['Mediano'];
  assert.throws(() => effectiveTier(narrowed, 'calidad', 'Grande'), /^Error: No calidad tier at or above Grande\.$/);
});

test('projectDelegateAgent builds the agent the renderers accept from a valid Delegates row', () => {
  assert.equal(profilesModule.projectGeneratedMarker, projectMarker);
  assert.deepEqual(projectAgent({ writes: 'Yes', tier: 'Grande' }), {
    slug: 'billing-reviewer',
    alias: 'billing-reviewer',
    description: 'A slice touches invoice totals.',
    writable: true,
    shared_skill_path: projectSkillPath,
    tier: 'Grande',
    marker: projectMarker,
    project: true
  });
  assert.equal(projectAgent({ writes: 'No' }).writable, false);
  assert.equal(projectAgent({ useWhen: '  Totals \\| taxes   use "net"\tvalues  ' }).description, "Totals | taxes use 'net' values");
});

test('a Tier Liviano project delegate renders the Mediano model on calidad and the Liviano model on costo (AC-10)', async () => {
  const catalog = await loadDelegateCatalog();
  const { claude, codex } = catalog.modelProfiles.runtimeTierSettings;
  const agent = projectAgent({ tier: 'Liviano' });

  const claudeCalidad = profilesModule.renderClaudeAgent(agent, catalog, 'calidad');
  const claudeCosto = profilesModule.renderClaudeAgent(agent, catalog, 'costo');
  assert.equal(modelSettingLineOf('claude', claudeCalidad), `model: ${claude.Mediano}`);
  assert.equal(modelSettingLineOf('claude', claudeCosto), `model: ${claude.Liviano}`);
  assert.match(claudeCalidad, /^model: sonnet$/m);
  assert.match(claudeCosto, /^model: haiku$/m);
  assert.match(claudeCalidad, /Model profile: calidad · tier: Mediano\./);
  assert.match(claudeCosto, /Model profile: costo · tier: Liviano\./);

  assert.match(profilesModule.renderCodexAgent(agent, catalog, 'calidad'), new RegExp(`^model_reasoning_effort = "${codex.Mediano.model_reasoning_effort}"$`, 'm'));
  assert.match(profilesModule.renderCodexAgent(agent, catalog, 'costo'), new RegExp(`^model_reasoning_effort = "${codex.Liviano.model_reasoning_effort}"$`, 'm'));
  assert.match(profilesModule.renderCodexAgent(agent, catalog, 'calidad'), /^model_reasoning_effort = "medium"$/m);
  assert.match(profilesModule.renderCodexAgent(agent, catalog, 'costo'), /^model_reasoning_effort = "low"$/m);

  const tiers = catalog.copilotModelRouting.tiers;
  assert.match(profilesModule.renderCopilotAgent(agent, catalog, 'calidad'), new RegExp(`^model: ${escapeRegExp(JSON.stringify(tiers.Mediano))}$`, 'm'));
  assert.match(profilesModule.renderCopilotAgent(agent, catalog, 'costo'), new RegExp(`^model: ${escapeRegExp(JSON.stringify(tiers.Liviano))}$`, 'm'));
});

test('a project delegate adapter carries the overlay marker, its project skill, the delegate contract, and its slug as the name in every runtime', async () => {
  const catalog = await loadDelegateCatalog();
  const agent = projectAgent();
  for (const content of [
    profilesModule.renderClaudeAgent(agent, catalog),
    profilesModule.renderCodexAgent(agent, catalog),
    profilesModule.renderCopilotAgent(agent, catalog)
  ]) {
    assert.ok(content.includes(projectMarker), 'overlay marker');
    assert.ok(!content.includes(profilesModule.generatedMarker), 'no kit sync marker');
    assert.ok(content.includes(projectSkillPath), 'project skill path');
    assert.ok(content.includes('.agents/delegation/delegate-contract.md'), 'delegate contract');
    assert.ok(content.includes(catalog.delegateContractSummary), 'contract summary');
    assert.ok(content.includes('Change it with `workflow-kit update --profile'), 'repo profile line');
  }
  assert.match(profilesModule.renderClaudeAgent(agent, catalog), /^name: "billing-reviewer"$/m);
  assert.match(profilesModule.renderCodexAgent(agent, catalog), /^name = "billing-reviewer"$/m);
  const copilot = profilesModule.renderCopilotAgent(agent, catalog);
  assert.match(copilot, /^name: "billing-reviewer"$/m);
  assert.ok(copilot.includes("Copilot invocation identity: this agent's registered Copilot name is `billing-reviewer`, the same slug it has in every runtime (a project delegate has no alias)."));
  assert.ok(!copilot.includes('belongs to a different runtime'), 'no Claude-slug paragraph');
});

test('Writes Yes and No set the tools, sandbox, and edit rule of a project delegate in every runtime', async () => {
  const catalog = await loadDelegateCatalog();
  const writer = projectAgent({ writes: 'Yes' });
  const reader = projectAgent({ writes: 'No' });
  const cases = [
    [profilesModule.renderClaudeAgent, /^tools: Read, Edit, Write, Grep, Glob, Bash$/m, /^tools: Read, Grep, Glob, Bash$/m],
    [profilesModule.renderCopilotAgent, /^tools: \["read", "search", "edit", "execute"\]$/m, /^tools: \["read", "search", "execute"\]$/m],
    [profilesModule.renderCodexAgent, /^sandbox_mode = "workspace-write"$/m, /^sandbox_mode = "read-only"$/m]
  ];
  for (const [render, writes, reads] of cases) {
    const writerContent = render(writer, catalog);
    const readerContent = render(reader, catalog);
    assert.match(writerContent, writes);
    assert.match(readerContent, reads);
    assert.ok(writerContent.includes('Edit only explicitly owned files.'));
    assert.ok(readerContent.includes('Do not edit files.'));
  }
});

test('a Use when text with double quotes, backslashes, and escaped pipes stays a valid quoted description in every runtime', async () => {
  const catalog = await loadDelegateCatalog();
  const agent = projectAgent({ useWhen: 'Parse "C:\\temp" paths \\| or a\\b' });
  const expected = "Parse 'C:\\temp' paths | or a\\b";
  assert.equal(agent.description, expected);
  const lines = [
    profilesModule.renderClaudeAgent(agent, catalog).match(/^description: (.*)$/m)?.[1],
    profilesModule.renderCopilotAgent(agent, catalog).match(/^description: (.*)$/m)?.[1],
    profilesModule.renderCodexAgent(agent, catalog).match(/^description = (.*)$/m)?.[1]
  ];
  for (const quoted of lines) {
    assert.equal(quoted, '"Parse \'C:\\\\temp\' paths | or a\\\\b"');
    assert.equal(JSON.parse(quoted), expected, 'double-quoted escapes decode to the text');
  }
});

// The YAML front matter of a Claude or Copilot adapter, parsed (yaml is a dev
// dependency of the repo). Codex TOML has no parser in the repo, so its lines
// are compared as exact text.
function frontMatterOf(content, options) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(content);
  assert.ok(match, 'the adapter starts with a front matter block');
  return parseYaml(match[1], { strict: true, prettyErrors: true, ...options });
}

test('a project delegate slug that YAML reads as another type (true, null, 123, 1e3, a date) stays the string name in the Claude and Copilot front matter', async () => {
  const catalog = await loadDelegateCatalog();
  for (const slug of ['true', 'null', '123', '1e3', '2026-12-10', 'yes', 'billing-reviewer']) {
    const agent = projectAgent({ slug });
    for (const render of [profilesModule.renderClaudeAgent, profilesModule.renderCopilotAgent]) {
      const content = render(agent, catalog);
      assert.match(content, new RegExp(`^name: "${escapeRegExp(slug)}"$`, 'm'), slug);
      for (const version of ['1.2', '1.1']) assert.equal(frontMatterOf(content, { version }).name, slug, `${slug} in YAML ${version}`);
    }
    assert.match(profilesModule.renderCodexAgent(agent, catalog), new RegExp(`^name = "${escapeRegExp(slug)}"$`, 'm'), slug);
  }
});

test('row values with control characters, double quotes, and backslashes keep the front matter and the TOML strings of a project delegate valid', async () => {
  const catalog = await loadDelegateCatalog();
  const oddSkillPath = '.agents/project/skills/odd"name\\x\x01/SKILL.md';
  const agent = profilesModule.projectDelegateAgent(delegateRow({ useWhen: '\x01Import\x00a\x7f"file"\x1b with C:\\x\x0b\x0c end\x1f', skillPath: oddSkillPath }), oddSkillPath);
  const description = "Import a 'file' with C:\\x end";
  assert.equal(agent.description, description, 'every control character collapses to one space with the spaces around it');

  for (const render of [profilesModule.renderClaudeAgent, profilesModule.renderCopilotAgent]) {
    const content = render(agent, catalog);
    const frontMatter = frontMatterOf(content);
    assert.equal(frontMatter.name, 'billing-reviewer');
    assert.equal(frontMatter.description, description);
    assert.ok(content.includes(`\`${oddSkillPath}\``), 'the skill path sits in the Markdown body, after the front matter, as written');
    assert.ok(!/[\x00-\x08\x0b-\x1f\x7f]/.test(content.split('\n---\n')[0]), 'no control character in the front matter');
  }

  const codex = profilesModule.renderCodexAgent(agent, catalog);
  assert.match(codex, /^description = "Import a 'file' with C:\\\\x end"$/m);
  assert.ok(codex.includes('read and follow .agents/project/skills/odd\\"name\\\\x\\u0001/SKILL.md and .agents/delegation/delegate-contract.md.'), 'the skill path is escaped inside the developer_instructions string');
  assert.ok(!/[\x00-\x08\x0b-\x1f\x7f]/.test(codex), 'no raw control character in the TOML file');
  const instructions = /^developer_instructions = """\n([\s\S]*)\n"""\n$/m.exec(codex)?.[1];
  assert.ok(instructions !== undefined, 'one developer_instructions string');
  assert.ok(!/(?<!\\)"""/.test(instructions), 'nothing ends the multi-line string early');
});

test('the plugin variant of a project delegate names the kit root and keeps the overlay marker and the repo profile line', async () => {
  const catalog = await loadDelegateCatalog();
  const agent = projectAgent();
  for (const render of [profilesModule.renderClaudeAgent, profilesModule.renderCopilotAgent]) {
    const content = render(agent, catalog, undefined, 'fhh');
    assert.match(content, /Kit location: this kit runs as the plugin `fhh`\./);
    assert.ok(content.includes(projectMarker), 'overlay marker');
    assert.ok(!content.includes(profilesModule.pluginGeneratedMarker), 'no plugin build marker');
    assert.ok(content.includes('Change it with `workflow-kit update --profile'), 'repo profile line');
    assert.ok(!content.includes('The plugin ships the default profile'), 'not the plugin profile line');
  }
});

test('the plugin variant of a project delegate reads only the delegate contract under the kit root and its project skill in the repository', async () => {
  const catalog = await loadDelegateCatalog();
  const agent = projectAgent();
  for (const render of [profilesModule.renderClaudeAgent, profilesModule.renderCopilotAgent]) {
    const content = render(agent, catalog, undefined, 'fhh');
    assert.ok(content.includes('Read `.agents/delegation/delegate-contract.md` above under that kit root; the skill above is a project skill and is read in the repository.'), 'project reading rule');
    assert.ok(!content.includes('Read the skill and `.agents/delegation/delegate-contract.md` above under that kit root.'), 'no kit-root rule for the skill');
  }
});

test('adapter paths come from one source: delegateAdapterPath, delegateAdapterOf, and renderDelegateAgent agree with the renderers', async () => {
  const catalog = await loadDelegateCatalog();
  const { delegateAdapterPath, delegateAdapterOf, renderDelegateAgent, profiledRuntimes } = profilesModule;
  assert.equal(delegateAdapterPath('claude', 'billing-reviewer'), '.claude/agents/billing-reviewer.md');
  assert.equal(delegateAdapterPath('codex', 'billing-reviewer'), '.codex/agents/billing-reviewer.toml');
  assert.equal(delegateAdapterPath('copilot', 'billing-reviewer'), '.github/agents/billing-reviewer.agent.md');
  assert.throws(() => delegateAdapterPath('antigravity', 'billing-reviewer'), /antigravity/);
  for (const runtime of profiledRuntimes) {
    assert.deepEqual(delegateAdapterOf(delegateAdapterPath(runtime, 'billing-reviewer')), { runtime, slug: 'billing-reviewer' });
  }
  assert.deepEqual(delegateAdapterOf(['.claude', 'agents', 'x.md'].join(path.sep)), { runtime: 'claude', slug: 'x' });
  for (const other of ['.claude/agents/notes.txt', '.claude/skills/x/SKILL.md', 'docs/x.md', '.github/agents/Upper.agent.md']) {
    assert.equal(delegateAdapterOf(other), null, other);
  }

  const agent = projectAgent();
  const renderers = { claude: profilesModule.renderClaudeAgent, codex: profilesModule.renderCodexAgent, copilot: profilesModule.renderCopilotAgent };
  for (const runtime of profiledRuntimes) {
    assert.equal(renderDelegateAgent(runtime, agent, catalog, 'costo'), renderers[runtime](agent, catalog, 'costo'), runtime);
  }
  assert.equal(renderDelegateAgent('claude', agent, catalog, 'calidad', 'fhh'), profilesModule.renderClaudeAgent(agent, catalog, 'calidad', 'fhh'));
  assert.equal(renderDelegateAgent('copilot', agent, catalog, 'calidad', 'fhh'), profilesModule.renderCopilotAgent(agent, catalog, 'calidad', 'fhh'));
});

test('behavior pin: every catalog agent renders byte for byte like its file under templates/runtime-adapters', async () => {
  const catalog = await loadDelegateCatalog();
  const folders = { claude: '.claude/agents', codex: '.codex/agents', copilot: '.github/agents' };
  let count = 0;
  for (const [runtime, folder] of Object.entries(folders)) {
    const directory = path.join(root, 'templates/runtime-adapters', runtime, folder);
    for (const name of (await fs.readdir(directory)).sort()) {
      const relativePath = `${folder}/${name}`;
      const rendered = profilesModule.renderDelegateAdapterForPath(relativePath, catalog);
      assert.ok(rendered, `${relativePath} is a generated delegate adapter`);
      assert.equal(rendered.runtime, runtime);
      assert.equal(rendered.content, await fs.readFile(path.join(directory, name), 'utf8'), relativePath);
      count += 1;
    }
  }
  assert.equal(count, catalog.agents.length * Object.keys(folders).length);
});

function modelSettingLineOf(runtime, content) {
  return profilesModule.modelSettingLine(runtime, content);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
