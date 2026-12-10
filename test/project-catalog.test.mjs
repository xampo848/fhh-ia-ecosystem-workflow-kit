import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { loadKitSkillNames, loadProjectCatalog, readProjectCatalog } from '../src/project-catalog.mjs';
import { makeTempRepo } from './helpers.mjs';

// PRD shared-runtime-folders 2.1, 2.4 ("Fila inválida") and AC-11: one reader
// of the Skills and Delegates rows, with one reason per cause.
const indexPath = '.agents/project/index.md';
const skillsHeader = ['## Skills', '', '| Skill name | Class | Trigger | Physical path | Cost hint |', '| --- | --- | --- | --- | --- |'];
const delegatesHeader = ['## Delegates', '', '| Delegate | Skill | Use when | Writes | Tier |', '| --- | --- | --- | --- | --- |'];
const patternPath = '.agents/project/skills/api-pagination/SKILL.md';
const runbookPath = '.agents/project/skills/runbooks/promote-build/SKILL.md';
const patternRow = `| \`api-pagination\` | Pattern | Paginated list endpoints | \`${patternPath}\` | lean |`;
const runbookRow = `| \`promote-build\` | Runbook | promote the build | \`${runbookPath}\` | lean |`;
const delegateRow = '| `api-reviewer` | `api-pagination` | Reviews paginated endpoints | No | Mediano |';
// Skills rows sit on lines 5 and 6; the first Delegates row on line 12.
const indexOf = ({ skills = [patternRow, runbookRow], skillsHead = skillsHeader, delegates = [], delegatesHead = delegatesHeader } = {}) =>
  [...skillsHead, ...skills, '', ...delegatesHead, ...delegates, ''].join('\n');
const options = (files = [patternPath, runbookPath]) => ({
  kitSkillNames: new Set(['create-prd']),
  kitDelegateSlugs: new Set(['capitana-alcance']),
  fileExists: async (relativePath) => files.includes(relativePath)
});
const delegateProblems = (catalog) => catalog.problems.filter((problem) => problem.table === 'Delegates');

test('AC-11: a valid Skills row and a valid Delegates row are read with their line, and a missing table is empty', async () => {
  const catalog = await readProjectCatalog(indexOf({ delegates: [delegateRow] }), options());
  assert.deepEqual(catalog, {
    skills: [
      { line: 5, name: 'api-pagination', class: 'Pattern', trigger: 'Paginated list endpoints', path: patternPath },
      { line: 6, name: 'promote-build', class: 'Runbook', trigger: 'promote the build', path: runbookPath }
    ],
    delegates: [{ line: 12, slug: 'api-reviewer', skill: 'api-pagination', useWhen: 'Reviews paginated endpoints', writes: 'No', tier: 'Mediano', skillPath: patternPath }],
    problems: []
  });
  assert.deepEqual(await readProjectCatalog('# Project index\n', options()), { skills: [], delegates: [], problems: [] });
});

