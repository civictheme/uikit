/**
 * npm run colours — everything a colour change to the shipped tokens needs,
 * in one command, after packages/tokens/tokens/*.json was edited (by
 * `npm run colours:set`, a recipe apply, a Figma ingest or by hand).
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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TOKENS = path.join(ROOT, 'packages', 'tokens');
const SOURCES = path.join(TOKENS, 'tokens');
const MODES_EXTENSION = 'io.civictheme.modes';

const args = process.argv.slice(2);
const skipBuild = args.includes('--skip-build');
const verbose = args.includes('--verbose');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { cwd: ROOT, encoding: 'utf-8' });
  return { ok: result.status === 0, output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
}

const describe = (value) => {
  if (typeof value === 'string') return value;
  return value.alpha === 1 ? value.hex : `${value.hex}/alpha ${value.alpha}`;
};

function flatten(tree) {
  const flat = {};
  const walk = (node, segments) => {
    if (node && typeof node === 'object' && '$value' in node) {
      flat[segments.join('.')] = {
        light: describe(node.$value),
        dark: describe(node.$extensions?.[MODES_EXTENSION]?.dark ?? node.$value),
      };
      return;
    }
    if (node && typeof node === 'object') {
      Object.entries(node).forEach(([key, child]) => {
        if (!key.startsWith('$')) walk(child, [...segments, key]);
      });
    }
  };
  walk(tree, []);
  return flat;
}

/** Token values that differ from the last commit: `path mode: old -> new`. */
function changesSinceHead() {
  const changes = [];
  // The DTCG sources only: color.json and color.meta.json share the directory.
  fs.readdirSync(SOURCES).filter((file) => /^[a-z]+\.[a-z]+\.json$/.test(file) && !file.endsWith('.meta.json')).sort().forEach((file) => {
    const head = spawnSync('git', ['show', `HEAD:packages/tokens/tokens/${file}`], { cwd: ROOT, encoding: 'utf-8' });
    if (head.status !== 0) {
      changes.push(`${file}: new file`);
      return;
    }
    const before = flatten(JSON.parse(head.stdout));
    const after = flatten(JSON.parse(fs.readFileSync(path.join(SOURCES, file), 'utf-8')));
    Object.keys({ ...before, ...after }).forEach((tokenPath) => {
      if (!before[tokenPath]) changes.push(`${tokenPath}: added`);
      else if (!after[tokenPath]) changes.push(`${tokenPath}: removed`);
      else {
        ['light', 'dark'].forEach((mode) => {
          if (before[tokenPath][mode] !== after[tokenPath][mode]) changes.push(`${tokenPath} ${mode}: ${before[tokenPath][mode]} -> ${after[tokenPath][mode]}`);
        });
      }
    });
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
  { name: 'colours:set', command: node, args: [path.join(TOKENS, 'tests', 'validate-colours-set.mjs')] },
  { name: 'Figma ingest', command: node, args: [path.join(TOKENS, 'tests', 'validate-figma-ingest.mjs')] },
  { name: 'Figma emit', command: node, args: [path.join(TOKENS, 'tests', 'validate-figma-emit.mjs')] },
  { name: 'Theme variables and enums', command: npm, args: ['run', 'validate'] },
  { name: 'Colour picker tests', command: npm, args: ['test', '-w', 'packages/colour-picker'], note: 'pins stock values: a deliberate default change needs its expectations updated' },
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
const contrast = run(node, [path.join(ROOT, 'packages', 'colour-picker', 'cli.mjs'), 'check', '--json']);
let contrastLine = 'could not run';
if (contrast.ok) {
  const report = JSON.parse(contrast.output);
  const failing = report.rows.filter((row) => !row.pass);
  contrastLine = failing.length ? `${failing.length} of ${report.rows.length} failing (warn-only)` : `all ${report.rows.length} pass`;
  console.log(contrastLine);
  failing.forEach((row) => console.log(`    ${row.mode} ${row.tokenPath}: ${row.ratio === null ? 'n/a' : `${row.ratio.toFixed(2)}:1`} (target ${row.target}:1)`));
} else {
  console.log('FAILED');
  console.log(`    ${contrast.output.split('\n').join('\n    ')}`);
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
console.log('\nAll gates passed. Commit the token sources, the Figma fixtures and the rebuilt CSS, then import packages/tokens/dist/figma/{light,dark}.tokens.json into Figma.');
