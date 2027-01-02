/**
 * Palette generation gate.
 *
 * 1. From the committed brand colours, generation produces a palette close
 *    to the committed one: every mix of a brand reproduces the committed
 *    value exactly, every contrast target is met, and the three known dark
 *    failures (border, interaction-focus, error) come out at 3:1 or above.
 * 2. A token with no rule is left alone, and `write: false` writes nothing.
 * 3. With other brand colours, the generated palette still meets every
 *    target and the backgrounds follow brand 2.
 * 4. Invalid rules are rejected.
 *
 * Prints the values generation would change, as the record for a review.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { TOKENS_DIR } from '../build/lib.mjs';
import { resolveTree } from '../build/model.mjs';
import { loadSource } from '../build/source.mjs';
import { checkFor, generateFor } from '../build/commands.mjs';
import { generatePalette, mixHex, rulesFromMeta } from '../build/generate.mjs';
import { setColours } from '../build/set.mjs';

const failures = [];
const expect = (label, condition, detail = '') => {
  if (!condition) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-tokens-generate-'));
/** A temp token directory with both committed files. */
const tokenDirCopy = (name) => {
  const dir = path.join(tempRoot, name);
  fs.mkdirSync(dir, { recursive: true });
  ['color.json', 'color.meta.json'].forEach((file) => fs.copyFileSync(path.join(TOKENS_DIR, file), path.join(dir, file)));
  return dir;
};
const resolvedOf = (dir) => resolveTree(loadSource(dir).tree);

const { meta } = loadSource(TOKENS_DIR);
const rules = rulesFromMeta(meta);
const stock = resolvedOf(TOKENS_DIR);
const committedText = fs.readFileSync(path.join(TOKENS_DIR, 'color.json'), 'utf-8');

// --- 1. The committed brands.
const stockDir = tokenDirCopy('stock');
const dry = await generateFor(stockDir);
expect('a rule for 22 palette tokens', Object.keys(rules).length === 22, String(Object.keys(rules).length));
expect('every rule generates a value', JSON.stringify(Object.keys(dry.values).sort()) === JSON.stringify(Object.keys(rules).sort()));
expect('without write, color.json is untouched', fs.readFileSync(path.join(stockDir, 'color.json'), 'utf-8') === committedText);

const written = await generateFor(stockDir, { write: true });
expect('write reports the same changes', JSON.stringify(written.changes) === JSON.stringify(dry.changes));
const generated = resolvedOf(stockDir);
const qa = checkFor(stockDir);
expect('the generated palette meets every contrast target', qa.every((row) => row.pass), qa.filter((row) => !row.pass).map((row) => `${row.tokenPath} ${row.mode} ${row.ratio}:1`).join(', '));
['color.palette.border', 'color.palette.interaction-focus', 'color.palette.error'].forEach((tokenPath) => {
  const row = qa.find((candidate) => candidate.tokenPath === tokenPath && candidate.mode === 'dark');
  expect(`${tokenPath} dark reaches 3:1`, row?.ratio >= 3, `${row?.ratio}:1`);
  expect(`${tokenPath} dark moved from the committed value`, generated.dark[tokenPath] !== stock.dark[tokenPath]);
});
Object.entries(rules).forEach(([tokenPath, rule]) => {
  if (rule.method !== 'mix') return;
  ['light', 'dark'].forEach((mode) => {
    const source = rule[mode].of;
    if (rules[source]) {
      // A status surface is mixed from its status colour, so it follows that
      // colour where generation moves it.
      expect(`${tokenPath} (${mode}) follows ${source}`, generated[mode][tokenPath] === mixHex(generated[mode][source], rule[mode]));
      expect(`${tokenPath} (${mode}) reproduces the committed value from the committed ${source}`, mixHex(stock[mode][source], rule[mode]) === stock[mode][tokenPath]);
      return;
    }
    expect(`mix ${tokenPath} (${mode}) reproduces the committed value`, generated[mode][tokenPath] === stock[mode][tokenPath], `${stock[mode][tokenPath]} -> ${generated[mode][tokenPath]}`);
  });
});

// --- 2. Tokens with no rule.
Object.keys(stock.light).filter((tokenPath) => !rules[tokenPath] && !tokenPath.startsWith('color.component.')).forEach((tokenPath) => {
  expect(`${tokenPath} has no rule and is unchanged`, generated.light[tokenPath] === stock.light[tokenPath] && generated.dark[tokenPath] === stock.dark[tokenPath]);
});
expect('the token order is unchanged', JSON.stringify(Object.keys(loadSource(stockDir).docs.color.tokens)) === JSON.stringify(Object.keys(JSON.parse(committedText).tokens)));

console.log('Values generation would change from the committed brands (contrast rows show the ratio reached and the floor):');
dry.rows.filter((row) => row.value !== row.before).forEach((row) => {
  const detail = row.method === 'contrast' ? `  ${row.ratio}:1 on ${row.against.split('.').pop()} (floor ${row.floor}:1)` : '';
  console.log(`  ${row.mode.padEnd(5)} ${row.tokenPath.padEnd(42)} ${row.before} -> ${row.value}${detail}`);
});

// --- 3. Other brand colours.
const brandedDir = tokenDirCopy('branded');
setColours([
  { tokenPath: 'color.brand.brand1', light: '#7a3b00', dark: '#ffb366' },
  { tokenPath: 'color.brand.brand2', light: '#efe8df', dark: '#2a1f14' },
], { tokensDir: brandedDir });
await generateFor(brandedDir, { write: true });
const brandedQa = checkFor(brandedDir);
expect('a palette from other brands meets every contrast target', brandedQa.every((row) => row.pass), brandedQa.filter((row) => !row.pass).map((row) => `${row.tokenPath} ${row.mode} ${row.ratio}:1`).join(', '));
expect('backgrounds follow brand 2', resolvedOf(brandedDir).light['color.palette.background'] === '#efe8df', resolvedOf(brandedDir).light['color.palette.background']);

// --- 4. Invalid rules.
const expectInvalid = async (label, entry, messagePart) => {
  try {
    await generatePalette({ resolved: stock, meta: { ...meta, 'color.palette.highlight': entry } });
    failures.push(`guard ${label}: expected the rules to be rejected`);
  } catch (error) {
    if (!error.message.includes(messagePart)) failures.push(`guard ${label}: rejected for the wrong reason (wanted "${messagePart}"): ${error.message.split('\n').slice(0, 2).join(' ')}`);
  }
};
await expectInvalid('unknown method', { generate: { method: 'blend' } }, 'unknown method');
await expectInvalid('unknown key', { contrast: { target: 3, against: 'color.palette.background' }, generate: { method: 'contrast', key: 'color.brand.nope', ratio: { light: 3, dark: 3 } } }, 'unknown key');
await expectInvalid('contrast rule with no target', { generate: { method: 'contrast', key: 'default', ratio: { light: 3, dark: 3 } } }, 'needs a "contrast" entry');
await expectInvalid('mix of an unknown token', { generate: { method: 'mix', light: { of: 'color.brand.nope' }, dark: { of: 'color.brand.brand1' } } }, 'must state a token');

fs.rmSync(tempRoot, { recursive: true, force: true });

if (failures.length) {
  console.error(`Generation validation FAILED (${failures.length} problems):`);
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log('Generation validation passed: the committed brands generate a palette with every contrast target met (the 3 known dark failures fixed), mixes of a brand reproduce the committed values exactly, tokens with no rule are unchanged, other brands still meet every target, and invalid rules are rejected.');
