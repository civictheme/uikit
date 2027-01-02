/**
 * One-off conversion of the DTCG colour sources to the hand-edited token
 * file and its mapping file:
 *
 *   packages/tokens/tokens/color.{brand,components,palette,special}.json
 *   the Figma name and scope tables, the contrast targets and the palette
 *   generation rules
 *     -> packages/tokens/tokens/color.json
 *     -> packages/tokens/tokens/color.meta.json
 *
 *   node tools/scripts/convert-dtcg-tokens.mjs [--check]
 *
 * --check exits 1 when the committed files differ from a fresh conversion.
 *
 * Token order is the order of the merged DTCG tree, so every generated
 * output stays byte-identical. The 1.x Sass bridge and the skipped list in
 * the DTCG sources are left out. This script is removed once the DTCG
 * sources are deleted.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  MODES_EXTENSION,
  flattenTree,
  isAlias,
  loadTokens,
  PACKAGE_DIR,
} from '../../packages/tokens/build/lib.mjs';
import { FIGMA_NAMES, figmaScopesFor } from '../../packages/tokens/build/figma-names.mjs';
import { hasNoCssName } from '../../packages/tokens/build/emit.mjs';
import {
  FORMAT_VERSION,
  TOKEN_TYPES,
  serialiseTokenFile,
  serialiseMetaFile,
  tokenFileProblems,
  metaFileProblems,
} from '../../packages/tokens/build/format.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PICKER_DIR = path.join(ROOT, 'packages', 'colour-picker');
const TOKENS_DIR = path.join(PACKAGE_DIR, 'tokens');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf-8'));

const colour = TOKEN_TYPES.color;

/** A DTCG value as written in the token file, checked to round-trip. */
function literalOf(value, tokenPath) {
  if (isAlias(value)) return value;
  const literal = colour.format(value);
  const back = colour.parse(literal);
  if (JSON.stringify(back) !== JSON.stringify(value)) {
    throw new Error(`${tokenPath}: ${JSON.stringify(value)} does not round-trip through "${literal}"`);
  }
  return literal;
}

const brandPath = (name) => (/^brand\d+$/.test(name) ? `color.brand.${name}` : name);

/** A generation rule with its brand references as full token paths. */
function generateRule(slot) {
  const rule = { ...slot };
  if ('key' in rule) rule.key = brandPath(rule.key);
  ['light', 'dark'].forEach((mode) => {
    if (rule[mode] && 'of' in rule[mode]) rule[mode] = { ...rule[mode], of: brandPath(rule[mode].of) };
  });
  return rule;
}

export function convert() {
  const flat = flattenTree(loadTokens());
  const { targets } = readJson(path.join(PICKER_DIR, 'targets.json'));
  const { slots } = readJson(path.join(PICKER_DIR, 'generation.json'));

  const tokens = {};
  const meta = {};
  Object.entries(flat).forEach(([tokenPath, token]) => {
    const light = literalOf(token.$value, tokenPath);
    const modes = token.$extensions?.[MODES_EXTENSION];
    const entry = modes && 'dark' in modes
      ? { light, dark: literalOf(modes.dark, tokenPath) }
      : { $value: light };
    if (token.$description) entry.description = token.$description;
    tokens[tokenPath] = entry;

    const mapping = {};
    if (hasNoCssName(tokenPath)) mapping.emit = false;
    mapping.figma = FIGMA_NAMES[tokenPath]
      ? { name: FIGMA_NAMES[tokenPath], scopes: figmaScopesFor(tokenPath) }
      : { scopes: figmaScopesFor(tokenPath) };
    if (targets[tokenPath]) mapping.contrast = targets[tokenPath];
    if (slots[tokenPath]) mapping.generate = generateRule(slots[tokenPath]);
    meta[tokenPath] = mapping;
  });

  [...Object.keys(targets), ...Object.keys(slots)].forEach((tokenPath) => {
    if (!(tokenPath in tokens)) throw new Error(`${tokenPath} has a target or a generation rule and no token`);
  });

  const doc = { version: FORMAT_VERSION, modes: ['light', 'dark'], tokens };
  const problems = [...tokenFileProblems(doc, 'color'), ...metaFileProblems(meta, Object.keys(tokens))];
  if (problems.length) throw new Error(`The conversion is invalid:\n  - ${problems.join('\n  - ')}`);
  return { 'color.json': serialiseTokenFile(doc), 'color.meta.json': serialiseMetaFile(meta) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = convert();
  const check = process.argv.includes('--check');
  let stale = 0;
  Object.entries(files).forEach(([name, text]) => {
    const file = path.join(TOKENS_DIR, name);
    if (check) {
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf-8') !== text) {
        console.error(`${name} differs from a fresh conversion`);
        stale += 1;
      }
    } else {
      fs.writeFileSync(file, text);
      console.log(`Created ${path.relative(ROOT, file)}`);
    }
  });
  if (stale) process.exit(1);
  if (check) console.log('The token files match a fresh conversion.');
}
