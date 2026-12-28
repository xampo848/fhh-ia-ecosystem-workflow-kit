import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { loadKitSkillNames, loadProjectCatalog, readProjectCatalog } from '../src/project-catalog.mjs';
import * as catalogModule from '../src/project-catalog.mjs';
import * as pluginModule from '../src/plugin-mode.mjs';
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
    standards: [],
    problems: []
  });
  assert.deepEqual(await readProjectCatalog('# Project index\n', options()), { skills: [], delegates: [], standards: [], problems: [] });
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

// PRD shared-runtime-folders 2.5, decisions 20 and 21, AC-17: the Claude Code
// wrapper of a valid Skills row. Read through the namespaces, so each test
// fails on its own on a tree without these exports.
const { projectSkillWrapperPath, projectSkillWrapperOf, projectSkillWrapperProblem, renderProjectSkillWrapper } = catalogModule;
const marker = '<!-- Generated by workflow-kit from .agents/project/index.md. Do not edit. -->';
const patternSkill = { line: 5, name: 'api-pagination', class: 'Pattern', trigger: 'Paginated list endpoints', path: patternPath };
const runbookSkill = { line: 6, name: 'promote-build', class: 'Runbook', trigger: 'promote the build', path: runbookPath };
const runbookRule = 'It is a runbook. Before its first step, read the `Runbooks` section of `.agents/skills/00-router/workflow-router/reference/project-overlay.md` and apply those rules for the whole run: every precondition first, and an explicit yes before each irreversible step. They belong to the kit, and no runbook text weakens them.';
const kitLocationRule = `Kit location: the workflow kit runs as the plugin \`fhh\`, so the kit files are not in this repository. Before reading a kit path, load ${pluginModule.kitRootSkill}: it gives the kit root. ${pluginModule.pluginPathRule}`;
const wrapperOf = (name, description, skillPath, ...extra) => [
  '---',
  `name: "${name}"`,
  `description: "${description}"`,
  'disable-model-invocation: true',
  '---',
  '',
  marker,
  '',
  `Explicit invocation of the project skill \`${name}\`, from its \`Skills\` row in \`.agents/project/index.md\`.`,
  '',
  `Load \`${skillPath}\` from this repository and follow it. That file is the procedure; this wrapper only makes it available as \`/${name}\`. Change the skill there, never here.`,
  ...extra.flatMap((paragraph) => ['', paragraph]),
  ''
].join('\n');

test('AC-17: a Pattern wrapper in repo mode carries the quoted name and Trigger, disable-model-invocation, the project marker and its Physical path, and nothing of runbooks or the plugin', () => {
  const content = renderProjectSkillWrapper(patternSkill, { kitLocation: null });
  assert.equal(content, wrapperOf('api-pagination', 'Paginated list endpoints', patternPath));
  assert.equal(content.includes('Runbooks'), false);
  assert.equal(content.includes('kit-root'), false);
});

test('AC-17: a Runbook wrapper names the kit Runbooks rules in its body, and in plugin mode both names of the kit root skill', () => {
  assert.equal(renderProjectSkillWrapper(runbookSkill, { kitLocation: null }), wrapperOf('promote-build', 'promote the build', runbookPath, runbookRule), 'Runbook, repo mode');
  const plugin = renderProjectSkillWrapper(runbookSkill, { kitLocation: 'fhh' });
  assert.equal(plugin, wrapperOf('promote-build', 'promote the build', runbookPath, runbookRule, kitLocationRule), 'Runbook, plugin mode');
  for (const required of [pluginModule.kitRootSkill, pluginModule.pluginPathRule, '`fhh:kit-root`', '`kit-root`']) assert.ok(plugin.includes(required), required);
  assert.equal(renderProjectSkillWrapper(patternSkill, { kitLocation: 'fhh' }), wrapperOf('api-pagination', 'Paginated list endpoints', patternPath, kitLocationRule), 'Pattern, plugin mode');
  // The runbook rule never depends on the front matter (decision 20).
  assert.ok(plugin.split('\n---\n')[1].includes('`Runbooks` section'));
});

