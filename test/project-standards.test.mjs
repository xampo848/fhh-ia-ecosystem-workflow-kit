import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
// project-catalog.mjs loads first: migration.mjs cannot start its import cycle.
import * as catalogModule from '../src/project-catalog.mjs';
import { projectIndexTable, standardsColumns } from '../src/migration.mjs';

// PRD path-bound-standards 2.1 and 2.2 (AC-1 to AC-4): the Standards table of
// the project index, one reason per broken rule, and what a glob matches.
// Read through the namespace, so each test fails on its own on a tree without
// these exports.
const { globMatches, parseStandardGlobs, readProjectCatalog } = catalogModule;
const indexPath = '.agents/project/index.md';
const skillsHeader = ['## Skills', '', '| Skill name | Class | Trigger | Physical path | Cost hint |', '| --- | --- | --- | --- | --- |'];
const standardsHeader = ['## Standards', '', '| Source | Applies to |', '| --- | --- |'];
const delegatesSection = ['## Delegates', '', '| Delegate | Skill | Use when | Writes | Tier |', '| --- | --- | --- | --- | --- |', '| api-reviewer | money-rules | Reviews money | No | Mediano |', ''];
const layerPath = (layer) => `.agents/project/${layer}.md`;
const patternPath = '.agents/project/skills/money-rules/SKILL.md';
const runbookPath = '.agents/project/skills/runbooks/promote-build/SKILL.md';
const patternRow = `| \`money-rules\` | Pattern | Money amounts | \`${patternPath}\` | lean |`;
const runbookRow = `| \`promote-build\` | Runbook | promote the build | \`${runbookPath}\` | lean |`;
const allFiles = [...['backend', 'frontend', 'stack'].map(layerPath), patternPath, runbookPath];
// Skills rows sit on lines 5 and 6; the first Standards row on line 12.
const indexOf = ({ skills = [patternRow, runbookRow], skillsHead = skillsHeader, standards = [], standardsHead = standardsHeader, extra = [] } = {}) =>
  [...skillsHead, ...skills, '', ...standardsHead, ...standards, '', ...extra].join('\n');
const read = (text, files = allFiles) => readProjectCatalog(text, {
  kitSkillNames: new Set(['create-prd']),
  kitDelegateSlugs: new Set(),
  fileExists: async (relativePath) => files.includes(relativePath)
});
const globsOf = (count) => Array.from({ length: count }, (unused, index) => `src/a${index}/**`);

test('AC-1: a layer row and a pattern row are read with their line, source, kind, path, and globs', async () => {
  const catalog = await read(indexOf({ standards: ['| backend | `app/**/*.rb`, `lib/**` |', '| `money-rules` | app/models/billing/** |'] }));
  assert.deepEqual(catalog.standards, [
    { line: 12, source: 'backend', kind: 'layer', path: layerPath('backend'), globs: ['app/**/*.rb', 'lib/**'] },
    { line: 13, source: 'money-rules', kind: 'pattern', path: patternPath, globs: ['app/models/billing/**'] }
  ]);
  assert.deepEqual(catalog.problems, []);
});

test('AC-1: each layer has its fixed path, and needs no Skills table', async () => {
  const catalog = await read([...standardsHeader, '| backend | a/** |', '| frontend | b/** |', '| stack | c/** |', ''].join('\n'));
  assert.deepEqual(catalog.standards.map(({ source, kind, path }) => [source, kind, path]), ['backend', 'frontend', 'stack'].map((layer) => [layer, 'layer', layerPath(layer)]));
  assert.deepEqual(catalog.problems, []);
});

test('AC-2: without the section, without its table, or without rows there is no standard and no problem', async () => {
  for (const [cause, text] of [
    ['no section', '# Project index\n'],
    ['no table', '# Project index\n\n## Standards\n\nNothing yet.\n'],
    ['no rows', indexOf()]
  ]) {
    const catalog = await read(text);
    assert.deepEqual(catalog.standards, [], cause);
    assert.deepEqual(catalog.problems, [], cause);
  }
});

