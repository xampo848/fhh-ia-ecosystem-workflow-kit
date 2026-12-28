// Doctor lint of the project overlay (.agents/project/**): what a project
// wrote there that no agent would notice is broken. Every finding is a
// warning. The Skills rows come from the one reader (project-catalog.mjs);
// the Delegates rows stay with doctor's projectCatalogDiagnostics.
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadProjectCatalog } from './project-catalog.mjs';
import { projectIndexPath, projectIndexTable, unquote } from './migration.mjs';
import { neutralInstructionPath, projectInstructionTemplateMarker } from './project-instructions.mjs';

const projectSkillsRoot = '.agents/project/skills';
const skillFileName = 'SKILL.md';
const layers = ['backend', 'frontend'];
// The project files that extend the router and the quality gate: the only
// places where a project rule can read as relaxing a kit gate.
const gateFiles = ['.agents/project/routing.md', '.agents/project/quality-gate.md'];
const quotedLineLimit = 80;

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

async function skillInvalidDiagnostics({ targetPath, kitSkillNames }) {
  const { catalog } = await loadProjectCatalog({ targetPath, kitDelegateSlugs: new Set(), kitSkillNames });
  if (!catalog) return [];
  const problems = catalog.problems.filter((problem) => problem.table === 'Skills');
  const diagnostics = problems.filter((problem) => problem.row === null)
    .map((problem) => warning('project/skill-invalid', projectIndexPath, `${problem.reason} No project skill can be read until the table is fixed.`));
  const rows = new Map();
  for (const problem of problems.filter((item) => item.row !== null)) rows.set(problem.row, [...(rows.get(problem.row) ?? []), problem.reason]);
  for (const [row, reasons] of rows) {
    diagnostics.push(warning('project/skill-invalid', projectIndexPath, `Skills row on line ${row}: ${reasons.join(' ')} Agents reach a project skill only through a valid row; fix the row or its file.`));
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
  return [
    ...await skillInvalidDiagnostics({ targetPath, kitSkillNames }),
    ...await skillUnregisteredDiagnostics({ targetPath, indexText }),
    ...await layerTemplateDiagnostics({ targetPath }),
    ...extensionDiagnostics({ indexText, manifest }),
    ...await gateWeakeningDiagnostics({ targetPath })
  ];
}