test('AC-17: a row value never breaks the wrapper front matter: a name such as true or 123 stays a quoted string, and the Trigger is normalized and escaped', () => {
  for (const name of ['true', '123']) {
    const content = renderProjectSkillWrapper({ ...patternSkill, name }, { kitLocation: null });
    assert.equal(content.split('\n')[1], `name: "${name}"`, name);
  }
  const trigger = ' Run the "build" \\| deploy C:\\temp\tnow\x01\x7fdone ';
  const content = renderProjectSkillWrapper({ ...patternSkill, trigger }, { kitLocation: null });
  assert.equal(content.split('\n')[2], 'description: "Run the \'build\' | deploy C:\\\\temp now done"');
  assert.deepEqual(content.split('\n').slice(0, 5), ['---', 'name: "api-pagination"', 'description: "Run the \'build\' | deploy C:\\\\temp now done"', 'disable-model-invocation: true', '---']);
});

test('AC-17: the wrapper path of a project skill, and the name read back only from a wrapper path', () => {
  assert.equal(projectSkillWrapperPath('api-pagination'), '.claude/skills/api-pagination/SKILL.md');
  assert.equal(projectSkillWrapperOf('.claude/skills/api-pagination/SKILL.md'), 'api-pagination');
  for (const other of ['.claude/skills/a/b/SKILL.md', '.claude/skills/api-pagination/README.md', '.claude/agents/api-pagination.md', 'x/.claude/skills/api-pagination/SKILL.md', '.claude/skills//SKILL.md']) {
    assert.equal(projectSkillWrapperOf(other), null, other);
  }
});

test('decision 21: a valid row gets no wrapper when its name is not a skill name, it is repeated, or it has no Trigger; the row stays valid', async () => {
  const name64 = `a${'b'.repeat(63)}`;
  const name65 = `${name64}c`;
  const problem = (row, rows = [row]) => projectSkillWrapperProblem(row, rows);
  const notAName = (name) => `project skill ${name} gets no Claude Code wrapper: its name is not a skill name (lowercase letters, digits, and single hyphens, at most 64 characters).`;
  assert.equal(problem(patternSkill), null);
  assert.equal(problem({ ...patternSkill, name: name64 }), null, 'a name of exactly 64 characters');
  for (const name of [name65, 'Api-pagination', 'api_pagination', 'api--pagination', '-api', 'api-']) {
    assert.equal(problem({ ...patternSkill, name }), notAName(name), name);
  }
  const twin = { ...runbookSkill, line: 9, name: 'api-pagination' };
  assert.equal(problem(patternSkill, [patternSkill, runbookSkill, twin]), 'project skill api-pagination gets no Claude Code wrapper: it is declared on more than one row (lines 5, 9).');
  assert.equal(problem(runbookSkill, [patternSkill, runbookSkill, twin]), null, 'the other rows keep their wrapper');
  for (const trigger of ['', ' \t ']) {
    assert.equal(problem({ ...patternSkill, trigger }), 'project skill api-pagination gets no Claude Code wrapper: it has no Trigger text.', JSON.stringify(trigger));
  }

  const catalog = await readProjectCatalog(indexOf({ skills: [patternRow.replace('`api-pagination`', 'Api_Pagination').replace('Paginated list endpoints', ' '), patternRow] }), options());
  assert.deepEqual(catalog.problems, [], 'a wrapper rule is never a row problem');
  assert.deepEqual(catalog.skills.map((skill) => skill.name), ['Api_Pagination', 'api-pagination']);
});

test('decision 21: kit-root, the root skill of the plugin, is a kit skill name, so a Skills row named kit-root is not valid', async () => {
  assert.equal(pluginModule.kitRootSkillName, 'kit-root');
  const kitSkillNames = await loadKitSkillNames();
  assert.ok(kitSkillNames.has('kit-root'));
  const kitRootPath = '.agents/project/skills/kit-root/SKILL.md';
  const catalog = await readProjectCatalog(indexOf({ skills: [`| kit-root | Pattern | x | \`${kitRootPath}\` | lean |`] }), { ...options([kitRootPath]), kitSkillNames });
  assert.deepEqual(catalog.skills, []);
  assert.deepEqual(catalog.problems, [{ table: 'Skills', row: 5, name: 'kit-root', reason: 'project skill kit-root reuses a kit skill name; use extend or shadow instead.' }]);
});