test('AC-3: each invalid Standards row is named with its line and the reason of its cause', async () => {
  const [globRule] = parseStandardGlobs('/x').problems.map((text) => text.slice(text.indexOf(';')));
  for (const { cause, row, skills, skillsHead, files, reasons, name = 'backend' } of [
    { cause: 'rule 1: one cell', row: '| backend |', reasons: ['standard backend has 1 cells; the Standards table has 2 (Source, Applies to).'] },
    { cause: 'rule 1: three cells', row: '| backend | a/** | b/** |', reasons: ['standard backend has 3 cells; the Standards table has 2 (Source, Applies to).'] },
    { cause: 'rule 2: unknown source', row: '| missing | a/** |', name: 'missing', reasons: ['standard missing is not a layer (backend, frontend, or stack) and has no row in the Skills table.'] },
    { cause: 'rule 2: empty source', row: '|  | a/** |', name: '(empty)', reasons: ['standard (empty) is not a layer (backend, frontend, or stack) and has no row in the Skills table.'] },
    { cause: 'rule 2: runbook', row: '| promote-build | a/** |', name: 'promote-build', reasons: ['standard promote-build is a Runbook; only a layer or a Pattern skill applies to paths.'] },
    { cause: 'rule 2: invalid Skills row', row: '| money-rules | a/** |', skills: [patternRow.replace('Pattern', 'Guide'), runbookRow], name: 'money-rules', reasons: ['standard money-rules names a skill whose Skills row is not valid.'] },
    { cause: 'rule 2: unreadable Skills table', row: '| money-rules | a/** |', skillsHead: ['## Skills', '', '| Skill | Class |', '| --- | --- |'], name: 'money-rules', reasons: ['standard money-rules is not a layer (backend, frontend, or stack), and the Skills table cannot be read.'] },
    { cause: 'rule 3: missing layer file', row: '| backend | a/** |', files: [patternPath, runbookPath], reasons: [`standard backend points to missing ${layerPath('backend')}.`] },
    { cause: 'rule 3: missing skill file', row: '| money-rules | a/** |', files: [runbookPath], name: 'money-rules', reasons: [`standard money-rules points to missing ${patternPath}.`] },
    { cause: 'rule 5: no globs', row: '| backend |  |', reasons: ['standard backend has no glob in Applies to.'] },
    { cause: 'rule 5: more than 20 globs', row: `| backend | ${globsOf(21).join(', ')} |`, reasons: ['standard backend has 21 globs in Applies to; use at most 20.'] },
    { cause: 'rule 5: invalid glob', row: '| backend | a/**, `/b/**` |', reasons: [`standard backend has the glob /b/**, which starts with / or ./${globRule}`] },
    { cause: 'every cause of one row, in order', row: '| missing | /b |', name: 'missing', reasons: [
      'standard missing is not a layer (backend, frontend, or stack) and has no row in the Skills table.',
      `standard missing has the glob /b, which starts with / or ./${globRule}`
    ] }
  ]) {
    const catalog = await read(indexOf({ standards: [row], skills, skillsHead }), files);
    assert.deepEqual(catalog.standards, [], cause);
    assert.deepEqual(catalog.problems.filter((problem) => problem.table === 'Standards'), reasons.map((reason) => ({ table: 'Standards', row: 12, name, reason })), cause);
  }
});

test('AC-3, rule 2: a skill named as a layer cannot be named: the source is the layer', async () => {
  const skillPath = '.agents/project/skills/backend/SKILL.md';
  const index = indexOf({ skills: [`| backend | Pattern | x | \`${skillPath}\` | lean |`, runbookRow], standards: ['| backend | a/** |'] });
  const catalog = await read(index, [...allFiles, skillPath]);
  assert.deepEqual(catalog.standards, [{ line: 12, source: 'backend', kind: 'layer', path: layerPath('backend'), globs: ['a/**'] }]);
  const withoutLayer = await read(index, [skillPath, runbookPath]);
  assert.deepEqual(withoutLayer.standards, [], 'the skill never stands in for a missing layer file');
  assert.deepEqual(withoutLayer.problems.map((problem) => problem.reason), [`standard backend points to missing ${layerPath('backend')}.`]);
});

test('AC-3, rule 4: a source on two rows makes both rows invalid, and the other rows are still read', async () => {
  const catalog = await read(indexOf({ standards: ['| backend | a/** |', '| money-rules | b/** |', '| `backend` | c/** |'] }));
  const reason = 'standard backend is declared on more than one row (lines 12, 14); keep one.';
  assert.deepEqual(catalog.standards.map((row) => row.source), ['money-rules']);
  assert.deepEqual(catalog.problems, [12, 14].map((row) => ({ table: 'Standards', row, name: 'backend', reason })));
});

