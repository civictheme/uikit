/**
 * Refreshes the VALUES in the committed Figma export fixtures from the
 * current token source, so a colour changed in code does not need a Figma
 * import and re-export before the Figma gates pass.
 *
 * Values only. Everything else an export carries stays exactly as Figma
 * wrote it: com.figma.variableId, scopes, codeSyntax, the float32 formatting
 * of untouched values and the file layout. A changed value is written in the
 * form the build emits for Figma's import.
 *
 * Structure must come from Figma: if the variable set, a scope or a
 * codeSyntax differs from what the build would emit, this fails, writes
 * nothing, and a real export is needed.
 *
 * Trade-off: after a refresh the fixtures still prove the emitted files match
 * an export's structure, but no longer that Figma accepted the new values.
 * Replace them with a true export from time to time.
 *
 * CLI: node tests/refresh-figma-fixtures.mjs [--check] [--structure]
 *   --check      report what would change and exit 1 if anything would
 *   --structure  also add the variables the token source added and remove
 *                the ones it removed. For a change to the token set made in
 *                code, ahead of the Figma export that will replace the
 *                fixtures. A renamed variable is removed and added, so it
 *                loses its com.figma.variableId.
 */
import fs from 'fs';
import path from 'path';
import { PACKAGE_DIR, TOKENS_DIR } from '../build/lib.mjs';
import { figmaDoc } from '../build/emit.mjs';
import { loadSource } from '../build/source.mjs';

const FIXTURES = path.join(PACKAGE_DIR, 'tests', 'fixtures', 'figma-export');
const check = process.argv.includes('--check');
const structure = process.argv.includes('--structure');

function flattenDoc(doc) {
  const map = new Map();
  const walk = (node, segments) => {
    if (node && typeof node === 'object' && '$value' in node) {
      map.set(segments.join('/'), node);
      return;
    }
    if (node && typeof node === 'object') {
      Object.entries(node).forEach(([key, child]) => {
        if (!key.startsWith('$')) walk(child, [...segments, key]);
      });
    }
  };
  walk(doc, []);
  return map;
}

const byteKey = (components) => components.map((channel) => Math.round(channel * 255)).join(',');
const round6 = (value) => Math.round(value * 1e6) / 1e6;

function sameValue(a, b) {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return byteKey(a.components) === byteKey(b.components) && round6(a.alpha) === round6(b.alpha) && a.hex === b.hex;
}

const describe = (value) => (typeof value === 'string' ? value : `${value.hex}${round6(value.alpha) === 1 ? '' : `/alpha ${round6(value.alpha)}`}`);

const { tree, lookups } = loadSource(TOKENS_DIR);
const problems = [];
const changes = [];
const outputs = [];

[['light', 'Light'], ['dark', 'Dark']].forEach(([mode, modeName]) => {
  const file = path.join(FIXTURES, `${modeName}.tokens.json`);
  const fixture = JSON.parse(fs.readFileSync(file, 'utf-8'));
  const fixtureFlat = flattenDoc(fixture);
  const emittedFlat = flattenDoc(figmaDoc(tree, mode, lookups));

  fixtureFlat.forEach((node, name) => {
    if (emittedFlat.has(name)) return;
    if (!structure) {
      problems.push(`${mode}: "${name}" is in the fixture but no longer emitted`);
      return;
    }
    const segments = name.split('/');
    const groups = [fixture];
    segments.slice(0, -1).forEach((segment) => groups.push(groups.at(-1)[segment]));
    delete groups.at(-1)[segments.at(-1)];
    // Drop the groups the removal left empty.
    for (let i = groups.length - 1; i > 0 && !Object.keys(groups[i]).length; i -= 1) delete groups[i - 1][segments[i - 1]];
    changes.push(`${mode}: ${name} removed`);
  });
  emittedFlat.forEach((node, name) => {
    let target = fixtureFlat.get(name);
    if (!target && structure) {
      // A variable the token source added: stored as the build emits it. It
      // carries no com.figma.variableId until a Figma export replaces it.
      const segments = name.split('/');
      let group = fixture;
      segments.slice(0, -1).forEach((segment) => {
        group[segment] = group[segment] ?? {};
        group = group[segment];
      });
      group[segments.at(-1)] = structuredClone(node);
      changes.push(`${mode}: ${name} added as ${describe(node.$value)}`);
      return;
    }
    if (!target) {
      problems.push(`${mode}: "${name}" is emitted but not in the fixture`);
      return;
    }
    ['com.figma.scopes', 'com.figma.codeSyntax'].forEach((key) => {
      if (JSON.stringify(node.$extensions?.[key]) !== JSON.stringify(target.$extensions?.[key])) problems.push(`${mode}: "${name}" ${key} differs from the fixture`);
    });
    if (!sameValue(node.$value, target.$value)) {
      changes.push(`${mode}: ${name} ${describe(target.$value)} -> ${describe(node.$value)}`);
      target.$value = structuredClone(node.$value);
    }
  });
  // The export layout: 2-space indent, no trailing newline.
  outputs.push([file, JSON.stringify(fixture, null, 2)]);
});

if (problems.length) {
  console.error(`Figma fixture refresh FAILED, nothing written (${problems.length} problems) — the variable set, scopes or codeSyntax changed, which needs a real export from Figma:`);
  problems.forEach((problem) => console.error(`  - ${problem}`));
  process.exit(1);
}

if (!changes.length) {
  console.log('Figma fixtures already match the token source — nothing to refresh.');
  process.exit(0);
}

if (!check) outputs.forEach(([file, content]) => fs.writeFileSync(file, content));
console.log(`${check ? 'Figma fixtures are stale' : 'Refreshed the Figma fixtures'}: ${changes.length} ${changes.length === 1 ? 'value' : 'values'}${check ? ' would change' : ' updated from the token source (not from a Figma export)'}:`);
changes.forEach((change) => console.log(`  - ${change}`));
process.exit(check ? 1 : 0);
