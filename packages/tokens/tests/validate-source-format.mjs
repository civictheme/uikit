/**
 * Token file format gate.
 *
 * 1. The committed tokens/color.json and tokens/color.meta.json, read through
 *    source.mjs, produce every dist file byte-for-byte: the variables
 *    stylesheet, the Figma mode files, the resolved maps and the name map.
 * 2. The mapping file's `emit: false` set is the set of tokens that ship no
 *    custom property.
 * 3. Both files are in their committed serialisation.
 * 4. Invalid files are rejected with the problem stated.
 *
 * Exits non-zero on any failure.
 */
import fs from 'fs';
import path from 'path';
import { MODES, PACKAGE_DIR, flattenTree } from '../build/lib.mjs';
import { resolveTree } from '../build/model.mjs';
import { CSS_BANNER, cssForMode, figmaDoc, nameMapFor, hasNoCssName } from '../build/emit.mjs';
import { loadSource } from '../build/source.mjs';
import { serialiseTokenFile, serialiseMetaFile, tokenFileProblems, metaFileProblems, treeFromTokenFile } from '../build/format.mjs';

const TOKENS_DIR = path.join(PACKAGE_DIR, 'tokens');
const DIST = path.join(PACKAGE_DIR, 'dist');
const failures = [];
const read = (file) => fs.readFileSync(file, 'utf-8');

// --- 1. Byte-identical outputs.
const { tree, meta, lookups, docs } = loadSource(TOKENS_DIR);
const resolved = resolveTree(tree);
const names = { nameFor: lookups.nameFor, scopesFor: lookups.scopesFor };
const outputs = {
  'css/variables.css': `${CSS_BANNER}${cssForMode(tree, resolved, 'light')}\n${cssForMode(tree, resolved, 'dark')}`,
  'figma/name-map.json': `${JSON.stringify(nameMapFor(tree, lookups.nameFor), null, 2)}\n`,
};
MODES.forEach((mode) => {
  outputs[`figma/${mode}.tokens.json`] = `${JSON.stringify(figmaDoc(tree, mode, names), null, 2)}\n`;
  outputs[`resolved.${mode}.json`] = `${JSON.stringify(resolved[mode], null, 2)}\n`;
});
Object.entries(outputs).forEach(([file, text]) => {
  if (read(path.join(DIST, file)) !== text) failures.push(`dist/${file} differs from the output built from tokens/color.json`);
});

// --- 2. The emit flag.
Object.keys(flattenTree(tree)).forEach((tokenPath) => {
  if (lookups.isEmitted(tokenPath) === hasNoCssName(tokenPath)) {
    failures.push(`${tokenPath}: the mapping file's "emit" disagrees with the tokens that ship a custom property`);
  }
});

// --- 3. Committed serialisation.
if (read(path.join(TOKENS_DIR, 'color.json')) !== serialiseTokenFile(docs.color)) {
  failures.push('tokens/color.json is not in its committed serialisation (one token per line)');
}
if (read(path.join(TOKENS_DIR, 'color.meta.json')) !== serialiseMetaFile(meta)) {
  failures.push('tokens/color.meta.json is not in its committed serialisation (one token per line)');
}
Object.keys(docs.color.tokens).forEach((tokenPath) => {
  if (!meta[tokenPath]) failures.push(`${tokenPath}: no mapping entry (every shipped token states its Figma scopes)`);
});

// --- 4. Rejections.
const base = () => ({ version: 2, modes: ['light', 'dark'], tokens: { 'color.palette.a': { light: '#000000' } } });
const rejects = (label, mutate, expected) => {
  const doc = base();
  mutate(doc);
  const problems = tokenFileProblems(doc, 'color');
  if (!problems.some((problem) => problem.includes(expected))) {
    failures.push(`${label}: expected a problem containing "${expected}", got ${JSON.stringify(problems)}`);
  }
};
rejects('version 1', (doc) => { doc.version = 1; }, '"version" must be 2');
rejects('wrong prefix', (doc) => { doc.tokens['spacing.a'] = { $value: '#000000' }; }, 'must start with "color."');
rejects('undeclared mode', (doc) => { doc.tokens['color.palette.a'].dim = '#000000'; }, 'unknown key "dim"');
rejects('reserved mode', (doc) => { doc.modes.push('description'); }, 'reserved name');
rejects('three-digit hex', (doc) => { doc.tokens['color.palette.a'].light = '#000'; }, 'six-digit');
rejects('uppercase hex', (doc) => { doc.tokens['color.palette.a'].light = '#ABCDEF'; }, 'six-digit');
rejects('eight-digit hex', (doc) => { doc.tokens['color.palette.a'].light = '#00000080'; }, 'six-digit');
rejects('unknown alias', (doc) => { doc.tokens['color.palette.b'] = { $value: '{color.palette.none}' }; }, 'unknown token');
rejects('missing default mode', (doc) => { doc.tokens['color.palette.b'] = { dark: '#000000' }; }, '"light" is required');
rejects('$value with a mode', (doc) => { doc.tokens['color.palette.a'].$value = '#000000'; }, 'not both');
rejects('token and group', (doc) => { doc.tokens['color.palette.a.b'] = { $value: '#000000' }; }, 'is also a token');

const accepted = base();
accepted.tokens['color.palette.b'] = { light: '{color.palette.a}', dark: 'transparent', description: 'Per-mode alias.' };
accepted.tokens['color.palette.c'] = { $value: '#ffffff' };
if (tokenFileProblems(accepted, 'color').length) failures.push(`A valid file was rejected: ${tokenFileProblems(accepted, 'color').join('; ')}`);
const acceptedTree = treeFromTokenFile(accepted, 'color');
if (acceptedTree.color.palette.b.$extensions['io.civictheme.modes'].dark.alpha !== 0) failures.push('A per-mode "transparent" did not convert');
if (acceptedTree.color.palette.b.$description !== 'Per-mode alias.') failures.push('"description" did not convert to $description');
if (acceptedTree.color.palette.c.$extensions) failures.push('"$value" must not record a dark value');

const metaRejects = (label, entry, expected) => {
  const problems = metaFileProblems({ 'color.palette.a': entry }, ['color.palette.a']);
  if (!problems.some((problem) => problem.includes(expected))) {
    failures.push(`mapping ${label}: expected "${expected}", got ${JSON.stringify(problems)}`);
  }
};
metaRejects('unknown key', { scopes: [] }, 'unknown key "scopes"');
metaRejects('bad scope', { figma: { scopes: ['FILL'] } }, 'figma.scopes');
metaRejects('bad emit', { emit: 'no' }, '"emit" must be true or false');
metaRejects('bad contrast', { contrast: { target: 30, against: 'color.palette.a' } }, 'contrast.target');
if (!metaFileProblems({ 'color.palette.z': {} }, ['color.palette.a']).some((problem) => problem.includes('no such token'))) {
  failures.push('A mapping entry for an unknown token was accepted');
}

if (failures.length) {
  console.error(`Token file format validation FAILED (${failures.length} problems):`);
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log(`Token file format validation passed: ${Object.keys(docs.color.tokens).length} tokens in tokens/color.json reproduce ${Object.keys(outputs).length} dist files byte-for-byte.`);
