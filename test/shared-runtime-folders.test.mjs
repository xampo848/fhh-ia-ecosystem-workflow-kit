// Shared runtime folders (PRD shared-runtime-folders 2.2): the project's own
// files in the six folders the kit shares with each runtime. Phase 1 pins
// the current behavior: installs come from the real CLI in temporary
// repositories, and the `claude` binary is always an executor double.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import packageJson from '../package.json' with { type: 'json' };
import { applyInstallPlan } from '../src/apply.mjs';
import { runCli } from '../src/cli.mjs';
import { runDoctor } from '../src/doctor.mjs';
import { buildInstallPlan, buildUpdatePlan, installStateRelativePath } from '../src/planner.mjs';
import { buildRollbackPlan } from '../src/rollback.mjs';
import { createMemoryIo, hashTree, makeTempRepo } from './helpers.mjs';

const pluginId = 'fhh@fhh-ia-ecosystem';
// One own file per shared folder. The .github/instructions name avoids
// quality-gate, backend and frontend: those paths are the kit's instruction
// migration, not project files.
const ownFiles = {
  '.claude/agents/our-reviewer.md': '---\nname: our-reviewer\n---\nOur reviewer.\n',
  '.claude/rules/our-rule.md': '---\npaths:\n  - "src/**"\n---\nOur rule.\n',
  '.claude/skills/our-skill/SKILL.md': '---\nname: our-skill\n---\nOur skill.\n',
  '.github/agents/our-reviewer.agent.md': '---\nname: our-reviewer\n---\nOur reviewer.\n',
  '.github/instructions/our-rules.instructions.md': '---\napplyTo: "**"\n---\nOur rules.\n',
  '.codex/agents/our-reviewer.toml': 'name = "our-reviewer"\ninstructions = "Our reviewer."\n'
};
const ownPaths = Object.keys(ownFiles);
const ownNames = ['our-reviewer', 'our-skill', 'our-rule'];
const backupSuffix = /\.workflow-kit-backup-\d{8}T\d{6}Z$/;