test('AC-11: each invalid Delegates row is named with its line and the reason of its cause', async () => {
  const slug40 = `a${'b'.repeat(39)}`;
  const slug41 = `${slug40}c`;
  for (const { cause, delegates, skills, skillsHead, files, expected } of [
    { cause: 'cell count', delegates: ['| `api-reviewer` | api-pagination | x |'], expected: [{ reason: 'delegate api-reviewer has 3 cells; the Delegates table has 5 (Delegate, Skill, Use when, Writes, Tier).', mappable: false }] },
    { cause: 'slug format', delegates: ['| Api_Reviewer | api-pagination | x | No | Mediano |'], expected: [{ name: 'Api_Reviewer', reason: 'delegate Api_Reviewer is not a valid slug; use lowercase letters, digits, and single hyphens, at most 40 characters.', mappable: false }] },
    { cause: 'double hyphen', delegates: ['| api--reviewer | api-pagination | x | No | Mediano |'], expected: [{ name: 'api--reviewer', reason: 'delegate api--reviewer is not a valid slug; use lowercase letters, digits, and single hyphens, at most 40 characters.', mappable: false }] },
    { cause: 'slug of 41 characters', delegates: [`| ${slug41} | api-pagination | x | No | Mediano |`], expected: [{ name: slug41, reason: `delegate ${slug41} is not a valid slug; use lowercase letters, digits, and single hyphens, at most 40 characters.`, mappable: false }] },
    { cause: 'kit slug', delegates: ['| capitana-alcance | api-pagination | x | No | Mediano |'], expected: [{ name: 'capitana-alcance', reason: 'delegate capitana-alcance reuses the slug of a kit delegate; a project delegate adds to the kit roles and never replaces one (to change a kit role, shadow its skill).' }] },
    { cause: 'skill without a row', delegates: ['| api-reviewer | missing-skill | x | No | Mediano |'], expected: [{ reason: 'delegate api-reviewer names skill missing-skill, which has no row in the Skills table.' }] },
    { cause: 'runbook skill', delegates: ['| api-reviewer | promote-build | x | No | Mediano |'], expected: [{ reason: 'delegate api-reviewer names promote-build, a Runbook; a delegate runs only a Pattern skill, and a runbook is never delegated.' }] },
    { cause: 'missing skill file', delegates: [delegateRow], files: [runbookPath], expected: [{ reason: `delegate api-reviewer names skill api-pagination, whose file ${patternPath} does not exist.` }] },
    { cause: 'invalid Skills row', delegates: [delegateRow], skills: [patternRow.replace('Pattern', 'Guide'), runbookRow], expected: [{ reason: 'delegate api-reviewer names skill api-pagination, whose Skills row is not valid.' }] },
    { cause: 'unreadable Skills table', delegates: [delegateRow], skillsHead: ['## Skills', '', '| Skill | Class |', '| --- | --- |'], expected: [{ reason: 'delegate api-reviewer names skill api-pagination, but the Skills table cannot be read.' }] },
    { cause: 'empty Use when', delegates: ['| api-reviewer | api-pagination |  | No | Mediano |'], expected: [{ reason: 'delegate api-reviewer has no Use when text.' }] },
    { cause: 'Writes value', delegates: ['| api-reviewer | api-pagination | x | Maybe | Mediano |'], expected: [{ reason: 'delegate api-reviewer has Writes Maybe; use Yes or No.' }] },
    { cause: 'empty Writes', delegates: ['| api-reviewer | api-pagination | x |  | Mediano |'], expected: [{ reason: 'delegate api-reviewer has Writes (empty); use Yes or No.' }] },
    { cause: 'Tier value', delegates: ['| api-reviewer | api-pagination | x | Yes | grande |'], expected: [{ reason: 'delegate api-reviewer has Tier grande; use Grande, Mediano, or Liviano.' }] },
    { cause: 'every cause of one row, in order', delegates: ['| Bad_Slug | missing-skill |  | maybe | Huge |'], expected: [
      'is not a valid slug; use lowercase letters, digits, and single hyphens, at most 40 characters.',
      'names skill missing-skill, which has no row in the Skills table.',
      'has no Use when text.',
      'has Writes maybe; use Yes or No.',
      'has Tier Huge; use Grande, Mediano, or Liviano.'
    ].map((text) => ({ name: 'Bad_Slug', reason: `delegate Bad_Slug ${text}`, mappable: false })) }
  ]) {
    const catalog = await readProjectCatalog(indexOf({ delegates, skills, skillsHead }), options(files));
    assert.deepEqual(catalog.delegates, [], cause);
    assert.deepEqual(delegateProblems(catalog), expected.map((item) => ({ table: 'Delegates', row: 12, name: 'api-reviewer', mappable: true, ...item })), cause);
  }

  const atLimit = await readProjectCatalog(indexOf({ delegates: [`| ${slug40} | api-pagination | x | Yes | Grande |`] }), options());
  assert.deepEqual(atLimit.problems, [], 'a slug of exactly 40 characters is valid');
  assert.equal(atLimit.delegates[0].slug, slug40);
});

