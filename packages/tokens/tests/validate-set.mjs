/**
 * Set command acceptance gate.
 *
 * Every case writes to a temp directory from the committed token file, so
 * the gate passes whatever the current token values are.
 *
 * 1. No-op: setting a token to its current values reproduces color.json
 *    byte-for-byte and reports zero changes.
 * 2. Values: a hex is lowercased, a three-digit hex expanded, `transparent`
 *    and aliases accepted; an eight-digit hex is rejected.
 * 3. Modes: --light only keeps dark, --dark only keeps light, one value for
 *    both modes stays in the `$value` form, a stated dark stays stated.
 * 4. Preservation: only the edited line of the file changes.
 * 5. Failures: unknown token, malformed value, unknown alias target and an
 *    alias cycle each throw and write nothing.
 *
 * Exits non-zero on any failure.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { TOKENS_DIR } from '../build/lib.mjs';
import { normaliseValue } from '../build/format.mjs';
import { setColours } from '../build/set.mjs';

const failures = [];
const expect = (label, condition, detail = '') => {
  if (!condition) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

const committedText = fs.readFileSync(path.join(TOKENS_DIR, 'color.json'), 'utf-8');
const committed = JSON.parse(committedText).tokens;
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-tokens-set-'));
let caseCount = 0;
const run = (edits) => {
  caseCount += 1;
  const outDir = path.join(tempRoot, `case-${caseCount}`);
  const result = setColours(edits, { outDir });
  const text = fs.readFileSync(path.join(outDir, 'color.json'), 'utf-8');
  return { result, text, tokens: JSON.parse(text).tokens };
};
const changedLines = (text) => {
  const before = committedText.split('\n');
  const after = text.split('\n');
  return after.filter((line, index) => line !== before[index]).length + Math.abs(after.length - before.length);
};

// --- 1. No-op.
{
  const heading = committed['color.palette.heading'];
  const { result, text } = run([{ tokenPath: 'color.palette.heading', light: heading.light, dark: heading.dark }]);
  expect('no-op: zero changes', result.changes.length === 0, result.changes.join(' | '));
  expect('no-op: reported as unchanged', result.changed === false);
  expect('no-op: color.json byte-identical', text === committedText);
}

// --- 2. Values.
{
  const { result, text, tokens } = run([{ tokenPath: 'color.palette.heading', light: '#1A2B3C', dark: '#f0f4f8' }]);
  const heading = tokens['color.palette.heading'];
  expect('hex: lowercased', heading.light === '#1a2b3c' && heading.dark === '#f0f4f8', JSON.stringify(heading));
  expect('hex: two changes reported', result.changes.length === 2 && result.changed === true, result.changes.join(' | '));
  expect('hex: one line of the file changed', changedLines(text) === 1, String(changedLines(text)));
  expect('hex: description kept', heading.description === committed['color.palette.heading'].description);
}
expect('value: 3-digit hex expands', normaliseValue('#abc') === '#aabbcc');
expect('value: uppercase lowercased', normaliseValue('#FFCC00') === '#ffcc00');
expect('value: transparent', normaliseValue('Transparent') === 'transparent');
expect('value: bare alias wrapped', normaliseValue('color.palette.body') === '{color.palette.body}');
expect('value: braced alias kept', normaliseValue('{color.palette.body}') === '{color.palette.body}');

// --- 3. Modes, on label.color (an alias with one value for every mode).
{
  const path3 = 'color.component.label.color';
  const before = committed[path3];
  expect('precondition: label.color is in the $value form', typeof before.$value === 'string' && before.$value.startsWith('{'));

  const both = run([{ tokenPath: path3, light: 'color.palette.body', dark: 'color.palette.body' }]).tokens[path3];
  expect('both: stays in the $value form', JSON.stringify(both) === JSON.stringify({ $value: '{color.palette.body}' }), JSON.stringify(both));

  const lightOnly = run([{ tokenPath: path3, light: '#112233' }]);
  const lightEntry = lightOnly.tokens[path3];
  expect('light only: light literal, dark keeps the old target', JSON.stringify(lightEntry) === JSON.stringify({ light: '#112233', dark: before.$value }), JSON.stringify(lightEntry));
  expect('light only: one change reported', lightOnly.result.changes.length === 1, lightOnly.result.changes.join(' | '));

  const darkOnly = run([{ tokenPath: path3, dark: 'transparent' }]).tokens[path3];
  expect('dark only: light untouched, dark written', JSON.stringify(darkOnly) === JSON.stringify({ light: before.$value, dark: 'transparent' }), JSON.stringify(darkOnly));
}
{
  // interaction-focus states a dark equal to light; it must stay stated.
  const focusPath = 'color.palette.interaction-focus';
  expect('precondition: interaction-focus states an equal dark', committed[focusPath].light === committed[focusPath].dark);
  const focus = run([{ tokenPath: focusPath, light: '#123456', dark: '#123456' }]).tokens[focusPath];
  expect('a stated equal dark stays stated', focus.light === '#123456' && focus.dark === '#123456' && !('$value' in focus), JSON.stringify(focus));
}

// --- 4. Several edits in one call.
{
  const { text, tokens } = run([
    { tokenPath: 'color.palette.heading', light: '#101010' },
    { tokenPath: 'color.component.label.color', light: 'color.palette.body', dark: 'color.palette.body' },
  ]);
  expect('batch: both edits landed', tokens['color.palette.heading'].light === '#101010' && tokens['color.component.label.color'].$value === '{color.palette.body}');
  expect('batch: two lines of the file changed', changedLines(text) === 2, String(changedLines(text)));
  expect('batch: key order kept', JSON.stringify(Object.keys(tokens)) === JSON.stringify(Object.keys(committed)));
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
expectFailure('eight-digit-hex', [{ tokenPath: 'color.palette.heading', light: '#00000080' }], 'is not a hex colour');
expectFailure('bad-word', [{ tokenPath: 'color.palette.heading', light: 'red' }], 'is not a hex colour');
expectFailure('no-value', [{ tokenPath: 'color.palette.heading' }], 'no value given');
expectFailure('unknown-alias', [{ tokenPath: 'color.component.label.color', light: 'color.palette.nope' }], 'unknown token');
expectFailure('cycle', [{ tokenPath: 'color.component.label.color', light: 'color.component.label.color' }], 'cycle');

fs.rmSync(tempRoot, { recursive: true, force: true });

if (failures.length) {
  console.error(`Set command validation FAILED (${failures.length} problems):`);
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log('Set command validation passed: a no-op is byte-identical; hex, transparent and alias values land as six-digit lowercase hex, transparent or an alias; light-only, dark-only and both-mode writes preserve the entry form; only the edited lines change; unknown tokens, malformed values, unknown alias targets and cycles fail without writing.');