test('AC-3, rule 4: a row with the wrong number of cells still counts as a row of its source', async () => {
  const catalog = await read(indexOf({ standards: ['| backend | a/** | extra |', '| backend | b/** |'] }));
  assert.deepEqual(catalog.standards, []);
  assert.ok(catalog.problems.some((problem) => problem.row === 13 && problem.reason === 'standard backend is declared on more than one row (lines 12, 13); keep one.'), JSON.stringify(catalog.problems));
});

test('AC-3, rule 2: a skill name on two Skills rows is no source, since the row would not say which file applies', async () => {
  const catalog = await read(indexOf({ skills: [patternRow, patternRow], standards: ['| money-rules | a/** |'] }));
  assert.deepEqual(catalog.standards, []);
  const reasons = catalog.problems.filter((problem) => problem.table === 'Standards').map((problem) => problem.reason);
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /^standard money-rules names a skill declared on more than one Skills row \(lines \d+, \d+\); keep one\.$/);
});

test('AC-3, rule 5: the globs of a cell, with or without backticks, and the reason of each invalid one', () => {
  assert.deepEqual(parseStandardGlobs('`app/**/*.rb`,lib/** ,  `**`'), { globs: ['app/**/*.rb', 'lib/**', '**'], problems: [] });
  assert.deepEqual(parseStandardGlobs(globsOf(20).join(', ')), { globs: globsOf(20), problems: [] }, 'exactly 20 globs');
  for (const valid of ['*', '**', '**/*', 'a', '.github/**', 'A_b-9/x.*.ts', 'a/..b/c...d', '*.*']) assert.deepEqual(parseStandardGlobs(valid), { globs: [valid], problems: [] }, valid);

  const characters = 'which has a character other than letters, digits, _, -, ., /, and *';
  for (const [glob, reason] of [
    ['a b/**', characters],
    ['src/{a}', characters],
    ['src/[ab].ts', characters],
    ['a?.ts', characters],
    ['!a/**', characters],
    ['a\\b', characters],
    ['a"b', characters],
    ["a'b", characters],
    ['a: b', characters],
    ['año/**', characters],
    ['`a', characters],
    ['/a', 'which starts with / or ./'],
    ['./a', 'which starts with / or ./'],
    ['../a', 'which has a . or .. segment'],
    ['a/../b', 'which has a . or .. segment'],
    ['a/./b', 'which has a . or .. segment'],
    ['a/.', 'which has a . or .. segment'],
    ['.', 'which has a . or .. segment'],
    ['a//b', 'which has an empty segment'],
    ['a/', 'which has an empty segment'],
    ['a**', 'where ** is not a whole segment'],
    ['a/**.rb', 'where ** is not a whole segment'],
    ['***', 'where ** is not a whole segment']
  ]) {
    const { globs, problems } = parseStandardGlobs(glob);
    assert.deepEqual(globs, [], glob);
    assert.equal(problems.length, 1, glob);
    assert.ok(problems[0].startsWith(`has the glob ${glob}, ${reason};`), `${glob}: ${problems[0]}`);
  }
  const { globs, problems } = parseStandardGlobs('a/**, , b/**,');
  assert.deepEqual(globs, ['a/**', 'b/**']);
  assert.equal(problems.length, 1, 'empty items are one problem');
  assert.match(problems[0], /^has an empty glob/);
});

test('AC-4: a malformed Standards table is one problem without a row, no row is read, and the other tables read the same', async () => {
  const rows = ['| backend | a/** |', '| money-rules | b/** |'];
  const healthy = await read(indexOf({ standards: rows, extra: delegatesSection }));
  assert.equal(healthy.standards.length, 2);
  assert.equal(healthy.delegates.length, 1);
  for (const { cause, standardsHead, reason } of [
    { cause: 'different header', standardsHead: ['## Standards', '', '| Source | Paths |', '| --- | --- |'], reason: `${indexPath} has a header on line 10, the first table under ## Standards, that is not | Source | Applies to |, the project catalog format in .agents/kit-boundary.md. Fix that header.` },
    { cause: 'no separator row', standardsHead: standardsHeader.slice(0, 3), reason: `${indexPath} has no separator row (| --- | --- |...) after the ## Standards header on line 10. Add the separator row.` }
  ]) {
    const catalog = await read(indexOf({ standards: rows, standardsHead, extra: delegatesSection }));
    assert.deepEqual(catalog.standards, [], cause);
    assert.deepEqual(catalog.problems, [{ table: 'Standards', row: null, name: null, reason }], cause);
    assert.deepEqual(catalog.skills, healthy.skills, cause);
    assert.deepEqual(catalog.delegates.map(({ line, ...row }) => row), healthy.delegates.map(({ line, ...row }) => row), cause);
  }
});