const read = (target, relativePath) => fs.readFile(path.join(target, relativePath), 'utf8');
async function write(target, relativePath, content) {
  const file = path.join(target, relativePath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
}
async function cli(args) {
  const io = createMemoryIo();
  const code = await runCli(args, io);
  return { code, ...io.output };
}
async function writeOwnFiles(target) {
  for (const [relativePath, content] of Object.entries(ownFiles)) await write(target, relativePath, content);
}
const ownHashes = async (target) => {
  const tree = await hashTree(target);
  return Object.fromEntries(ownPaths.map((relativePath) => [relativePath, tree[relativePath]]));
};
const stateFiles = async (target) => {
  try {
    return JSON.parse(await read(target, installStateRelativePath)).files ?? {};
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
};
const backupsOf = (tree, relativePath) => Object.keys(tree).filter((key) => key.startsWith(`${relativePath}.workflow-kit-backup-`) && backupSuffix.test(key));
// Doctor in plugin mode lists the installed Claude plugins; this double
// answers that this CLI's version is installed.
const listsCurrentPlugin = async () => ({ code: 0, stdout: JSON.stringify([{ id: pluginId, version: packageJson.version, enabled: true }]) });

// AC-2 (PRD 2.2, UC-1): every command that writes leaves the own files byte
// for byte, never names them in its plan, and never records them. Codex has
// no plugin mode, so the mode switches run on a claude,copilot install.
test('AC-2: own files in the six shared folders survive init, update, the mode switches and rollback untouched, unplanned and unrecorded', async () => {
  const sequences = [
    {
      runtime: 'claude,copilot,codex',
      steps: [
        { args: ['init', '--runtime', 'claude,copilot,codex'], plan: (targetPath) => buildInstallPlan({ targetPath, runtime: 'claude,copilot,codex' }) },
        { args: ['update'], plan: (targetPath) => buildUpdatePlan({ targetPath }) },
        { args: ['rollback'], plan: (targetPath) => buildRollbackPlan({ targetPath }) }
      ]
    },
    {
      runtime: 'claude,copilot',
      steps: [
        { args: ['init', '--runtime', 'claude,copilot'], plan: (targetPath) => buildInstallPlan({ targetPath, runtime: 'claude,copilot' }) },
        { args: ['update', '--mode', 'plugin'], plan: (targetPath) => buildUpdatePlan({ targetPath, mode: 'plugin' }) },
        { args: ['update', '--mode', 'repo'], plan: (targetPath) => buildUpdatePlan({ targetPath, mode: 'repo' }) },
        { args: ['rollback'], plan: (targetPath) => buildRollbackPlan({ targetPath }) }
      ]
    }
  ];
  for (const { runtime, steps } of sequences) {
    const target = await makeTempRepo();
    await writeOwnFiles(target);
    const before = await ownHashes(target);
    for (const { args, plan } of steps) {
      const label = `${runtime}: ${args.join(' ')}`;
      const operations = JSON.stringify((await plan(target)).operations);
      for (const relativePath of ownPaths) assert.ok(!operations.includes(relativePath), `${label}: the plan names ${relativePath}`);
      const run = await cli([args[0], '--target', target, ...args.slice(1), '--apply', '--yes']);
      assert.equal(run.code, 0, `${label}: ${run.stderr}`);
      for (const name of ownNames) assert.ok(!run.stdout.includes(name), `${label}: the output names ${name}`);
      assert.deepEqual(await ownHashes(target), before, `${label}: every own file is byte for byte the same`);
      const recorded = Object.keys(await stateFiles(target));
      for (const relativePath of ownPaths) assert.ok(!recorded.includes(relativePath), `${label}: install-state records ${relativePath}`);
    }
  }
});

// AC-3 (PRD 2.2, decision 5): doctor stays silent about own files, with no
// install, on a repo-mode install and on a plugin-mode install.
test('AC-3: doctor names no own file of a shared folder without an install, in repo mode or in plugin mode', async () => {
  const installs = [
    { label: 'no install', args: null },
    { label: 'repo mode', args: ['--runtime', 'claude,copilot,codex'] },
    { label: 'plugin mode', args: ['--mode', 'plugin', '--runtime', 'claude,copilot'] }
  ];
  for (const { label, args } of installs) {
    const target = await makeTempRepo();
    if (args) {
      const init = await cli(['init', '--target', target, ...args, '--apply', '--yes']);
      assert.equal(init.code, 0, `${label}: ${init.stderr}`);
    }
    await writeOwnFiles(target);
    const result = await runDoctor({ targetPath: target, commandExecutor: listsCurrentPlugin });
    const named = result.diagnostics.filter((item) => ownNames.some((name) => `${item.path ?? ''} ${item.message ?? ''}`.includes(name)));
    assert.deepEqual(named, [], `${label}: ${JSON.stringify(named, null, 2)}`);
  }
});

// AC-4a (PRD 2.2, edge case Límites): an unrecorded own file on a kit path is
// overwritten by init, which shows it in the plan and keeps it in a backup.
test('AC-4a: init overwrites an own file on a kit path with a backup that keeps the own content', async () => {
  const target = await makeTempRepo();
  const relativePath = '.claude/agents/turbo-backend.md';
  const own = '---\nname: turbo-backend\n---\nOur own turbo backend.\n';
  await write(target, relativePath, own);
  const planned = (await buildInstallPlan({ targetPath: target, runtime: 'claude' })).operations.find((item) => item.relativePath === relativePath);
  assert.equal(planned?.operation, 'overwrite_with_backup', JSON.stringify(planned));
  const init = await cli(['init', '--target', target, '--runtime', 'claude', '--apply', '--yes']);
  assert.equal(init.code, 0, init.stderr);
  assert.notEqual(await read(target, relativePath), own);
  const backups = backupsOf(await hashTree(target), relativePath);
  assert.equal(backups.length, 1, JSON.stringify(backups));
  assert.equal(await read(target, backups[0]), own);
});

// AC-4b (PRD 2.2, edge case Límites): update leaves pending an own file on a
// path the kit adds, and does not touch it.
test('AC-4b: update that adds a runtime leaves an own file on a new kit path as skip_modified (unrecorded_kit_file), untouched', async () => {
  const target = await makeTempRepo();
  const init = await cli(['init', '--target', target, '--runtime', 'claude', '--apply', '--yes']);
  assert.equal(init.code, 0, init.stderr);
  const relativePath = '.github/agents/turbo-backend.agent.md';
  await write(target, relativePath, '---\nname: turbo-backend\n---\nOur own turbo backend.\n');
  const before = (await hashTree(target))[relativePath];
  const planned = (await buildUpdatePlan({ targetPath: target, runtime: 'claude,copilot' })).operations.find((item) => item.relativePath === relativePath);
  assert.equal(planned?.operation, 'skip_modified', JSON.stringify(planned));
  assert.equal(planned.reason, 'unrecorded_kit_file');
  const update = await cli(['update', '--target', target, '--runtime', 'claude,copilot', '--apply', '--yes']);
  assert.equal(update.code, 0, update.stderr);
  const after = await hashTree(target);
  assert.equal(after[relativePath], before);
  assert.deepEqual(backupsOf(after, relativePath), []);
});

// AC-8 (PRD 2.11, edge case Concurrencia/orden): an own file that appears on
// a path the plan creates, after planning and before the write, is not lost.
test('AC-8: apply keeps an own file that appeared after the plan on a path the plan creates, at the path or in a backup beside it', async () => {
  const target = await makeTempRepo();
  const relativePath = '.claude/agents/turbo-backend.md';
  const plan = await buildInstallPlan({ targetPath: target, runtime: 'claude' });
  assert.equal(plan.operations.find((item) => item.relativePath === relativePath)?.operation, 'create');
  const own = '---\nname: turbo-backend\n---\nOur own turbo backend, written after the plan.\n';
  await write(target, relativePath, own);
  await applyInstallPlan(plan);
  const tree = await hashTree(target);
  const copies = [relativePath, ...backupsOf(tree, relativePath)].filter((key) => tree[key] !== undefined);
  const contents = await Promise.all(copies.map((key) => read(target, key)));
  assert.ok(contents.includes(own), `the own content is in none of ${JSON.stringify(copies)}`);
});

// Edge case Errores (PRD 2.9): a shared folder that is a symbolic link to a
// folder outside the target. The current path guard (src/fs-safety.mjs)
// writes nothing outside the target.
test('Errors edge case: a shared folder that is a symbolic link outside the target gets nothing written through it', async () => {
  const target = await makeTempRepo();
  const outside = await makeTempRepo('workflow-kit-outside-');
  await write(outside, 'our-reviewer.md', '---\nname: our-reviewer\n---\nOur reviewer.\n');
  await fs.mkdir(path.join(target, '.claude'), { recursive: true });
  await fs.symlink(outside, path.join(target, '.claude', 'agents'), 'dir');
  const outsideBefore = await hashTree(outside);
  const init = await cli(['init', '--target', target, '--runtime', 'claude', '--apply', '--yes']);
  assert.notEqual(init.code, 0, init.stdout);
  assert.deepEqual(await hashTree(outside), outsideBefore, 'the folder outside the target is byte for byte the same');
  assert.ok((await fs.lstat(path.join(target, '.claude', 'agents'))).isSymbolicLink());
});
