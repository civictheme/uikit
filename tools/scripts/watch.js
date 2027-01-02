/**
 * Runs a command once, then again each time a file in a directory changes.
 *
 *   node tools/scripts/watch.js <directory> -- <command> [args]
 *
 * `npm run tokens:watch` uses it to rebuild after every edit to
 * packages/tokens/tokens. Changes that arrive during a run start one more
 * run when it ends.
 */
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const DEBOUNCE_MS = 150;

const argv = process.argv.slice(2);
const separator = argv.indexOf('--');
const [directory] = argv;
const [command, ...commandArgs] = separator === -1 ? [] : argv.slice(separator + 1);

if (!directory || separator !== 1 || !command) {
  console.error('Usage: node tools/scripts/watch.js <directory> -- <command> [args]');
  process.exit(2);
}

const watched = path.resolve(directory);
let running = false;
let pending = false;
let timer;

function run(reason) {
  if (running) {
    pending = true;
    return;
  }
  running = true;
  console.log(`\n[watch] ${reason}: ${command} ${commandArgs.join(' ')}`);
  const child = spawn(command, commandArgs, { stdio: 'inherit' });
  const done = (result) => {
    running = false;
    console.log(`[watch] ${result}. Watching ${path.relative(process.cwd(), watched) || '.'}`);
    if (pending) {
      pending = false;
      run('changed during the last run');
    }
  };
  child.on('error', (error) => done(`could not start: ${error.message}`));
  child.on('exit', (code) => done(code === 0 ? 'done' : `exited with code ${code}`));
}

fs.watch(watched, { recursive: true }, (event, filename) => {
  clearTimeout(timer);
  timer = setTimeout(() => run(`${filename ?? 'a file'} changed`), DEBOUNCE_MS);
});

run('first run');
