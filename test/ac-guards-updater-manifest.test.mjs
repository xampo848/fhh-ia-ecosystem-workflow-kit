import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const copies = ['.agents/workflow-kit', 'templates/repo-overlay-fhh-ia-ecosystem-full/.agents/workflow-kit'];
const readJson = async (relativePath) => JSON.parse(await fs.readFile(path.join(root, relativePath), 'utf8'));

// The repository has no JSON-schema dependency: this checks the subset of
// JSON Schema that manifest.schema.json uses, and refuses any other keyword so
// the checker cannot pass a rule it does not understand.
const supported = new Set(['$schema', '$id', 'title', 'description', 'type', 'additionalProperties', 'required', 'properties', 'items', 'enum', 'pattern', 'const', 'anyOf', 'not']);
const typeOf = (value) => (Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value);
function check(schema, value, where, errors) {
  for (const keyword of Object.keys(schema)) if (!supported.has(keyword)) errors.push(`${where}: schema keyword "${keyword}" is not supported by this checker`);
  if ('const' in schema && value !== schema.const) errors.push(`${where}: must be ${JSON.stringify(schema.const)}`);
  // anyOf and not evaluate their subschemas into separate error lists.
  if (schema.anyOf) {
    const failing = schema.anyOf.filter((branch) => {
      const branchErrors = [];
      check(branch, value, where, branchErrors);
      return branchErrors.length > 0;
    });
    if (failing.length === schema.anyOf.length) errors.push(`${where}: matches none of the anyOf schemas`);
  }
  if (schema.not) {
    const notErrors = [];
    check(schema.not, value, where, notErrors);
    if (notErrors.length === 0) errors.push(`${where}: must not match the "not" schema`);
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${where}: ${JSON.stringify(value)} is not one of ${schema.enum.join(', ')}`);
  if (schema.type && typeOf(value) !== schema.type) {
    errors.push(`${where}: must be ${schema.type}`);
    return;
  }
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${where}: ${JSON.stringify(value)} does not match ${schema.pattern}`);
  if (schema.items && Array.isArray(value)) value.forEach((item, index) => check(schema.items, item, `${where}[${index}]`, errors));
  if (typeOf(value) === 'object') {
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${where}: missing required "${key}"`);
    for (const [key, child] of Object.entries(value)) {
      if (schema.properties?.[key]) check(schema.properties[key], child, `${where}.${key}`, errors);
      else if (schema.additionalProperties === false) errors.push(`${where}: "${key}" is not declared by the schema`);
      else if (typeof schema.additionalProperties === 'object') check(schema.additionalProperties, child, `${where}.${key}`, errors);
    }
  }
}

test('the checker rejects what the schema forbids (so a pass means something)', () => {
  const schema = { type: 'object', additionalProperties: false, required: ['a'], properties: { a: { const: '1' }, b: { type: 'array', items: { enum: ['x'] } }, c: { type: 'string', pattern: '^z' } } };
  const errors = [];
  check(schema, { b: ['y'], c: 'q', d: 1 }, '$', errors);
  assert.equal(errors.length, 4, errors.join('\n'));
});

test('the checker applies anyOf and not', () => {
  const schema = { anyOf: [{ not: { required: ['a'] } }, { properties: { a: { const: 1 } } }] };
  const cases = [
    [{}, 0],
    [{ a: 1 }, 0],
    [{ a: 2 }, 1]
  ];
  for (const [value, expected] of cases) {
    const errors = [];
    check(schema, value, '$', errors);
    assert.equal(errors.length, expected, `${JSON.stringify(value)}: ${errors.join('\n')}`);
  }
});

// Shared folders AC-1: the schema accepts and rejects the same shared entries
// as the loader (test/kit-manifest.test.mjs): only a folder entry, only true.
test('AC-1: the schema rejects shared on a file entry or with false, as the loader does, and accepts the real manifest', async () => {
  const folder = copies[0];
  const [schema, manifest] = await Promise.all([readJson(`${folder}/manifest.schema.json`), readJson(`${folder}/manifest.json`)]);
  const withEntry = (entry) => ({ ...manifest, paths: [...manifest.paths, entry] });
  const cases = [
    ['the real manifest', manifest, false],
    ['shared on a file entry', withEntry({ path: 'AGENTS.md', class: 'adapter', shared: true }), true],
    ['shared false on a folder entry', withEntry({ path: '.claude/agents/', class: 'derived', shared: false }), true]
  ];
  for (const [label, value, rejected] of cases) {
    const errors = [];
    check(schema, value, '$', errors);
    assert.equal(errors.length > 0, rejected, `${label}: ${errors.join('\n')}`);
  }
});

// Updater AC-16: the manifest the CLI reads matches its schema, in both copies.
test('AC-16: manifest.json validates against manifest.schema.json in the kit and in the overlay, and the copies are identical', async () => {
  const [kitSchema, overlaySchema] = await Promise.all(copies.map((folder) => fs.readFile(path.join(root, folder, 'manifest.schema.json'), 'utf8')));
  assert.equal(overlaySchema, kitSchema, 'both manifest.schema.json copies are byte-identical');
  for (const folder of copies) {
    const [schema, manifest] = await Promise.all([readJson(`${folder}/manifest.schema.json`), readJson(`${folder}/manifest.json`)]);
    const errors = [];
    check(schema, manifest, '$', errors);
    assert.deepEqual(errors, [], `${folder}\n${errors.join('\n')}`);
    const undeclared = Object.keys(manifest).filter((key) => !(key in schema.properties));
    assert.deepEqual(undeclared, [], `${folder}: every top-level key of the manifest is declared by the schema`);
    for (const key of schema.required) assert.ok(key in schema.properties, `${folder}: required "${key}" is declared`);
  }
});
