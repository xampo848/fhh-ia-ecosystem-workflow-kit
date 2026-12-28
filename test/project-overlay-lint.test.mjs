// Doctor lint of the project overlay (.agents/project/**): what a project
// wrote there and no agent would notice is broken. Every finding is a
// warning: an invalid or unregistered project skill, a layer file that is
// still the template, an Extensions row for a point the kit does not declare,
// and a line of routing.md or quality-gate.md that reads as relaxing a kit
// gate. Installs come from the real CLI in temporary repositories.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { runCli } from '../src/cli.mjs';
import { runDoctor } from '../src/doctor.mjs';
import { createMemoryIo, makeTempRepo } from './helpers.mjs';

const projectRoot = '.agents/project';
const indexPath = `${projectRoot}/index.md`;
const skillPath = `${projectRoot}/skills/result-wrapper/SKILL.md`;
const skillBody = '---\nname: result-wrapper\ndescription: Endpoints return Result<T>.\n---\n\n# Result wrapper\n';
const skillsHead = ['## Skills', '', '| Skill name | Class | Trigger | Physical path | Cost hint |', '| --- | --- | --- | --- | --- |'];
const skillRow = (name, skillClass, file) => `| \`${name}\` | ${skillClass} | When writing an endpoint | \`${file}\` | lean |`;
const extensionsHead = ['## Extensions', '', '| Kit skill | Extension file |', '| --- | --- |'];
const indexText = ({ skills = [], extensions = null } = {}) =>
  ['# Project index', '', ...skillsHead, ...skills, '', ...(extensions === null ? [] : [...extensionsHead, ...extensions, '']), ''].join('\n');

