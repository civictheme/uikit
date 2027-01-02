/**
 * Standalone gate: the command runs from a copy of this package with no
 * node_modules and no workspace, on a project's own token files. This is the
 * condition a theme runs it under.
 *
 * A temp directory outside the repository receives a copy of bin/, build/
 * and vendor/ as the tool, and a project with the committed tokens/. From
 * the project directory:
 *
 * 1. build writes dist/tokens, and every file equals this package's dist.
 * 2. check reports the three known failures and exits 0; --strict exits 1.
 * 3. generate reports the palette changes and writes nothing.
 * 4. set changes one line of the project's color.json and a rebuild carries
 *    the new value into the stylesheet.
 * 5. An unknown command exits 2.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PACKAGE_DIR, TOKENS_DIR } from '../build/lib.mjs';

const failures = [];
const expect = (label, condition, detail = '') => {
  if (!condition) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-tokens-standalone-'));
const tool = path.join(tempRoot, 'tool');
const project = path.join(tempRoot, 'project');
['bin', 'build', 'vendor'].forEach((dir) => fs.cpSync(path.join(PACKAGE_DIR, dir), path.join(tool, dir), { recursive: true }));
fs.cpSync(TOKENS_DIR, path.join(project, 'tokens'), { recursive: true });

const run = (...args) => {
  const result = spawnSync(process.execPath, [path.join(tool, 'bin', 'civictheme-tokens.mjs'), ...args], { cwd: project, encoding: 'utf-8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};
const read = (...segments) => fs.readFileSync(path.join(...segments), 'utf-8');

// --- 1. build.
const built = run('build');
expect('build exits 0', built.status === 0, built.output);
const distFiles = ['css/variables.css', 'figma/light.tokens.json', 'figma/dark.tokens.json', 'figma/name-map.json', 'resolved.light.json', 'resolved.dark.json', 'color.tokens.json', 'color.resolver.json'];
if (built.status === 0) {
  distFiles.forEach((file) => {
    expect(`build: dist/tokens/${file} equals the UI Kit's`, read(project, 'dist', 'tokens', file) === read(PACKAGE_DIR, 'dist', file));
  });
}

// --- 2. check.
const checked = run('check');
expect('check exits 0', checked.status === 0, checked.output);
expect('check reports the three known failures', checked.output.includes('3 of 20 checks below target'), checked.output.split('\n').at(-2));
expect('check --strict exits 1', run('check', '--strict').status === 1);
const json = run('check', '--json');
expect('check --json is JSON with 20 rows', json.status === 0 && JSON.parse(json.output).rows.length === 20);

// --- 3. generate.
const before = read(project, 'tokens', 'color.json');
const generated = run('generate');
expect('generate exits 0', generated.status === 0, generated.output);
expect('generate reports the values it would change', /values would change/.test(generated.output), generated.output.split('\n').at(-2));
expect('generate without --write leaves color.json alone', read(project, 'tokens', 'color.json') === before);

// --- 4. set, then build.
const set = run('set', 'color.palette.heading', '--light', '#123');
expect('set exits 0', set.status === 0, set.output);
const after = read(project, 'tokens', 'color.json');
const changedLines = after.split('\n').filter((line, index) => line !== before.split('\n')[index]);
expect('set changes one line', changedLines.length === 1 && changedLines[0].includes('"light": "#112233"'), changedLines.join(' | '));
expect('a rebuild exits 0', run('build').status === 0);
expect('the rebuilt stylesheet carries the new value', read(project, 'dist', 'tokens', 'css', 'variables.css').includes('--ct-color-heading: #112233;'));
expect('the UI Kit token file is untouched', read(TOKENS_DIR, 'color.json') === before);

// --- 5. Usage.
expect('an unknown command exits 2', run('nope').status === 2);
expect('a missing tokens directory fails with its path', /No token file in/.test(run('build', '--tokens', 'missing').output));

fs.rmSync(tempRoot, { recursive: true, force: true });

if (failures.length) {
  console.error(`Standalone validation FAILED (${failures.length} problems):`);
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log(`Standalone validation passed: a copy of the command with no node_modules builds ${distFiles.length} files equal to the UI Kit's from a project's own tokens, and check, generate and set run there.`);