test('AC-11: a slug declared on two rows makes both rows invalid and neither one is read', async () => {
  const catalog = await readProjectCatalog(indexOf({ delegates: [delegateRow, '| api-reviewer | api-pagination | other | Yes | Grande |'] }), options());
  const reason = 'delegate api-reviewer is declared on more than one row (lines 12, 13); keep one.';
  assert.deepEqual(catalog.delegates, []);
  assert.deepEqual(catalog.problems, [12, 13].map((row) => ({ table: 'Delegates', row, name: 'api-reviewer', reason, mappable: true })));
});

test('AC-11: a malformed Delegates table is one problem without a row, and no delegate is read', async () => {
  const fenced = indexOf({ delegatesHead: ['```markdown', ...delegatesHeader], delegates: [delegateRow, '```'] });
  for (const { cause, text, reason } of [
    { cause: 'repeated heading', text: `${indexOf({ delegates: [delegateRow] })}\n## Delegates\n`, reason: `${indexPath} line 14 repeats the ## Delegates heading of line 8. Keep one ## Delegates heading.` },
    { cause: 'heading inside a code block', text: fenced, reason: `${indexPath} has its only ## Delegates heading (line 9) inside a code block. Move the heading out of the code block.` },
    { cause: 'different header', text: indexOf({ delegatesHead: ['## Delegates', '', '| Delegate | Skill | Use when | Writes |', '| --- | --- | --- | --- |'], delegates: [delegateRow] }), reason: `${indexPath} has a header on line 10, the first table under ## Delegates, that is not | Delegate | Skill | Use when | Writes | Tier |, the project catalog format in .agents/kit-boundary.md. Fix that header.` },
    { cause: 'no separator row', text: indexOf({ delegatesHead: delegatesHeader.slice(0, 3), delegates: [delegateRow] }), reason: `${indexPath} has no separator row (| --- | --- |...) after the ## Delegates header on line 10. Add the separator row.` }
  ]) {
    const catalog = await readProjectCatalog(text, options());
    assert.deepEqual(catalog.delegates, [], cause);
    assert.deepEqual(catalog.problems, [{ table: 'Delegates', row: null, name: null, reason, mappable: false }], cause);
  }
});

test('the Skills rules keep their order and text, a row can break several, and only valid rows are read', async () => {
  const outside = '.agents/skills/create-prd/SKILL.md';
  const catalog = await readProjectCatalog(indexOf({ skills: [
    `| \`create-prd\` | Guide | x | \`${outside}\` | lean |`,
    `| release-build | Runbook | x | \`${runbookPath}\` | lean |`,
    `| api-pagination | Pattern | x | \`${runbookPath}\` | lean |`,
    `| missing-file | Pattern | x | \`.agents/project/skills/missing-file/SKILL.md\` | lean |`,
    patternRow
  ] }), options());
  assert.deepEqual(catalog.skills.map((skill) => skill.name), ['api-pagination'], 'the one valid row is read');
  assert.deepEqual(catalog.problems, [
    [5, 'create-prd', 'project skill create-prd reuses a kit skill name; use extend or shadow instead.'],
    [5, 'create-prd', 'project skill create-prd has class Guide; use Pattern or Runbook.'],
    [5, 'create-prd', 'project skill create-prd must live under .agents/project/skills/.'],
    [6, 'release-build', 'runbook release-build must live at .agents/project/skills/runbooks/release-build/SKILL.md (folder equals the skill name).'],
    [7, 'api-pagination', 'pattern api-pagination must not live under .agents/project/skills/runbooks/; only runbooks do.'],
    [8, 'missing-file', 'project skill missing-file points to missing .agents/project/skills/missing-file/SKILL.md.']
  ].map(([row, name, reason]) => ({ table: 'Skills', row, name, reason })));

  const malformed = await readProjectCatalog(indexOf({ skillsHead: skillsHeader.slice(0, 3) }), options());
  assert.deepEqual(malformed.skills, []);
  assert.deepEqual(malformed.problems, [{ table: 'Skills', row: null, name: null, reason: `${indexPath} has no separator row (| --- | --- |...) after the ## Skills header on line 3. Add the separator row.` }]);
});

