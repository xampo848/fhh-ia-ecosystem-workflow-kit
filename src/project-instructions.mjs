// Project instructions (quality gate, backend, frontend) live in a neutral,
// project-owned location: .agents/project/<name>.md (roadmap D-29). Runtimes
// that load instructions from their own folder get a generated wrapper; today
// that is GitHub Copilot's .github/instructions/<name>.instructions.md, which
// keeps its applyTo so automatic loading by glob is not lost. The quality gate
// wrapper carries the kit default first and the project additions after it.
import fs from 'node:fs/promises';
import path from 'node:path';
import { updateAdvice } from './plugin-mode.mjs';

export const projectInstructionNames = ['quality-gate', 'backend', 'frontend'];
export const projectInstructionTemplateMarker = '<!-- workflow-kit:project-instructions:template -->';
// Frontmatter used when a project has no Copilot file yet. The globs of a
// layer come from its Standards row in the project index; without a row, from
// the front matter of its Copilot file. A layer with neither gets no copy.
const defaultFrontmatter = { 'quality-gate': 'applyTo: "**"' };

export const neutralInstructionPath = (name) => `.agents/project/${name}.md`;
export const copilotWrapperPath = (name) => `.github/instructions/${name}.instructions.md`;
// The kit default quality gate; the project file only adds to it.
export const kitQualityGatePath = '.agents/delegation/quality-gate.md';

// The front matter Copilot reads: every glob in one quoted string.
export const applyToFrontmatter = (globs) => `applyTo: "${globs.join(',')}"`;

const generatedNote = (name) => (name === 'quality-gate'
  ? `<!-- Generated from ${kitQualityGatePath} and ${neutralInstructionPath(name)} by workflow-kit. Edit the project file, not this one. -->`
  : `<!-- Generated from ${neutralInstructionPath(name)} by workflow-kit. Edit that file, not this one. -->`);
const generatedNotePattern = /<!-- Generated from \.agents\/[a-z/-]+\.md( and \.agents\/[a-z/-]+\.md)? by workflow-kit\./;
const frontmatterPattern = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;

// The frontmatter is kept verbatim: projects write applyTo as a string or as a
// YAML list, and rewriting it could change which files load the instructions.
export function splitWrapper(content) {
  const match = content.match(frontmatterPattern);
  const frontmatter = match ? match[1] : null;
  const rest = match ? content.slice(match[0].length) : content;
  const generated = generatedNotePattern.test(rest);
  const body = rest.replace(new RegExp(`^\\s*${generatedNotePattern.source}[^\\n]*-->\\n`), '').replace(/^\n+/, '');
  return { frontmatter, body, generated };
}

export function renderCopilotWrapper(name, neutralContent, frontmatter = defaultFrontmatter[name]) {
  return `---\n${frontmatter}\n---\n\n${generatedNote(name)}\n\n${neutralContent.replace(/^\n+/, '')}`;
}

// Body of the generated wrapper: the project file, or for the quality gate the
// kit default followed by the project additions. A template placeholder is no
// content of the project.
export function wrapperBody(name, neutral, kitDefault = null) {
  const own = neutral && !neutral.includes(projectInstructionTemplateMarker) ? neutral : null;
  if (name !== 'quality-gate' || !kitDefault) return own;
  return own ? `${kitDefault.trimEnd()}\n\n${own.replace(/^\n+/, '')}` : kitDefault;
}

// A Copilot file without the generated note on the path of a layer whose copy
// only a Standards row makes (stack) is the project's own (shared folder,
// kit-boundary.md). The files of projectInstructionNames migrate instead.
export function isOwnCopilotFile(name, content) {
  return content !== null && !projectInstructionNames.includes(name) && !splitWrapper(content).generated;
}