test('AC-4: a malformed Skills or Delegates table leaves the layer rows of Standards valid', async () => {
  const brokenSkills = await read(indexOf({ skillsHead: skillsHeader.slice(0, 3), standards: ['| backend | a/** |'] }));
  assert.deepEqual(brokenSkills.standards.map((row) => row.source), ['backend']);
  const brokenDelegates = await read(indexOf({ standards: ['| backend | a/** |', '| money-rules | b/** |'], extra: delegatesSection.filter((line) => !line.startsWith('| ---')) }));
  assert.deepEqual(brokenDelegates.standards.map((row) => row.source), ['backend', 'money-rules']);
  assert.deepEqual(brokenDelegates.problems.map((problem) => problem.table), ['Delegates']);
});

test('projectIndexTable reads each of the four tables from its own section', () => {
  const text = indexOf({ standards: ['| backend | a/** |'], extra: [...delegatesSection, '## Shadows', '', '| Kit skill | Shadow directory |', '| --- | --- |', '| create-prd | x/ |', ''] });
  assert.deepEqual(['Skills', 'Standards', 'Delegates', 'Shadows'].map((heading) => projectIndexTable(text, heading).rows.map((row) => row.cells[0])), [['`money-rules`', '`promote-build`'], ['backend'], ['api-reviewer'], ['create-prd']]);
});

test('2.2: what a glob matches: * inside a segment, ** for zero or more segments, the whole path, and letter case', () => {
  for (const [glob, relativePath, expected] of [
    ['src/app.ts', 'src/app.ts', true],
    ['src/app.ts', 'src/appxts', false],
    ['src/app.ts', 'packages/src/app.ts', false],
    ['src', 'src/app.ts', false],
    ['src/*.ts', 'src/app.ts', true],
    ['src/*.ts', 'src/a/app.ts', false],
    ['src/*', 'src/.env', true],
    ['src/a*', 'src/a', true],
    ['src/*a*b*', 'src/xaxbx', true],
    ['src/*a*b*', 'src/xbxax', false],
    ['*.ts', 'src/app.ts', false],
    ['*', 'README.md', true],
    ['**', 'README.md', true],
    ['**', 'a/b/c.ts', true],
    ['**/*.rb', 'main.rb', true],
    ['**/*.rb', 'app/models/user.rb', true],
    ['app/**/*.rb', 'app/user.rb', true],
    ['app/**/*.rb', 'app/a/b/user.rb', true],
    ['app/**/*.rb', 'lib/app/user.rb', false],
    ['app/**/spec/**/*.rb', 'app/x/spec/y/z.rb', true],
    ['app/**/spec/**/*.rb', 'app/x/y/z.rb', false],
    ['**/a/b', 'a/x/a/b', true],
    ['lib/**', 'lib/a/b.rb', true],
    ['lib/**', 'library/a.rb', false],
    ['src/App.ts', 'src/app.ts', false]
  ]) assert.equal(globMatches(glob, relativePath), expected, `${glob} on ${relativePath}`);
  // Many wildcards on a path that does not match must not backtrack forever.
  assert.equal(globMatches(`${'**/a/'.repeat(30)}b`, `${'a/'.repeat(200)}c`), false);
  assert.equal(globMatches(`${'*a'.repeat(30)}b`, 'a'.repeat(200)), false);
});

test('the written contract names the Standards columns the CLI reads, in both copies', async () => {
  const header = `| ${standardsColumns.join(' | ')} |`;
  for (const root of ['../', '../templates/repo-overlay-fhh-ia-ecosystem-full/']) {
    const text = (file) => fs.readFile(new URL(`${root}${file}`, import.meta.url), 'utf8');
    assert.ok((await text('.agents/kit-boundary.md')).includes(`\`Standards\` row (\`${header}\`)`), `${root}: kit-boundary.md`);
    assert.ok((await text('.agents/skills/00-router/workflow-router/reference/project-overlay.md')).includes(`## Standards\n\n${header}\n`), `${root}: project-overlay.md`);
  }
});
