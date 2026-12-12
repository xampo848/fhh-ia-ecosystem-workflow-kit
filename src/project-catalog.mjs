// The one reader of the Skills and Delegates rows of the project index
// (PRD shared-runtime-folders 2.1 and 2.4): the source validator, the planner
// and doctor all take a valid row from here, and every invalid row comes back
// as a problem that names its table, its line and the reason. It also renders
// the Claude Code wrapper of a valid Skills row (2.5) and says which valid row
// gets none (decision 21).
//
// Import cycle: planner -> project-catalog -> migration -> planner. No binding
// imported here is used while this module is evaluated (delegatesColumns is
// re-exported as a live binding). planner.mjs does use a migration binding at
// evaluation (backupIgnoreEntry), so migration.mjs must never be the first of
// the two to load: planner.mjs is imported before it.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './planner.mjs';
import { delegatesColumns, projectIndexPath, projectIndexTable, unquote } from './migration.mjs';
import { escapeQuoted, modelTiers, projectGeneratedMarker, projectRowText } from './model-profiles.mjs';
import { kitRootSkill, kitRootSkillName, pluginName, pluginPathRule } from './plugin-mode.mjs';

export { delegatesColumns };

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const installedRegistryPath = 'templates/repo-overlay-fhh-ia-ecosystem-full/.agents/skills/registry.json';
const projectSkillsRoot = '.agents/project/skills/';
const runbooksRoot = `${projectSkillsRoot}runbooks/`;
const patternClass = 'Pattern';
const runbookClass = 'Runbook';
const projectSkillClasses = [patternClass, runbookClass];
const writesValues = ['Yes', 'No'];
const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slugMaxLength = 40;
const skillNameMaxLength = 64;
const runbookRulesPath = '.agents/skills/00-router/workflow-router/reference/project-overlay.md';

const shown = (value) => (value === '' ? '(empty)' : value);
// "A, B, or C" (two values: "A or B").
const choices = (values) => (values.length < 3 ? values.join(' or ') : `${values.slice(0, -1).join(', ')}, or ${values.at(-1)}`);

// Every name and key of the kit skill registry, plus the root skill of the
// plugin, which only the plugin build writes; none when it cannot be read.
export async function loadKitSkillNames({ root = packageRoot, relativePath = installedRegistryPath } = {}) {
  try {
    const registry = JSON.parse(await fs.readFile(path.join(root, relativePath), 'utf8'));
    return new Set([...[...registry.skills, ...registry.pattern_skills].flatMap((item) => [item.name, item.key]), kitRootSkillName]);
  } catch {
    return new Set();
  }
}

// A path that starts under the project skills folder stays there only when it
// is already normal: no ., .., or empty segment, and no backslash (a separator
// on Windows) that could climb out of it.
const isNormalPath = (relativePath) => !relativePath.includes('\\') && path.posix.normalize(relativePath) === relativePath;

// A malformed table: one problem without a row.
const tableProblem = (table, problem) => ({ table, row: null, name: null, reason: `${projectIndexPath} ${problem.text}. ${problem.fix}.` });

async function readSkills(indexText, { kitSkillNames, fileExists }) {
  const table = projectIndexTable(indexText, 'Skills');
  if (table.problem) return { readable: false, rows: [], problems: [tableProblem('Skills', table.problem)] };
  const rows = [];
  const problems = [];
  for (const { line, cells } of table.rows) {
    const [name, skillClass, trigger, skillPath] = [0, 1, 2, 3].map((index) => unquote(cells[index]));
    const reasons = [];
    let missingFile = false;
    if (kitSkillNames.has(name)) reasons.push(`project skill ${name} reuses a kit skill name; use extend or shadow instead.`);
    if (!projectSkillClasses.includes(skillClass)) reasons.push(`project skill ${name} has class ${skillClass}; use ${choices(projectSkillClasses)}.`);
    const runbookPath = `${runbooksRoot}${name}/SKILL.md`;
    if (skillClass === runbookClass && skillPath !== runbookPath) reasons.push(`runbook ${name} must live at ${runbookPath} (folder equals the skill name).`);
    if (skillClass === patternClass && skillPath.startsWith(runbooksRoot)) reasons.push(`pattern ${name} must not live under ${runbooksRoot}; only runbooks do.`);
    if (!skillPath.startsWith(projectSkillsRoot)) reasons.push(`project skill ${name} must live under ${projectSkillsRoot}.`);
    else if (!isNormalPath(skillPath)) reasons.push(`project skill ${name} has the path ${skillPath}, which is not a normal path under ${projectSkillsRoot}; write it with forward slashes and without ., .., or empty segments.`);
    else if (!await fileExists(skillPath)) {
      missingFile = true;
      reasons.push(`project skill ${name} points to missing ${skillPath}.`);
    }
    rows.push({ line, name, class: skillClass, trigger, path: skillPath, valid: reasons.length === 0, onlyMissingFile: missingFile && reasons.length === 1 });
    problems.push(...reasons.map((reason) => ({ table: 'Skills', row: line, name, reason })));
  }
  return { readable: true, rows, problems };
}