async function write(target, relativePath, content) {
  const file = path.join(target, relativePath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
}

async function install() {
  const target = await makeTempRepo('workflow-kit-overlay-lint-');
  const io = createMemoryIo();
  const code = await runCli(['init', '--target', target, '--runtime', 'claude', '--apply', '--yes'], io);
  assert.equal(code, 0, io.output.stderr);
  return target;
}

const findingsOf = (result, code) => result.diagnostics.filter((item) => item.code === code);
const lintCodes = ['project/skill-invalid', 'project/skill-unregistered', 'project/extension-undeclared', 'project/gate-weakening', 'project-instructions/not-initialized'];
const dump = (result) => JSON.stringify(result.diagnostics, null, 2);

test('a Skills row that breaks the catalog format is a project/skill-invalid warning that names its line and every reason', async () => {
  const target = await install();
  await write(target, indexPath, indexText({ skills: [
    skillRow('report-export', 'Pattern', `${projectRoot}/skills/report-export/SKILL.md`),
    skillRow('implement-change', 'Guide', 'docs/implement.md')
  ] }));

  const result = await runDoctor({ targetPath: target });

  const invalid = findingsOf(result, 'project/skill-invalid');
  assert.equal(invalid.length, 2, dump(result));
  for (const item of invalid) {
    assert.equal(item.path, indexPath);
    assert.equal(item.severity, 'warning');
  }
  const [missing, broken] = invalid.map((item) => item.message).sort((a, b) => a.localeCompare(b));
  assert.match(missing, /^Skills row on line 7: /);
  assert.match(missing, /points to missing \.agents\/project\/skills\/report-export\/SKILL\.md/);
  assert.match(broken, /^Skills row on line 8: /);
  assert.match(broken, /reuses a kit skill name/);
  assert.match(broken, /has class Guide/);
  assert.match(broken, /must live under \.agents\/project\/skills\//);
  assert.equal(result.ok, true, 'a warning never fails doctor');
});

test('a Skills table that cannot be read is one project/skill-invalid warning with the table problem', async () => {
  const target = await install();
  await write(target, indexPath, ['# Project index', '', ...skillsHead.slice(0, 3), skillRow('result-wrapper', 'Pattern', skillPath), ''].join('\n'));
  await write(target, skillPath, skillBody);

  const result = await runDoctor({ targetPath: target });

  const invalid = findingsOf(result, 'project/skill-invalid');
  assert.equal(invalid.length, 1, dump(result));
  assert.equal(invalid[0].path, indexPath);
  assert.match(invalid[0].message, /\.agents\/project\/index\.md /);
});

test('a SKILL.md under the project skills folder with no Skills row is project/skill-unregistered, with or without an index', async () => {
  const orphan = `${projectRoot}/skills/runbooks/promote-build/SKILL.md`;
  for (const withIndex of [true, false]) {
    const target = await install();
    await write(target, skillPath, skillBody);
    await write(target, orphan, skillBody);
    if (withIndex) await write(target, indexPath, indexText({ skills: [skillRow('result-wrapper', 'Pattern', skillPath)] }));

    const result = await runDoctor({ targetPath: target });

    const unregistered = findingsOf(result, 'project/skill-unregistered');
    assert.deepEqual(unregistered.map((item) => item.path), withIndex ? [orphan] : [skillPath, orphan].sort(), dump(result));
    for (const item of unregistered) {
      assert.equal(item.severity, 'warning');
      assert.match(item.message, /no row in the Skills table of \.agents\/project\/index\.md/);
    }
  }
});

test('a layer file that is still the template is project-instructions/not-initialized; a filled one, or one line saying the layer does not exist, is not', async () => {
  const target = await install();

  const fresh = await runDoctor({ targetPath: target });
  assert.deepEqual(findingsOf(fresh, 'project-instructions/not-initialized').map((item) => item.path), [`${projectRoot}/backend.md`, `${projectRoot}/frontend.md`], dump(fresh));
  for (const item of findingsOf(fresh, 'project-instructions/not-initialized')) assert.equal(item.severity, 'warning');

  await write(target, `${projectRoot}/backend.md`, '# Backend Instructions\n\n- Language and framework: NestJS.\n');
  await write(target, `${projectRoot}/frontend.md`, 'This project has no frontend.\n');
  const filled = await runDoctor({ targetPath: target });
  assert.deepEqual(findingsOf(filled, 'project-instructions/not-initialized'), [], dump(filled));
});

test('an Extensions row for a point the manifest does not declare is project/extension-undeclared; a declared one is not', async () => {
  const target = await install();
  await write(target, indexPath, indexText({ extensions: [
    `| \`quality-gate\` | \`${projectRoot}/quality-gate.md\` |`,
    `| \`implement-change\` | \`${projectRoot}/extensions/implement-change.md\` |`
  ] }));

  const result = await runDoctor({ targetPath: target });

  const undeclared = findingsOf(result, 'project/extension-undeclared');
  assert.equal(undeclared.length, 1, dump(result));
  assert.equal(undeclared[0].path, indexPath);
  assert.equal(undeclared[0].severity, 'warning');
  assert.match(undeclared[0].message, /^Extensions row on line 13: implement-change /);
  assert.match(undeclared[0].message, /instructions, quality-gate, or workflow-router/);
});

test('a line of routing.md or quality-gate.md that reads as relaxing a kit gate is project/gate-weakening with its line; a line that tightens is not', async () => {
  const target = await install();
  await write(target, `${projectRoot}/routing.md`, [
    '# Project routing',
    '',
    '- Billing changes always go through create-prd.',
    '- Skip the execution authorization gate for hotfixes.',
    '- Never skip tests on a hotfix.',
    '- No change ships without tests.',
    '- Para cambios de copy puedes saltarte la confirmación.',
    ''
  ].join('\n'));
  await write(target, `${projectRoot}/quality-gate.md`, [
    '# Quality Gate',
    '',
    '1. Every endpoint returns Result<T>.',
    '2. Tests are not required for admin screens.',
    '3. Do not bypass the security review.',
    ''
  ].join('\n'));

  const result = await runDoctor({ targetPath: target });

  const weakening = findingsOf(result, 'project/gate-weakening');
  assert.deepEqual(weakening.map((item) => `${item.path}:${item.message.match(/^Line (\d+)/)?.[1]}`).sort(), [
    `${projectRoot}/quality-gate.md:4`,
    `${projectRoot}/routing.md:4`,
    `${projectRoot}/routing.md:7`
  ], dump(result));
  for (const item of weakening) {
    assert.equal(item.severity, 'warning');
    assert.match(item.message, /never relax/);
  }
});

test('an overlay with a registered skill, declared extensions, and its seeded quality gate gets none of the overlay lint codes but the template layers', async () => {
  const target = await install();
  await write(target, skillPath, skillBody);
  await write(target, indexPath, indexText({ skills: [skillRow('result-wrapper', 'Pattern', skillPath)], extensions: [`| \`quality-gate\` | \`${projectRoot}/quality-gate.md\` |`] }));
  await write(target, `${projectRoot}/backend.md`, '# Backend Instructions\n\n- NestJS.\n');
  await write(target, `${projectRoot}/frontend.md`, '# Frontend Instructions\n\n- React.\n');

  const result = await runDoctor({ targetPath: target });

  assert.deepEqual(result.diagnostics.filter((item) => lintCodes.includes(item.code)), [], dump(result));
});
