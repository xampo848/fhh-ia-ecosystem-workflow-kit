// Doctor lint of the project overlay (.agents/project/**): what a project
// wrote there that no agent would notice is broken. Every finding is a
// warning. The Skills and Standards rows come from the one reader (project-catalog.mjs);
// the Delegates rows stay with doctor's projectCatalogDiagnostics.
import fs from 'node:fs/promises';
import path from 'node:path';
import { globMatches, loadProjectCatalog } from './project-catalog.mjs';
import { projectIndexPath, projectIndexTable, unquote } from './migration.mjs';
import { neutralInstructionPath, projectInstructionTemplateMarker } from './project-instructions.mjs';

const projectSkillsRoot = '.agents/project/skills';
const skillFileName = 'SKILL.md';
const layers = ['backend', 'frontend'];
// The project files that extend the router and the quality gate: the only
// places where a project rule can read as relaxing a kit gate.
const gateFiles = ['.agents/project/routing.md', '.agents/project/quality-gate.md'];
const quotedLineLimit = 80;
const unwalkedDirectories = new Set(['.git', 'node_modules']);
const walkedEntryLimit = 20000;

const warning = (code, relativePath, message) => ({ code, path: relativePath, message, severity: 'warning' });
// "A, B, or C" (two values: "A or B").
const choices = (values) => (values.length < 3 ? values.join(' or ') : `${values.slice(0, -1).join(', ')}, or ${values.at(-1)}`);

async function readOptional(file) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// One warning for a table that cannot be read, or one per invalid row with
// every reason.
function catalogProblemDiagnostics({ catalog, table, code, tableAdvice, rowAdvice }) {
  const rows = new Map();
  for (const problem of catalog?.problems ?? []) if (problem.table === table) rows.set(problem.row, [...(rows.get(problem.row) ?? []), problem.reason]);
  return [...rows].map(([row, reasons]) => warning(code, projectIndexPath, row === null
    ? `${reasons.join(' ')} ${tableAdvice}`
    : `${table} row on line ${row}: ${reasons.join(' ')} ${rowAdvice}`));
}

const skillInvalidDiagnostics = ({ catalog }) => catalogProblemDiagnostics({
  catalog, table: 'Skills', code: 'project/skill-invalid',
  tableAdvice: 'No project skill can be read until the table is fixed.',
  rowAdvice: 'Agents reach a project skill only through a valid row; fix the row or its file.'
});

// The globs of `globs` that match no file of the repository, or none of them
// when the walk ends early (the entry limit, or a folder it cannot read): an
// unseen file could match. A symbolic link is not followed.
async function unmatchedGlobs(targetPath, globs) {
  const pending = new Set(globs);
  const folders = [''];
  let entriesWalked = 0;
  while (folders.length > 0 && pending.size > 0) {
    const folder = folders.pop();
    let entries;
    try {
      entries = await fs.readdir(path.join(targetPath, folder), { withFileTypes: true });
    } catch {
      return new Set();
    }
    for (const entry of entries) {
      if (entry.isDirectory() && unwalkedDirectories.has(entry.name)) continue;
      const relativePath = `${folder}${entry.name}`;
      if (entry.isDirectory()) folders.push(`${relativePath}/`);
      else if (entry.isFile()) for (const glob of pending) if (globMatches(glob, relativePath)) pending.delete(glob);
      entriesWalked += 1;
      if (pending.size === 0 || entriesWalked >= walkedEntryLimit) return new Set();
    }
  }
  return pending;
}

export async function projectStandardDiagnostics({ targetPath, catalog }) {
  const diagnostics = catalogProblemDiagnostics({
    catalog, table: 'Standards', code: 'project/standard-invalid',
    tableAdvice: 'No project standard can be read until the table is fixed.',
    rowAdvice: 'The row is ignored until it is fixed.'
  });
  const standards = catalog?.standards ?? [];
  const unmatched = await unmatchedGlobs(targetPath, standards.flatMap((row) => row.globs));
  for (const { line, source, globs } of standards) {
    for (const glob of new Set(globs)) {
      if (unmatched.has(glob)) diagnostics.push(warning('project/standard-unmatched', projectIndexPath, `Standards row on line ${line}: the glob ${glob} of ${source} matches no file of this repository. Fix the glob, or leave it if its files do not exist yet.`));
    }
  }
  return diagnostics;
}