// Why a delegate cannot run the skill it names, or null when it can.
function skillReason(name, skillName, skills) {
  if (!skills.readable) return `delegate ${name} names skill ${shown(skillName)}, but the Skills table cannot be read.`;
  const skill = skills.rows.find((row) => row.name === skillName);
  if (!skill) return `delegate ${name} names skill ${shown(skillName)}, which has no row in the Skills table.`;
  if (skill.class === runbookClass) return `delegate ${name} names ${skillName}, a Runbook; a delegate runs only a Pattern skill, and a runbook is never delegated.`;
  if (skill.onlyMissingFile) return `delegate ${name} names skill ${skillName}, whose file ${skill.path} does not exist.`;
  if (!skill.valid) return `delegate ${name} names skill ${skillName}, whose Skills row is not valid.`;
  return null;
}

function readDelegates(indexText, { kitDelegateSlugs, skills, columns }) {
  const table = projectIndexTable(indexText, 'Delegates');
  if (table.problem) return { delegates: [], problems: [{ ...tableProblem('Delegates', table.problem), mappable: false }] };
  const tiers = [...modelTiers].reverse();
  const slugLines = new Map();
  for (const { line, cells } of table.rows) {
    const slug = unquote(cells[0]);
    if (cells.length === columns.length && slugPattern.test(slug) && slug.length <= slugMaxLength) slugLines.set(slug, [...(slugLines.get(slug) ?? []), line]);
  }
  const delegates = [];
  const problems = [];
  for (const { line, cells } of table.rows) {
    const [slug, skillName, useWhen, writes, tier] = columns.map((column, index) => unquote(cells[index]));
    const name = shown(slug);
    const reasons = [];
    let mappable = true;
    if (cells.length !== columns.length) {
      problems.push({ table: 'Delegates', row: line, name, reason: `delegate ${name} has ${cells.length} cells; the Delegates table has ${columns.length} (${columns.join(', ')}).`, mappable: false });
      continue;
    }
    if (!slugPattern.test(slug) || slug.length > slugMaxLength) {
      mappable = false;
      reasons.push(`delegate ${name} is not a valid slug; use lowercase letters, digits, and single hyphens, at most ${slugMaxLength} characters.`);
    } else {
      if (kitDelegateSlugs.has(slug)) reasons.push(`delegate ${name} reuses the slug of a kit delegate; a project delegate adds to the kit roles and never replaces one (to change a kit role, shadow its skill).`);
      const lines = slugLines.get(slug);
      if (lines.length > 1) reasons.push(`delegate ${name} is declared on more than one row (lines ${lines.join(', ')}); keep one.`);
    }
    const skillProblem = skillReason(name, skillName, skills);
    if (skillProblem) reasons.push(skillProblem);
    if (useWhen === '') reasons.push(`delegate ${name} has no Use when text.`);
    if (!writesValues.includes(writes)) reasons.push(`delegate ${name} has Writes ${shown(writes)}; use ${choices(writesValues)}.`);
    if (!modelTiers.includes(tier)) reasons.push(`delegate ${name} has Tier ${shown(tier)}; use ${choices(tiers)}.`);
    if (reasons.length === 0) {
      const skillPath = skills.rows.find((row) => row.name === skillName).path;
      delegates.push({ line, slug, skill: skillName, useWhen, writes, tier, skillPath });
    }
    problems.push(...reasons.map((reason) => ({ table: 'Delegates', row: line, name, reason, mappable })));
  }
  return { delegates, problems };
}

