/**
 * npm run test:tokens-watch — checks that a token change reaches a running
 * Storybook, for the sdc and the twig package.
 *
 * For each package it starts the watch build and Storybook on a spare port,
 * changes the light heading colour with `civictheme-tokens set`, waits for
 * Storybook to serve the new value, sets the colour back and waits for the
 * starting value. The generated files are rebuilt at the end.
 *
 * The exit code is 1 when a package fails.
 */
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const TOKENS = path.join(ROOT, 'packages', 'tokens');
const CLI = path.join(TOKENS, 'bin', 'civictheme-tokens.mjs');
const TOKEN = 'color.palette.heading';
const PROPERTY = '--ct-color-heading';
const PROBE = '#123456';
const START_TIMEOUT = 180000;
const CHANGE_TIMEOUT = 60000;

const PACKAGES = [
  { name: 'sdc', port: 6107, file: 'dist/civictheme.variables.css' },
  { name: 'twig', port: 6106, file: 'dist/civictheme.storybook.css' },
];

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const started = [];

const currentValue = () => JSON.parse(fs.readFileSync(path.join(TOKENS, 'tokens', 'color.json'), 'utf-8')).tokens[TOKEN].light;
const original = currentValue();

function setValue(value) {
  const result = spawnSync(process.execPath, [CLI, 'set', TOKEN, '--light', value], { cwd: TOKENS, encoding: 'utf-8' });
  if (result.status !== 0) throw new Error(`set ${TOKEN} ${value} failed: ${result.stdout}${result.stderr}`);
}

/** Starts a command in its own process group, so its children stop with it. */
function start(command, args, cwd) {
  const child = spawn(command, args, { cwd, detached: true, stdio: 'ignore' });
  started.push(child);
  return child;
}

function stopAll() {
  started.splice(0).forEach((child) => {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // The process has already exited.
    }
  });
}

/** The light value Storybook serves for the property, or null. */
async function served(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const match = new RegExp(`(?<![\\w-])${PROPERTY}:\\s*([^;}]+)`).exec(await response.text());
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

async function waitFor(url, value, timeout) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    last = await served(url);
    if (last === value) return { ok: true, last };
    await sleep(500);
  }
  return { ok: false, last };
}

async function check({ name, port, file }) {
  const cwd = path.join(ROOT, 'packages', name);
  const url = `http://127.0.0.1:${port}/${file}`;
  // A failed check can leave the tokens stylesheet at the probe value: the
  // package's first build embeds that stylesheet, so rebuild it first.
  spawnSync(npm, ['run', 'dist'], { cwd: TOKENS, encoding: 'utf-8' });
  start(npm, ['run', 'dist:watch'], cwd);
  start(npx, ['storybook', 'dev', '-p', String(port), '--ci', '--exact-port'], cwd);

  const ready = await waitFor(url, original, START_TIMEOUT);
  if (!ready.ok) return `Storybook did not serve ${PROPERTY}: ${original} within ${START_TIMEOUT / 1000}s (last: ${ready.last ?? 'no response'})`;
  // The watch build and Storybook start together: let the first build end.
  await sleep(3000);

  setValue(PROBE);
  const changed = await waitFor(url, PROBE, CHANGE_TIMEOUT);
  setValue(original);
  if (!changed.ok) return `a change to ${TOKEN} did not reach Storybook within ${CHANGE_TIMEOUT / 1000}s (served: ${changed.last})`;

  const reverted = await waitFor(url, original, CHANGE_TIMEOUT);
  if (!reverted.ok) return `the value set back did not reach Storybook within ${CHANGE_TIMEOUT / 1000}s (served: ${reverted.last})`;
  return null;
}

function cleanUp() {
  stopAll();
  if (currentValue() !== original) setValue(original);
}

process.on('SIGINT', () => {
  cleanUp();
  process.exit(130);
});

let failed = 0;
try {
  for (const entry of PACKAGES) {
    process.stdout.write(`${entry.name}: a token change reaches Storybook... `);
    const problem = await check(entry);
    stopAll();
    console.log(problem ? 'FAIL' : 'PASS');
    if (problem) {
      failed += 1;
      console.log(`    ${problem}`);
    }
  }
} finally {
  cleanUp();
  // The watch builds may have stopped part-way through a rebuild.
  const rebuild = spawnSync(npm, ['run', 'dist'], { cwd: ROOT, encoding: 'utf-8' });
  if (rebuild.status !== 0) {
    failed += 1;
    console.log(`FAIL  npm run dist after the checks:\n${rebuild.stdout}${rebuild.stderr}`);
  }
}

console.log(`\n${PACKAGES.length - Math.min(failed, PACKAGES.length)} of ${PACKAGES.length} passed`);
process.exit(failed ? 1 : 0);
