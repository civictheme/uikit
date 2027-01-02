/**
 * Figma ingest acceptance gate.
 *
 * The fixtures are an Export-mode dump of the Colour collection, kept at the
 * committed token values by refresh-figma-fixtures.mjs.
 *
 * 1. Round trip: ingesting the fixtures reproduces tokens/color.json
 *    byte-for-byte with zero reported changes, proving name back-mapping,
 *    alias translation and colour normalisation.
 * 2. Change application: a doctored export (one literal edit, one alias
 *    re-point) lands exactly those two changes and nothing else.
 * 3. Drift guard: added, missing and renamed variables, swapped mode files
 *    and a partly transparent colour fail with nothing written.
 *
 * Exits non-zero on any failure.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PACKAGE_DIR, TOKENS_DIR } from '../build/lib.mjs';
import { ingest } from '../build/figma-ingest.mjs';

const FIXTURES = path.join(PACKAGE_DIR, 'tests', 'fixtures', 'figma-export');
const LIGHT = path.join(FIXTURES, 'Light.tokens.json');
const DARK = path.join(FIXTURES, 'Dark.tokens.json');

const failures = [];
const committedText = fs.readFileSync(path.join(TOKENS_DIR, 'color.json'), 'utf-8');
const committed = JSON.parse(committedText).tokens;
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-figma-ingest-'));
const tempDir = (name) => path.join(tempRoot, name);

// --- 1. Round trip: fixture ingest reproduces the committed file exactly.
const roundTripOut = tempDir('round-trip');
try {
  const result = ingest({ lightFile: LIGHT, darkFile: DARK, outDir: roundTripOut });
  if (result.changes.length) {
    failures.push(`round trip: expected zero changes, got ${result.changes.length} (first: ${result.changes[0]})`);
  }
  if (result.tokenCount !== Object.keys(committed).length) {
    failures.push(`round trip: matched ${result.tokenCount} tokens, expected ${Object.keys(committed).length}`);
  }
  const produced = fs.readFileSync(path.join(roundTripOut, 'color.json'), 'utf-8');
  if (committedText !== produced) {
    const index = [...committedText].findIndex((char, i) => char !== produced[i]);
    failures.push(`round trip: color.json differs from the committed file at offset ${index}: committed "${committedText.slice(index, index + 60)}" vs produced "${produced.slice(index, index + 60)}"`);
  }
} catch (error) {
  failures.push(`round trip: ingest threw: ${error.message}`);
}

// --- 2. Change application: one literal edit and one alias re-point.
const doctoredLight = JSON.parse(fs.readFileSync(LIGHT, 'utf-8'));
doctoredLight.Brand['Brand 1'].$value = {
  colorSpace: 'srgb',
  components: [17 / 255, 34 / 255, 51 / 255],
  alpha: 1,
  hex: '#112233',
};
doctoredLight.Component.Button['Primary Color'].$value = '{Interaction.Interaction Hover Text}';
const doctoredLightFile = path.join(tempRoot, 'Light.doctored.tokens.json');
fs.writeFileSync(doctoredLightFile, JSON.stringify(doctoredLight));

const changeOut = tempDir('changes');
try {
  const result = ingest({ lightFile: doctoredLightFile, darkFile: DARK, outDir: changeOut });
  if (result.changes.length !== 2) {
    failures.push(`changes: expected exactly 2 changes, got ${result.changes.length}: ${result.changes.join(' | ')}`);
  }
  const producedText = fs.readFileSync(path.join(changeOut, 'color.json'), 'utf-8');
  const produced = JSON.parse(producedText).tokens;
  const brand1 = produced['color.brand.brand1'];
  if (brand1.light !== '#112233' || brand1.dark !== committed['color.brand.brand1'].dark) {
    failures.push(`changes: brand1 should take the new light value and keep its dark value: ${JSON.stringify(brand1)}`);
  }
  const primaryPath = 'color.component.button.primary-color';
  const before = committed[primaryPath];
  const expected = { light: '{color.palette.interaction-hover-text}', dark: before.dark ?? before.$value };
  if (JSON.stringify(produced[primaryPath]) !== JSON.stringify(expected)) {
    failures.push(`changes: button primary-color should be re-pointed in light and keep its dark target: ${JSON.stringify(produced[primaryPath])}`);
  }
  const before2 = committedText.split('\n');
  const differing = producedText.split('\n').filter((line, index) => line !== before2[index]).length;
  if (differing !== 2) failures.push(`changes: expected 2 changed lines in color.json, got ${differing}`);
} catch (error) {
  failures.push(`changes: ingest threw: ${error.message}`);
}

// --- 3. Drift guards: each case must throw and write nothing.
function expectFailure(name, lightDoc, darkFile, messagePart) {
  const file = path.join(tempRoot, `Light.${name}.tokens.json`);
  fs.writeFileSync(file, JSON.stringify(lightDoc));
  const outDir = path.join(tempRoot, `guard-${name}`);
  try {
    ingest({ lightFile: file, darkFile, outDir });
    failures.push(`guard ${name}: expected the ingest to fail`);
  } catch (error) {
    if (!error.message.includes(messagePart)) {
      failures.push(`guard ${name}: failed for the wrong reason (wanted "${messagePart}"): ${error.message.split('\n').slice(0, 3).join(' ')}`);
    }
    if (fs.existsSync(outDir)) {
      failures.push(`guard ${name}: a failed ingest must not write output`);
    }
  }
}

const base = () => JSON.parse(fs.readFileSync(LIGHT, 'utf-8'));

const added = base();
added.Component.Button['Bogus Color'] = { $type: 'color', $value: '{Interaction.Interaction Text}' };
expectFailure('added', added, DARK, 'is not the Figma name of any token');

const removed = base();
delete removed.Brand['Brand 1'];
expectFailure('removed', removed, DARK, 'missing from the light export');

const renamed = base();
renamed.Component.Button['Primary color'] = renamed.Component.Button['Primary Color'];
delete renamed.Component.Button['Primary Color'];
expectFailure('renamed', renamed, DARK, 'is not the Figma name of any token');

const partlyTransparent = base();
partlyTransparent.Brand['Brand 1'].$value = { ...partlyTransparent.Brand['Brand 1'].$value, alpha: 0.5 };
expectFailure('partial-alpha', partlyTransparent, DARK, 'alpha 0.5');

expectFailure('swapped', JSON.parse(fs.readFileSync(DARK, 'utf-8')), DARK, 'mode files swapped');

fs.rmSync(tempRoot, { recursive: true, force: true });

if (failures.length) {
  console.error(`Figma ingest validation FAILED (${failures.length} problems):`);
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log('Figma ingest validation passed: the fixture round trip is byte-identical with zero changes; a doctored export lands exactly its two edits; added, removed and renamed variables, a partly transparent colour and swapped mode files fail without writing.');