async function readOptional(file) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// State of each project instruction in a target repository:
// - migratedContent: body of a hand-written Copilot wrapper that must become
//   the neutral file because no neutral file exists yet;
// - frontmatter: the Copilot frontmatter (applyTo) to keep on the generated copy;
// - kitDefault: the installed kit default (quality gate only).
export async function inspectProjectInstructions({ targetPath, names = projectInstructionNames }) {
  const result = {};
  for (const name of names) {
    const kitDefault = name === 'quality-gate' ? await readOptional(path.join(targetPath, kitQualityGatePath)) : null;
    const neutral = await readOptional(path.join(targetPath, neutralInstructionPath(name)));
    const wrapper = await readOptional(path.join(targetPath, copilotWrapperPath(name)));
    const parsed = wrapper === null ? null : splitWrapper(wrapper);
    result[name] = {
      neutral,
      wrapper,
      frontmatter: parsed?.frontmatter ?? defaultFrontmatter[name] ?? null,
      kitDefault,
      migratedContent: neutral === null && parsed && !parsed.generated && parsed.body.trim().length > 0 ? parsed.body : null
    };
  }
  return result;
}

// Wrapper operations for runtimes that need one. `neutralContents` holds the
// content each neutral file will have after the plan is applied, and
// `kitQualityGate` the kit default quality gate after it. `standards` are the
// valid Standards rows: the globs of a layer row win over the front matter of
// the Copilot file, and a layer outside projectInstructionNames (stack) gets a
// copy only with a row. `keptCopies` are the layers of that kind without a
// valid row whose copy the install records: it stays in the plan as it is, so
// it is live wherever the copy of backend is.
export function planCopilotWrappers({ targetPath, inspection, neutralContents, kitQualityGate = null, backupMode, standards = [], keptCopies = [] }) {
  const layerGlobs = new Map(standards.filter((row) => row.kind === 'layer').map((row) => [row.source, row.globs]));
  const operations = [];
  for (const name of new Set([...projectInstructionNames, ...layerGlobs.keys(), ...keptCopies])) {
    const body = wrapperBody(name, neutralContents[name], kitQualityGate);
    const state = inspection[name];
    const frontmatter = layerGlobs.has(name) ? applyToFrontmatter(layerGlobs.get(name)) : state.frontmatter;
    // A template placeholder or a layer without a glob is not worth a wrapper.
    if (!body || !frontmatter) continue;
    const content = keptCopies.includes(name) ? state.wrapper : renderCopilotWrapper(name, body, frontmatter);
    const relativePath = copilotWrapperPath(name);
    const base = { relativePath, targetFile: path.join(targetPath, relativePath), sourcePath: null, content };
    if (state.wrapper === null) operations.push({ ...base, operation: 'create' });
    else if (state.wrapper === content) operations.push({ ...base, operation: 'unchanged' });
    else operations.push({ ...base, operation: backupMode === 'none' ? 'overwrite_no_backup' : 'overwrite_with_backup' });
  }
  return operations;
}

function warning(code, relativePath, message) {
  return { code, path: relativePath, message, severity: 'warning' };
}

export async function projectInstructionDiagnostics({ targetPath, runtimes = [], kitQualityGate = null }) {
  const diagnostics = [];
  const inspection = await inspectProjectInstructions({ targetPath });
  for (const name of projectInstructionNames) {
    const state = inspection[name];
    if (state.migratedContent !== null) {
      diagnostics.push(warning('project-instructions/not-migrated', copilotWrapperPath(name), `Project rules still live only in the Copilot folder, so other runtimes skip them. Run ${updateAdvice(targetPath)} to copy them to ${neutralInstructionPath(name)} and regenerate this file from it.`));
      continue;
    }
    const expected = wrapperBody(name, state.neutral, kitQualityGate ?? state.kitDefault);
    if (expected !== null && state.wrapper !== null && runtimes.includes('copilot')) {
      const parsed = splitWrapper(state.wrapper);
      if (parsed.generated && parsed.body.trim() !== expected.trim()) {
        diagnostics.push(warning('project-instructions/wrapper-stale', copilotWrapperPath(name), `Differs from ${neutralInstructionPath(name)}. Run ${updateAdvice(targetPath)} to regenerate it; edit the neutral file, never the wrapper.`));
      }
    }
  }
  // No warning for a missing project quality gate: the kit default always
  // applies and the project file only adds to it.
  return diagnostics;
}