test('a Skills path with . or .. segments, a repeated slash, or a backslash is a problem of its row, even when it starts under the project skills folder', async () => {
  const escapes = '.agents/project/skills/../../../outside.md';
  const cases = [
    [escapes, 'escape'],
    ['.agents/project/skills/./api-pagination/SKILL.md', 'dot segment'],
    ['.agents/project/skills/api-pagination/../api-pagination/SKILL.md', 'inner .. segment'],
    ['.agents/project/skills//api-pagination/SKILL.md', 'repeated slash'],
    ['.agents/project/skills/api-pagination\\..\\..\\SKILL.md', 'backslash']
  ];
  for (const [skillPath, cause] of cases) {
    // Every file exists, so only the path shape can make the row invalid.
    const catalog = await readProjectCatalog(indexOf({ skills: [`| \`api-pagination\` | Pattern | x | \`${skillPath}\` | lean |`], delegates: [delegateRow] }), { ...options(), fileExists: async () => true });
    assert.deepEqual(catalog.skills, [], cause);
    assert.deepEqual(catalog.problems.filter((problem) => problem.table === 'Skills'), [
      { table: 'Skills', row: 5, name: 'api-pagination', reason: `project skill api-pagination has the path ${skillPath}, which is not a normal path under .agents/project/skills/; write it with forward slashes and without ., .., or empty segments.` }
    ], cause);
    assert.deepEqual(catalog.delegates, [], `${cause}: the delegate of that skill is not read`);
  }
});

test('loadKitSkillNames reads every name and key of the kit registry, and an unreadable registry gives none', async () => {
  const names = await loadKitSkillNames();
  assert.ok(names.has('workflow-router') && names.has('implement-change'), 'kit skill names');
  const registry = JSON.parse(await fs.readFile(new URL('../templates/repo-overlay-fhh-ia-ecosystem-full/.agents/skills/registry.json', import.meta.url), 'utf8'));
  for (const item of [...registry.skills, ...registry.pattern_skills]) assert.ok(names.has(item.name) && names.has(item.key), item.name);
  const dir = await makeTempRepo('project-catalog-');
  assert.deepEqual(await loadKitSkillNames({ root: dir }), new Set());
});

test('loadProjectCatalog reads the planned index before the disk, and reports a missing or unreadable index', async () => {
  const dir = await makeTempRepo('project-catalog-');
  const { kitSkillNames, kitDelegateSlugs } = options();
  const loaded = (plannedContent = () => undefined) => loadProjectCatalog({ targetPath: dir, kitSkillNames, kitDelegateSlugs, plannedContent });
  assert.deepEqual(await loaded(), { catalog: null, unreadable: null }, 'no index');

  await fs.mkdir(path.join(dir, indexPath), { recursive: true });
  assert.deepEqual(await loaded(), { catalog: null, unreadable: 'EISDIR' }, 'an index that cannot be read');
  await fs.rm(path.join(dir, indexPath), { recursive: true });

  // The skill file exists on disk for one row and only in the plan for the other.
  await fs.mkdir(path.dirname(path.join(dir, patternPath)), { recursive: true });
  await fs.writeFile(path.join(dir, patternPath), '---\nname: api-pagination\n---\n');
  await fs.writeFile(path.join(dir, indexPath), indexOf({ skills: [patternRow], delegates: [delegateRow] }));
  const fromDisk = await loaded();
  assert.equal(fromDisk.unreadable, null);
  assert.deepEqual(fromDisk.catalog.delegates.map((delegate) => delegate.slug), ['api-reviewer']);

  const planned = { [indexPath]: indexOf({ delegates: ['| runbook-free | promote-build | x | No | Grande |'] }), [runbookPath]: 'planned' };
  const fromPlan = await loaded((relativePath) => planned[relativePath]);
  assert.deepEqual(fromPlan.catalog.skills.map((skill) => skill.name), ['api-pagination', 'promote-build'], 'a skill file the plan writes exists');
  assert.deepEqual(fromPlan.catalog.problems.map((problem) => problem.reason), ['delegate runbook-free names promote-build, a Runbook; a delegate runs only a Pattern skill, and a runbook is never delegated.'], 'the planned index wins over the disk');
});