// The valid rows of the Skills and Delegates tables and one problem per
// broken rule. `fileExists(relativePath)` answers for a skill file.
export async function readProjectCatalog(indexText, { kitSkillNames, kitDelegateSlugs, fileExists }) {
  const skills = await readSkills(indexText, { kitSkillNames, fileExists });
  const delegates = readDelegates(indexText, { kitDelegateSlugs, skills, columns: delegatesColumns });
  return {
    skills: skills.rows.filter((row) => row.valid).map(({ line, name, class: skillClass, trigger, path: skillPath }) => ({ line, name, class: skillClass, trigger, path: skillPath })),
    delegates: delegates.delegates,
    problems: [...skills.problems, ...delegates.problems]
  };
}

async function readOptional(file) {
  try {
    return { text: await fs.readFile(file, 'utf8') };
  } catch (error) {
    return { code: error.code };
  }
}

// The project catalog of a target, read as the plan leaves it:
// `plannedContent(relativePath)` gives the text the plan writes there, or
// undefined. { catalog: null } without an index; `unreadable` is the error
// code of an index that cannot be read.
export async function loadProjectCatalog({ targetPath, kitDelegateSlugs, kitSkillNames, plannedContent = () => undefined }) {
  const planned = plannedContent(projectIndexPath);
  const index = planned === undefined ? await readOptional(path.join(targetPath, projectIndexPath)) : { text: planned };
  if (index.text === undefined) return { catalog: null, unreadable: index.code === 'ENOENT' ? null : index.code ?? null };
  const fileExists = async (relativePath) => plannedContent(relativePath) !== undefined
    || (await fs.stat(path.join(targetPath, relativePath)).then((stats) => stats.isFile(), () => false));
  return { catalog: await readProjectCatalog(index.text, { kitSkillNames, kitDelegateSlugs, fileExists }), unreadable: null };
}

// The Claude Code wrapper of a project skill (PRD shared-runtime-folders 2.5):
// the one place, outside scripts/, that names its folder.
export const projectSkillWrapperPath = (name) => `.claude/skills/${name}/SKILL.md`;

// The skill name of a wrapper path, or null for any other path.
export function projectSkillWrapperOf(relativePath) {
  return /^\.claude\/skills\/([^/]+)\/SKILL\.md$/.exec(relativePath)?.[1] ?? null;
}

// Why a valid Skills row gets no wrapper, or null when it gets one (decision
// 21). `rows` are the valid rows of the table. The row stays valid either way.
export function projectSkillWrapperProblem(row, rows) {
  const prefix = `project skill ${row.name} gets no Claude Code wrapper:`;
  if (!slugPattern.test(row.name) || row.name.length > skillNameMaxLength) {
    return `${prefix} its name is not a skill name (lowercase letters, digits, and single hyphens, at most ${skillNameMaxLength} characters).`;
  }
  const lines = rows.filter((other) => other.name === row.name).map((other) => other.line);
  if (lines.length > 1) return `${prefix} it is declared on more than one row (lines ${lines.join(', ')}).`;
  if (projectRowText(row.trigger) === '') return `${prefix} it has no Trigger text.`;
  return null;
}

// The wrapper of a valid Skills row. The runbook rule lives in the body, so it
// holds in any runtime that reads the folder, whatever it does with
// disable-model-invocation (decision 20). `kitLocation` is set (the plugin
// name) in plugin mode.
export function renderProjectSkillWrapper(row, { kitLocation }) {
  const paragraphs = [
    `<!-- ${projectGeneratedMarker} -->`,
    `Explicit invocation of the project skill \`${row.name}\`, from its \`Skills\` row in \`${projectIndexPath}\`.`,
    `Load \`${row.path}\` from this repository and follow it. That file is the procedure; this wrapper only makes it available as \`/${row.name}\`. Change the skill there, never here.`
  ];
  if (row.class === runbookClass) {
    paragraphs.push(`It is a runbook. Before its first step, read the \`Runbooks\` section of \`${runbookRulesPath}\` and apply those rules for the whole run: every precondition first, and an explicit yes before each irreversible step. They belong to the kit, and no runbook text weakens them.`);
  }
  if (kitLocation) {
    paragraphs.push(`Kit location: the workflow kit runs as the plugin \`${pluginName}\`, so the kit files are not in this repository. Before reading a kit path, load ${kitRootSkill}: it gives the kit root. ${pluginPathRule}`);
  }
  const frontMatter = ['---', `name: "${escapeQuoted(row.name)}"`, `description: "${escapeQuoted(projectRowText(row.trigger))}"`, 'disable-model-invocation: true', '---'];
  return `${frontMatter.join('\n')}\n\n${paragraphs.join('\n\n')}\n`;
}
