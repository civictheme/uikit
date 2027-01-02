/**
 * Standard outputs gate: dist/color.tokens.json and dist/color.resolver.json.
 *
 * 1. Token file: every token is in it, each with a `$value` that is a
 *    2025.10 colour object or an alias, a `color` type from its root group,
 *    its description as `$description`, and no `$extensions`.
 * 2. Resolver document: the required properties of the Resolver Module
 *    2025.10, every reference in `resolutionOrder` pointing at a set or a
 *    modifier, and a `mode` modifier with one context per mode.
 * 3. Resolution: resolving the document for each mode, as the Resolver
 *    Module defines, equals dist/resolved.<mode>.json.
 * 4. Invalid input is rejected.
 *
 * Requires a current dist (npm run dist).
 */
import fs from 'fs';
import path from 'path';
import { MODES, PACKAGE_DIR, TOKENS_DIR, flattenTree, isAlias } from '../build/lib.mjs';
import { loadSource } from '../build/source.mjs';
import { DTCG_VERSION, MODIFIER, resolveDocument } from '../build/dtcg.mjs';

const DIST = path.join(PACKAGE_DIR, 'dist');
const failures = [];
const expect = (label, condition, detail = '') => {
  if (!condition) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(DIST, file), 'utf-8'));

const tokens = readJson('color.tokens.json');
const resolver = readJson('color.resolver.json');
const { docs } = loadSource(TOKENS_DIR);
const source = docs.color.tokens;

// --- 1. The token file.
const flat = flattenTree(tokens);
expect('every token is in the token file', JSON.stringify(Object.keys(flat)) === JSON.stringify(Object.keys(source)), `${Object.keys(flat).length} vs ${Object.keys(source).length}`);
expect('the root group states the type', tokens.color?.$type === 'color');
Object.entries(flat).forEach(([tokenPath, token]) => {
  const value = token.$value;
  const validColour = value && typeof value === 'object' && value.colorSpace === 'srgb'
    && Array.isArray(value.components) && value.components.length === 3
    && value.components.every((channel) => typeof channel === 'number' && channel >= 0 && channel <= 1)
    && (value.alpha === 0 || value.alpha === 1) && /^#[0-9a-f]{6}$/.test(value.hex);
  expect(`${tokenPath}: $value is a colour object or an alias`, isAlias(value) || validColour, JSON.stringify(value));
  expect(`${tokenPath}: no $extensions`, !('$extensions' in token));
  expect(`${tokenPath}: description carried as $description`, token.$description === source[tokenPath].description);
});

// --- 2. The resolver document.
expect('version', resolver.version === DTCG_VERSION, resolver.version);
expect('resolutionOrder is a list', Array.isArray(resolver.resolutionOrder) && resolver.resolutionOrder.length === 2);
(resolver.resolutionOrder ?? []).forEach((item) => {
  const match = /^#\/(sets|modifiers)\/(.+)$/.exec(item.$ref ?? '');
  expect(`resolutionOrder reference ${item.$ref} points at a set or a modifier`, Boolean(match && resolver[match[1]]?.[match[2]]));
});
Object.entries(resolver.sets ?? {}).forEach(([name, set]) => {
  expect(`set ${name} has sources`, Array.isArray(set.sources) && set.sources.length > 0);
  set.sources.filter((entry) => '$ref' in entry).forEach((entry) => {
    expect(`set ${name} references a file next to the resolver document`, fs.existsSync(path.join(DIST, entry.$ref)), entry.$ref);
  });
});
const modifier = resolver.modifiers?.[MODIFIER];
expect('the mode modifier has one context per mode', JSON.stringify(Object.keys(modifier?.contexts ?? {})) === JSON.stringify(MODES));
expect('the default context is the first mode', modifier?.default === MODES[0]);
expect('the default context adds nothing', modifier?.contexts[MODES[0]].length === 0);
const darkStated = Object.keys(source).filter((tokenPath) => 'dark' in source[tokenPath]);
const darkContext = flattenTree(modifier?.contexts.dark[0] ?? {});
expect('the dark context states the tokens with a dark value', JSON.stringify(Object.keys(darkContext)) === JSON.stringify(darkStated), `${Object.keys(darkContext).length} vs ${darkStated.length}`);

// --- 3. Resolution.
const loadFile = (ref) => readJson(ref);
MODES.forEach((mode) => {
  const resolved = resolveDocument(resolver, loadFile, { [MODIFIER]: mode });
  expect(`resolving for ${mode} equals dist/resolved.${mode}.json`, JSON.stringify(resolved) === JSON.stringify(readJson(`resolved.${mode}.json`)));
});
expect('no input resolves the default mode', JSON.stringify(resolveDocument(resolver, loadFile)) === JSON.stringify(readJson(`resolved.${MODES[0]}.json`)));

// --- 4. Rejections.
const rejects = (label, fn, messagePart) => {
  try {
    fn();
    failures.push(`${label}: expected a throw`);
  } catch (error) {
    if (!error.message.includes(messagePart)) failures.push(`${label}: wrong reason (wanted "${messagePart}"): ${error.message}`);
  }
};
rejects('unknown modifier', () => resolveDocument(resolver, loadFile, { theme: 'dark' }), 'Unknown modifier');
rejects('unknown context', () => resolveDocument(resolver, loadFile, { [MODIFIER]: 'dim' }), 'no context');
rejects('wrong version', () => resolveDocument({ ...resolver, version: '2024.01' }, loadFile), 'version');
rejects('bad reference', () => resolveDocument({ ...resolver, resolutionOrder: [{ $ref: '#/sets/nope' }] }, loadFile), 'Invalid reference');

if (failures.length) {
  console.error(`Standard outputs validation FAILED (${failures.length} problems):`);
  failures.slice(0, 40).forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log(`Standard outputs validation passed: color.tokens.json carries ${Object.keys(flat).length} tokens as ${DTCG_VERSION} colour values and aliases with no extensions; color.resolver.json resolves ${MODES.join(' and ')} to the values in dist/resolved.*.json (${darkStated.length} tokens state a dark value).`);
