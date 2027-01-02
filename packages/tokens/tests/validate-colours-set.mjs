/**
 * colours:set acceptance gate.
 *
 * Every case writes to a temp directory from the committed sources, so the
 * gate holds whatever the current token values are.
 *
 * 1. No-op: setting a token to its current values reproduces every source
 *    file byte-for-byte and reports zero changes.
 * 2. Values: hex (3, 6 and 8 digit), `transparent` and aliases land in the
 *    committed-file form.
 * 3. Mode semantics: --light only keeps dark, --dark only keeps light,
 *    both-modes adds no dark entry and keeps an existing one.
 * 4. Preservation: only the edited token changes; its other extensions stay.
 * 5. Failures: unknown token, malformed value, unknown alias target and an
 *    alias cycle each throw and write nothing.
 *
 * Exits non-zero on any failure.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PACKAGE_DIR, MODES_EXTENSION } from '../build/lib.mjs';
import { setColours, parseValue } from '../build/colours-set.mjs';
import { sourceFileNames } from '../build/token-write.mjs';

const TOKENS_DIR = path.join(PACKAGE_DIR, 'tokens');
const SCSS_EXTENSION = 'io.civictheme.scss';

const failures = [];
const expect = (label, condition, detail = '') => {
  if (!condition) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-colours-set-'));
let caseCount = 0;
const run = (edits) => {
  caseCount += 1;
  const outDir = path.join(tempRoot, `case-${caseCount}`);
  const result = setColours(edits, { outDir });
  const read = (file) => JSON.parse(fs.readFileSync(path.join(outDir, file), 'utf-8'));
  return { result, outDir, palette: read('color.palette.json').color.palette, component: read('color.components.json').color.component };
};
const committed = (file) => fs.readFileSync(path.join(TOKENS_DIR, file), 'utf-8');
const committedPalette = JSON.parse(committed('color.palette.json')).color.palette;
const committedComponent = JSON.parse(committed('color.components.json')).color.component;
const darkOf = (node) => node.$extensions?.[MODES_EXTENSION]?.dark;

// --- 1. No-op.
{
  const heading = committedPalette.heading;
  const { result, outDir } = run([{ tokenPath: 'color.palette.heading', light: heading.$value.hex, dark: (darkOf(heading) ?? heading.$value).hex }]);
  expect('no-op: zero changes', result.changes.length === 0, result.changes.join(' | '));
  expect('no-op: no files reported', result.files.length === 0);
  sourceFileNames(TOKENS_DIR).forEach((file) => {
    expect(`no-op: ${file} byte-identical`, fs.readFileSync(path.join(outDir, file), 'utf-8') === committed(file));
  });
}

// --- 2. Values.
{
  const { result, palette, outDir } = run([{ tokenPath: 'color.palette.heading', light: '#1A2B3C', dark: '#f0f4f8' }]);
  expect('hex: light object', JSON.stringify(palette.heading.$value) === JSON.stringify({ colorSpace: 'srgb', components: [0.101961, 0.168627, 0.235294], alpha: 1, hex: '#1a2b3c' }), JSON.stringify(palette.heading.$value));
  expect('hex: dark object', darkOf(palette.heading)?.hex === '#f0f4f8' && darkOf(palette.heading).components.join(',') === '0.941176,0.956863,0.972549');
  expect('hex: only the palette file reported', result.files.join(',') === 'color.palette.json', result.files.join(','));
  expect('hex: components file byte-identical', fs.readFileSync(path.join(outDir, 'color.components.json'), 'utf-8') === committed('color.components.json'));
  expect('hex: description kept', palette.heading.$description === committedPalette.heading.$description);
}
expect('value: 3-digit hex expands', parseValue('#abc').hex === '#aabbcc');
expect('value: 8-digit hex carries alpha', parseValue('#00000080').alpha === 0.501961 && parseValue('#00000080').hex === '#000000');
expect('value: transparent', JSON.stringify(parseValue('transparent')) === JSON.stringify({ colorSpace: 'srgb', components: [0, 0, 0], alpha: 0, hex: '#000000' }));
expect('value: bare alias wrapped', parseValue('color.palette.body') === '{color.palette.body}');
expect('value: braced alias kept', parseValue('{color.palette.body}') === '{color.palette.body}');
expect('value: colour object normalised', parseValue({ hex: '#FFCC00', alpha: 1 }).hex === '#ffcc00');

// --- 3. Mode semantics, on label.color (an alias with no dark entry).
{
  const before = committedComponent.label.color;
  expect('precondition: label.color has no explicit dark', darkOf(before) === undefined && typeof before.$value === 'string');

  const both = run([{ tokenPath: 'color.component.label.color', light: 'color.palette.body', dark: 'color.palette.body' }]).component.label.color;
  expect('both: light re-pointed', both.$value === '{color.palette.body}');
  expect('both: no dark entry added', darkOf(both) === undefined);
  expect('both: scss bridge kept', JSON.stringify(both.$extensions[SCSS_EXTENSION]) === JSON.stringify(before.$extensions[SCSS_EXTENSION]));

  const lightOnly = run([{ tokenPath: 'color.component.label.color', light: '#112233' }]);
  const lightNode = lightOnly.component.label.color;
  expect('light only: light literal', lightNode.$value.hex === '#112233');
  expect('light only: dark keeps the old target', darkOf(lightNode) === before.$value, JSON.stringify(lightNode.$extensions));
  expect('light only: modes extension first', Object.keys(lightNode.$extensions)[0] === MODES_EXTENSION);
  expect('light only: one change reported', lightOnly.result.changes.length === 1, lightOnly.result.changes.join(' | '));

  const darkOnly = run([{ tokenPath: 'color.component.label.color', dark: 'transparent' }]).component.label.color;
  expect('dark only: light untouched', darkOnly.$value === before.$value);
  expect('dark only: dark written', darkOf(darkOnly)?.alpha === 0);
}
{
  // interaction-focus records an explicit dark equal to light; it must stay.
  const focus = run([{ tokenPath: 'color.palette.interaction-focus', light: '#123456', dark: '#123456' }]).palette['interaction-focus'];
  expect('explicit equal dark stays explicit', darkOf(focus)?.hex === '#123456' && focus.$value.hex === '#123456');
}

// --- 4. Several edits in one call.
{
  const { result, palette, component } = run([
    { tokenPath: 'color.palette.heading', light: '#101010' },
    { tokenPath: 'color.component.label.color', light: 'color.palette.body', dark: 'color.palette.body' },
  ]);
  expect('batch: both files reported', result.files.join(',') === 'color.components.json,color.palette.json', result.files.join(','));
  expect('batch: both edits landed', palette.heading.$value.hex === '#101010' && component.label.color.$value === '{color.palette.body}');
}

// --- 5. Failures write nothing.
const expectFailure = (name, edits, messagePart) => {
  const outDir = path.join(tempRoot, `fail-${name}`);
  try {
    setColours(edits, { outDir });
    failures.push(`failure ${name}: expected a throw`);
  } catch (error) {
    if (!error.message.includes(messagePart)) failures.push(`failure ${name}: wrong reason (wanted "${messagePart}"): ${error.message.split('\n').slice(0, 3).join(' ')}`);
    if (fs.existsSync(outDir)) failures.push(`failure ${name}: must not write output`);
  }
};
expectFailure('unknown-token', [{ tokenPath: 'color.palette.nope', light: '#000000' }], 'no such token');
expectFailure('bad-hex', [{ tokenPath: 'color.palette.heading', light: '#12345' }], 'is not a hex colour');
expectFailure('bad-word', [{ tokenPath: 'color.palette.heading', light: 'red' }], 'is not a hex colour');
expectFailure('no-value', [{ tokenPath: 'color.palette.heading' }], 'no value given');
expectFailure('unknown-alias', [{ tokenPath: 'color.component.label.color', light: 'color.palette.nope' }], 'unknown token');
expectFailure('cycle', [{ tokenPath: 'color.component.label.color', light: 'color.component.label.color' }], 'cycle');

fs.rmSync(tempRoot, { recursive: true, force: true });

if (failures.length) {
  console.error(`colours:set validation FAILED (${failures.length} problems):`);
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log('colours:set validation passed: a no-op is byte-identical; hex, alpha, transparent and alias values land in the committed-file form; light-only, dark-only and both-mode writes follow the ingest merge rules; other tokens and extensions are untouched; unknown tokens, malformed values, unknown alias targets and cycles fail without writing.');
