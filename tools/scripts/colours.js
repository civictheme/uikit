/**
 * npm run tokens — everything a colour change to the shipped tokens needs,
 * in one command, after packages/tokens/tokens/color.json was edited (by
 * `npm run tokens:set`, a Figma ingest, palette generation or by hand).
 * `npm run colours` is an alias for one release.
 *
 * Rebuilds the three packages, refreshes the Figma fixture values, then runs
 * every colour gate. A failing step never stops the run: all results are
 * reported together and the exit code is non-zero if any gate failed.
 * Contrast failures are reported but do not fail the run (they are warn-only
 * by recorded decision).
 *
 * Options:
 *   --skip-build   reuse the current sdc and twig dist (tokens always rebuilds)
 *   --verbose      print every step's output, not only the failing ones
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { checkFor } from '../../packages/tokens/build/commands.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TOKENS = path.join(ROOT, 'packages', 'tokens');
const SOURCES = path.join(TOKENS, 'tokens');

const args = process.argv.slice(2);
const skipBuild = args.includes('--skip-build');
const verbose = args.includes('--verbose');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { cwd: ROOT, encoding: 'utf-8' });
  return { ok: result.status === 0, output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
}

/** Each token's value per mode, from the text of a color.json. */
function valuesOf(text) {
  const { modes, tokens } = JSON.parse(text);
  return Object.fromEntries(Object.entries(tokens).map(([tokenPath, entry]) => [
    tokenPath,
    Object.fromEntries(modes.map((mode) => [mode, '$value' in entry ? entry.$value : entry[mode] ?? entry[modes[0]]])),
  ]));
}

/** Token values that differ from the last commit: `path mode: old -> new`. */
function changesSinceHead() {
  const head = spawnSync('git', ['show', 'HEAD:packages/tokens/tokens/color.json'], { cwd: ROOT, encoding: 'utf-8' });
  if (head.status !== 0) return ['color.json: new file'];
  const changes = [];
  const before = valuesOf(head.stdout);
  const after = valuesOf(fs.readFileSync(path.join(SOURCES, 'color.json'), 'utf-8'));
  Object.keys({ ...before, ...after }).forEach((tokenPath) => {
    if (!before[tokenPath]) changes.push(`${tokenPath}: added`);
    else if (!after[tokenPath]) changes.push(`${tokenPath}: removed`);
    else {
      Object.keys(after[tokenPath]).forEach((mode) => {
        if (before[tokenPath][mode] !== after[tokenPath][mode]) changes.push(`${tokenPath} ${mode}: ${before[tokenPath][mode]} -> ${after[tokenPath][mode]}`);
      });
    }
  });
  return changes;
}

const node = process.execPath;
const steps = [
  { name: 'Build tokens', command: npm, args: ['run', 'dist', '-w', 'packages/tokens'] },
  { name: 'Refresh Figma fixture values', command: node, args: [path.join(TOKENS, 'tests', 'refresh-figma-fixtures.mjs')], show: true },
  { name: 'Build sdc', command: npm, args: ['run', 'dist', '-w', 'packages/sdc'], build: true },
  { name: 'Build twig', command: npm, args: ['run', 'dist', '-w', 'packages/twig'], build: true },
  { name: 'Token values and embedded CSS', command: node, args: [path.join(TOKENS, 'tests', 'validate-resolved-values.mjs')] },
  { name: 'Token file format', command: node, args: [path.join(TOKENS, 'tests', 'validate-source-format.mjs')] },
  { name: 'Set command', command: node, args: [path.join(TOKENS, 'tests', 'validate-set.mjs')] },
  { name: 'Figma ingest', command: node, args: [path.join(TOKENS, 'tests', 'validate-figma-ingest.mjs')] },
  { name: 'Figma emit', command: node, args: [path.join(TOKENS, 'tests', 'validate-figma-emit.mjs')] },
  { name: 'Theme variables and enums', command: npm, args: ['run', 'validate'] },
  { name: 'Contrast calibration', command: node, args: [path.join(TOKENS, 'tests', 'validate-contrast.mjs')], note: 'pins the three known dark failures: a deliberate change to those values needs its expectations updated' },
  { name: 'Palette generation', command: node, args: [path.join(TOKENS, 'tests', 'validate-generate.mjs')] },
];

const results = [];
steps.forEach((step) => {
  if (step.build && skipBuild) {
    results.push({ name: step.name, status: 'skip' });
    return;
  }
  process.stdout.write(`${step.name}... `);
  const { ok, output } = run(step.command, step.args);
  console.log(ok ? 'ok' : 'FAILED');
  if (output && (!ok || verbose || step.show)) console.log(`${output.split('\n').map((line) => `    ${line}`).join('\n')}\n`);
  if (!ok && step.note) console.log(`    Note: ${step.note}.\n`);
  results.push({ name: step.name, status: ok ? 'ok' : 'FAIL' });
});

// Contrast is reported, never a gate.
process.stdout.write('Contrast check... ');
let contrastLine = 'could not run';
try {
  const rows = checkFor();
  const failing = rows.filter((row) => !row.pass);
  contrastLine = failing.length ? `${failing.length} of ${rows.length} failing (warn-only)` : `all ${rows.length} pass`;
  console.log(contrastLine);
  failing.forEach((row) => console.log(`    ${row.mode} ${row.tokenPath}: ${row.ratio === null ? 'n/a' : `${row.ratio.toFixed(2)}:1`} (target ${row.target}:1)`));
} catch (error) {
  console.log('FAILED');
  console.log(`    ${error.message.split('\n').join('\n    ')}`);
}

const changes = changesSinceHead();
console.log(`\nToken values changed since the last commit: ${changes.length}`);
changes.forEach((change) => console.log(`  - ${change}`));

console.log('\nSummary');
const width = Math.max(...results.map((result) => result.name.length));
results.forEach((result) => console.log(`  ${result.name.padEnd(width)}  ${result.status}`));
console.log(`  ${'Contrast check'.padEnd(width)}  ${contrastLine}`);

const failed = results.filter((result) => result.status === 'FAIL');
if (failed.length) {
  console.error(`\n${failed.length} ${failed.length === 1 ? 'step' : 'steps'} failed.`);
  process.exit(1);
}
console.log('\nAll gates passed. Commit tokens/color.json, the Figma fixtures and the rebuilt CSS, then import packages/tokens/dist/figma/{light,dark}.tokens.json into Figma.');
