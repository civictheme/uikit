/**
 * The set command: change a token's value in tokens/color.json from the
 * command line.
 *
 * A value is a hex (#rgb or #rrggbb), `transparent`, or an alias
 * (`color.palette.body` or `{color.palette.body}`). A three-digit hex is
 * expanded and uppercase is lowercased, so the file only ever carries
 * six-digit lowercase hex.
 *
 * Modes:
 *   --light only  light changes; dark keeps its current value
 *   --dark only   dark changes; light keeps its current value
 *   --both        both modes take one value
 *   --alias X     shorthand for --both {X}
 *
 * Fails, writing nothing, on an unknown token path, a malformed value, an
 * unknown alias target or an alias cycle.
 *
 * CLI: node build/set.mjs <token.path> [--light <value>] [--dark <value>]
 *        [--both <value>] [--alias <token.path>] [--dry-run] [--tokens <dir>]
 */
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { TOKENS_DIR } from './lib.mjs';
import { normaliseValue } from './format.mjs';
import { applyValues } from './token-write.mjs';

/**
 * Applies a list of `{ tokenPath, light?, dark? }` edits, with values as a
 * person types them. Returns `{ changes, changed }`. Throws with every
 * problem listed, writing nothing, on any failure.
 */
export function setColours(edits, { tokensDir = TOKENS_DIR, outDir = tokensDir, dryRun = false } = {}) {
  const failures = [];
  const wanted = {};
  edits.forEach((edit) => {
    const modes = Object.keys(edit).filter((key) => key !== 'tokenPath' && edit[key] !== undefined);
    if (!modes.length) {
      failures.push(`${edit.tokenPath}: no value given`);
      return;
    }
    wanted[edit.tokenPath] = { ...wanted[edit.tokenPath] };
    modes.forEach((mode) => {
      try {
        wanted[edit.tokenPath][mode] = normaliseValue(edit[mode]);
      } catch (error) {
        failures.push(`${edit.tokenPath} (${mode}): ${error.message}`);
      }
    });
  });
  if (failures.length) {
    throw new Error(`Colour write FAILED, nothing written (${failures.length} problems):\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
  }
  return applyValues(wanted, {
    tokensDir, outDir, dryRun, label: 'Colour write',
  });
}

function usage() {
  return `Usage: node ${path.relative(process.cwd(), fileURLToPath(import.meta.url))} <token.path> [--light <value>] [--dark <value>] [--both <value>] [--alias <token.path>] [--dry-run] [--tokens <dir>]

  <value>   a hex (#rgb or #rrggbb), "transparent", or a token path
  --light   set the light value; dark keeps its current value
  --dark    set the dark value; light keeps its current value
  --both    set both modes to one value
  --alias   point both modes at another token (same as --both <token.path>)
  --tokens  the directory with color.json (default: this package's tokens/)

Examples:
  tokens:set -- color.palette.heading --light "#1a2b3c" --dark "#f0f4f8"
  tokens:set -- color.component.label.color --alias color.palette.body`;
}

/** Runs the command with the given arguments; returns the exit code. */
export function runSet(args) {
  const flags = {};
  const positional = [];
  let dryRun = false;
  let bad = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (['--light', '--dark', '--both', '--alias', '--tokens'].includes(arg)) {
      if (args[i + 1] === undefined) bad = true;
      flags[arg.slice(2)] = args[i + 1];
      i += 1;
    } else if (arg.startsWith('--')) {
      bad = true;
    } else {
      positional.push(arg);
    }
  }
  const both = flags.both ?? flags.alias;
  const mixed = both !== undefined && (flags.light !== undefined || flags.dark !== undefined);
  const twoBoth = flags.both !== undefined && flags.alias !== undefined;
  const none = both === undefined && flags.light === undefined && flags.dark === undefined;
  if (bad || positional.length !== 1 || mixed || twoBoth || none) {
    console.error(usage());
    return 2;
  }
  const tokensDir = flags.tokens ? path.resolve(flags.tokens) : TOKENS_DIR;
  try {
    const edit = { tokenPath: positional[0], light: both ?? flags.light, dark: both ?? flags.dark };
    const result = setColours([edit], { tokensDir, dryRun });
    if (!result.changes.length) {
      console.log(`${edit.tokenPath}: already at that value. Nothing to change.`);
    } else {
      const target = dryRun ? ' (dry run: nothing written)' : ` -> ${path.join(path.relative(process.cwd(), tokensDir), 'color.json')}`;
      console.log(`${result.changes.length} value ${result.changes.length === 1 ? 'change' : 'changes'}${target}:`);
      result.changes.forEach((change) => console.log(`  - ${change}`));
      if (!dryRun) console.log('Next: rebuild (npm run tokens:build) and run the checks (npm run tokens:check).');
    }
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) process.exit(runSet(process.argv.slice(2)));