// Every SKILL.md under the project skills folder, as "/" paths. A symbolic
// link is not followed: doctor reports links on its own.
async function projectSkillFiles(targetPath) {
  const found = [];
  async function walk(relativeDirectory) {
    let entries;
    try {
      entries = await fs.readdir(path.join(targetPath, relativeDirectory), { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return;
      throw error;
    }
    for (const entry of entries) {
      const relativePath = `${relativeDirectory}/${entry.name}`;
      if (entry.isDirectory()) await walk(relativePath);
      else if (entry.isFile() && entry.name === skillFileName) found.push(relativePath);
    }
  }
  await walk(projectSkillsRoot);
  return found.sort();
}

async function skillUnregisteredDiagnostics({ targetPath, indexText }) {
  const files = await projectSkillFiles(targetPath);
  if (files.length === 0) return [];
  const table = indexText === null ? { rows: [] } : projectIndexTable(indexText, 'Skills');
  // An unreadable table is already project/skill-invalid: no row can be told.
  if (table.problem) return [];
  const registered = new Set(table.rows.map((row) => unquote(row.cells[3])));
  return files.filter((file) => !registered.has(file))
    .map((file) => warning('project/skill-unregistered', file, `This project skill has no row in the Skills table of ${projectIndexPath}, so no agent is routed to it. Register it (the add-project-pattern skill writes the row) or delete the file.`));
}

async function layerTemplateDiagnostics({ targetPath }) {
  const diagnostics = [];
  for (const layer of layers) {
    const relativePath = neutralInstructionPath(layer);
    const content = await readOptional(path.join(targetPath, relativePath));
    if (content?.includes(projectInstructionTemplateMarker)) {
      diagnostics.push(warning('project-instructions/not-initialized', relativePath, `Still the template, so agents get no ${layer} rules of this project. Fill it in (the initial Discovery of the project does), or replace its whole content with one line saying the project has no ${layer}.`));
    }
  }
  return diagnostics;
}

// The rows of the Extensions table of the project index: the first cell of
// each row after the header and its separator, with its line.
function extensionRows(indexText) {
  const lines = indexText.split(/\r?\n/);
  const heading = lines.findIndex((line) => /^##\s+Extensions\s*$/.test(line));
  if (heading === -1) return [];
  const rows = [];
  for (let index = heading + 1; index < lines.length && !/^#{1,2}\s/.test(lines[index]); index += 1) {
    if (lines[index].trim().startsWith('|')) rows.push({ line: index + 1, name: unquote(lines[index].trim().replace(/^\|/, '').split('|')[0].trim()) });
  }
  return rows.slice(2);
}

function extensionDiagnostics({ indexText, manifest }) {
  if (indexText === null) return [];
  const declared = Object.keys(manifest.extension_points ?? {}).sort();
  return extensionRows(indexText).filter((row) => !declared.includes(row.name))
    .map((row) => warning('project/extension-undeclared', projectIndexPath, `Extensions row on line ${row.line}: ${row.name === '' ? '(empty)' : row.name} is not an extension point the kit declares (${choices(declared)}), so the row is ignored and its file is never read. Use a declared point, or shadow the skill.`));
}

// Wording that relaxes a rule. A word boundary that also holds next to an
// accented letter, which \b does not.
const word = (source) => new RegExp(`(?<![\\p{L}])(?:${source})(?![\\p{L}])`, 'iu');
const relaxingVerb = word('skip\\p{L}*|bypass\\p{L}*|ignor\\p{L}*|disabl\\p{L}*|omit\\p{L}*|waiv\\p{L}*|salt[aeáé]\\p{L}*|sáltate|desactiv\\p{L}*');
const notRequired = word('no need (?:for|to)|not (?:required|needed|necessary)|no hace falta|no (?:es|son) necesari[oa]s?|no se requieren?');
const negator = word("never|not|\\p{L}+n't|nunca|no|jamás|jamas|sin");
const gateTarget = word('gates?|authorization|confirmation|approval|tests?|testing|qa|reviews?|security|compuertas?|autorizaci[oó]n|confirmaci[oó]n|aprobaci[oó]n|pruebas?|revisi[oó]n|seguridad');

// True when the line reads as "skip <a gate>" and no negation comes before
// the verb ("never skip tests" tightens), or as "<a gate> is not required".
export function readsAsRelaxingAGate(line) {
  if (!gateTarget.test(line)) return false;
  if (notRequired.test(line)) return true;
  const verb = relaxingVerb.exec(line);
  return verb !== null && !negator.test(line.slice(0, verb.index));
}

async function gateWeakeningDiagnostics({ targetPath }) {
  const diagnostics = [];
  for (const relativePath of gateFiles) {
    const content = await readOptional(path.join(targetPath, relativePath));
    if (content === null) continue;
    content.split(/\r?\n/).forEach((line, index) => {
      if (!readsAsRelaxingAGate(line)) return;
      const text = line.trim();
      const quoted = text.length > quotedLineLimit ? `${text.slice(0, quotedLineLimit)}...` : text;
      diagnostics.push(warning('project/gate-weakening', relativePath, `Line ${index + 1} reads as relaxing a kit gate ("${quoted}"). Project rules may tighten kit rules and never relax them, so the kit rule still applies; reword or remove the line. This check matches wording and can be wrong.`));
    });
  }
  return diagnostics;
}

export async function projectOverlayLintDiagnostics({ targetPath, manifest, kitSkillNames }) {
  const indexText = await readOptional(path.join(targetPath, projectIndexPath));
  const { catalog } = await loadProjectCatalog({ targetPath, kitDelegateSlugs: new Set(), kitSkillNames });
  return [
    ...skillInvalidDiagnostics({ catalog }),
    ...await projectStandardDiagnostics({ targetPath, catalog }),
    ...await skillUnregisteredDiagnostics({ targetPath, indexText }),
    ...await layerTemplateDiagnostics({ targetPath }),
    ...extensionDiagnostics({ indexText, manifest }),
    ...await gateWeakeningDiagnostics({ targetPath })
  ];
}
