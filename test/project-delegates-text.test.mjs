// PRD shared-runtime-folders AC-15 (UC-6): the kit texts tell the orchestrator
// how to use a project delegate (a Delegates row of the project index), the
// contract describes the table, the matrix and the instructions point to the
// rules, add-project-pattern has the delegate variant, and the router evals
// carry L31 and L32. Every kit text is checked in the source tree and in its
// template mirror. The behavior these texts describe is pinned by the planner,
// doctor and project-catalog tests; these assertions pin the words.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { delegatesColumns } from '../src/project-catalog.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const overlay = 'templates/repo-overlay-fhh-ia-ecosystem-full';
const read = (file) => fs.readFile(path.join(root, file), 'utf8');
const bothCopies = (file) => [file, `${overlay}/${file}`];
// Prose wraps freely: phrases are matched with every run of whitespace as one space.
const flat = (text) => text.replace(/\s+/g, ' ');
const section = (text, heading) => {
  const start = text.indexOf(`\n${heading}\n`);
  if (start < 0) return '';
  const next = text.indexOf('\n## ', start + heading.length + 2);
  return text.slice(start, next < 0 ? undefined : next);
};
const evalRow = (text, id) => text.split('\n').find((line) => line.startsWith(`| ${id} |`)) ?? '';

const projectOverlay = '.agents/skills/00-router/workflow-router/reference/project-overlay.md';
const instructions = '.agents/instructions.md';
const matrix = '.agents/skills/02-implement/implement-prd/reference/delegate-skill-matrix.md';
const kitBoundary = '.agents/kit-boundary.md';
const addProjectPattern = '.agents/skills/06-patterns/authoring/add-project-pattern/SKILL.md';
const routerEvals = '.agents/skills/00-router/workflow-router/reference/router-evals.md';

test('(a) project-overlay.md has a Project delegates section with the six rules of PRD 2.4, and the trace names the delegate', async () => {
  for (const file of bothCopies(projectOverlay)) {
    const text = await read(file);
    const rules = flat(section(text, '## Project delegates'));
    assert.ok(rules.length > 0, `${file}: the section "## Project delegates" is missing`);
    for (const phrase of ['workflow-kit update', 'Pattern', 'Use when', 'project delegate <slug>', 'role skill', 'Writes', 'never replaces a kit role', 'runbook', 'inline', 'delegate-skill-matrix.md', 'project/delegate-invalid']) {
      assert.ok(rules.includes(phrase), `${file}: "Project delegates" must say ${phrase}`);
    }
    assert.ok(flat(section(text, '## Trace')).includes('project: delegate <slug>'), `${file}: the trace must name a project delegate`);
  }
});

test('(b) instructions.md lets a project delegate take a slice next to the kit roles and points to project-overlay.md', async () => {
  for (const file of bothCopies(instructions)) {
    const text = await read(file);
    const bullet = text.split('\n').find((line) => line.includes('project delegate <slug>')) ?? '';
    assert.ok(bullet.length > 0, `${file}: no line names "project delegate <slug>"`);
    assert.match(bullet, /never instead of one/, file);
    assert.match(bullet, /reference\/project-overlay\.md/, file);
    assert.match(flat(section(text, '## Workflow extension requests')), /`Delegates` row/, `${file}: the add level must name the Delegates row`);
  }
});

test('(c) both delegate matrices say a project adds its own delegates through the Delegates table, and are equal', async () => {
  const [source, mirror] = await Promise.all(bothCopies(matrix).map(read));
  assert.equal(mirror, source, 'the two copies of the matrix differ');
  const paragraph = source.split('\n').find((line) => line.includes('`Delegates`')) ?? '';
  for (const phrase of ['.agents/project/index.md', 'workflow-kit update', 'Claude Code and GitHub Copilot', 'never replace', 'project-overlay.md']) {
    assert.ok(paragraph.includes(phrase), `the matrix paragraph on project delegates must say ${phrase}`);
  }
});

test('(d) kit-boundary.md describes the Delegates table with the columns the CLI reads, and pins the F-QA1-08 sentence', async () => {
  const header = `| ${delegatesColumns.join(' | ')} |`;
  for (const file of bothCopies(kitBoundary)) {
    const text = await read(file);
    assert.ok(text.includes(`## Delegates\n\n${header}\n`), `${file}: the catalog block needs "## Delegates" with ${header}`);
    // Pin of the text: the behavior is pinned by test/plugin-mode.test.mjs (F2, D15, D16).
    assert.ok(flat(text).includes('removes those keys (with a backup) only while they hold the kit\'s values, when plugin mode ends or a runtime leaves a plugin install'), `${file}: the F-QA1-08 sentence is missing`);
    assert.ok(text.split('\n').length - 1 <= 190, `${file}: at most 190 lines (Phase 3 needs the rest)`);
  }
});

test('(e) add-project-pattern has the delegate variant and adds the Delegates row', async () => {
  for (const file of bothCopies(addProjectPattern)) {
    const text = flat(await read(file));
    assert.ok(text.includes('**delegate**'), `${file}: the delegate variant is missing`);
    assert.ok(text.includes('`Delegates` table'), `${file}: the procedure must add the Delegates row`);
    assert.ok(text.includes('a runbook is never a delegate'), file);
  }
});

test('(f) router evals L31 and L32 exercise project delegates: assigned to a matching slice, never replacing a kit role', async () => {
  for (const file of bothCopies(routerEvals)) {
    const text = await read(file);
    const l31 = evalRow(text, 'L31');
    const l32 = evalRow(text, 'L32');
    assert.match(l31, /\| N2 \| implement-change/, `${file}: L31`);
    assert.ok(l31.includes('project delegate csv-importer') && l31.includes('role skill'), `${file}: L31 must name the project delegate and its role skill`);
    assert.match(l32, /\| N2 \| implement-change/, `${file}: L32`);
    assert.ok(l32.includes('project delegate') && l32.includes('never replaces a kit role') && l32.includes('qa-handoff-review'), `${file}: L32 must keep the kit QA role`);
    assert.ok(flat(text).includes('L31–L32 exercise project delegates'), `${file}: the notes must explain L31–L32`);
  }
});

test('(g) the docs explain project delegates and the generated adapter paths', async () => {
  const text = flat(await read('docs/extending-the-workflow.md'));
  for (const phrase of ['## Project delegates', '.claude/agents/<slug>.md', '.github/agents/<slug>.agent.md', '.codex/agents/<slug>.toml', 'make <skill-name> a project delegate']) {
    assert.ok(text.includes(phrase), `docs/extending-the-workflow.md must say ${phrase}`);
  }
});
