/**
 * The check and generate commands over a token directory: the Node-side
 * shells of contrast.mjs and generate.mjs.
 *
 *   check [--strict] [--json] [--tokens <dir>]
 *     Reports every contrast target in the mapping file, per mode. A miss is
 *     a warning; --strict makes it exit 1.
 *
 *   generate [--write] [--json] [--tokens <dir>]
 *     Runs the generation rules in the mapping file from the current brand
 *     colours and reports the palette values they produce. --write saves
 *     them into color.json.
 */
import path from 'path';
import { TOKENS_DIR } from './lib.mjs';
import { resolveTree } from './model.mjs';
import { loadSource } from './source.mjs';
import { checkContrast, targetsFromMeta } from './contrast.mjs';
import { generatePalette } from './generate.mjs';
import { applyValues } from './token-write.mjs';

/** The contrast rows for a token directory. */
export function checkFor(tokensDir = TOKENS_DIR) {
  const { tree, meta } = loadSource(tokensDir);
  return checkContrast(resolveTree(tree), targetsFromMeta(meta));
}

/**
 * Runs the generation rules for a token directory. Returns `{ values, rows,
 * changes }`; with `write`, the values are saved into color.json.
 */
export async function generateFor(tokensDir = TOKENS_DIR, { write = false, outDir = tokensDir } = {}) {
  const { tree, meta } = loadSource(tokensDir);
  const { values, rows } = await generatePalette({ resolved: resolveTree(tree), meta });
  const { changes } = applyValues(values, {
    tokensDir, outDir, dryRun: !write, label: 'Palette generation',
  });
  return { values, rows, changes };
}

function tokensDirFrom(args) {
  const index = args.indexOf('--tokens');
  return index === -1 ? TOKENS_DIR : path.resolve(args[index + 1]);
}

/** Runs the check command; returns the exit code. */
export function runCheck(args) {
  try {
    const rows = checkFor(tokensDirFrom(args));
    const failing = rows.filter((row) => !row.pass);
    if (args.includes('--json')) {
      console.log(JSON.stringify({ rows }, null, 2));
    } else {
      rows.forEach((row) => {
        const ratio = row.ratio === null ? 'n/a' : `${row.ratio.toFixed(2)}:1`;
        console.log(`  ${row.pass ? 'pass' : 'FAIL'}  ${row.mode.padEnd(5)} ${row.tokenPath.padEnd(42)} ${row.value} on ${row.againstValue}  ${ratio} (target ${row.target}:1)`);
      });
      console.log(failing.length
        ? `Contrast: ${failing.length} of ${rows.length} checks below target.`
        : `Contrast: all ${rows.length} checks meet their target.`);
    }
    return failing.length && args.includes('--strict') ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}

/** Runs the generate command; returns the exit code. */
export async function runGenerate(args) {
  try {
    const write = args.includes('--write');
    const tokensDir = tokensDirFrom(args);
    const { values, rows, changes } = await generateFor(tokensDir, { write });
    if (args.includes('--json')) {
      console.log(JSON.stringify({ values, rows, changes }, null, 2));
      return 0;
    }
    rows.filter((row) => row.value !== row.before).forEach((row) => {
      const detail = row.method === 'contrast' ? `  ${row.ratio}:1 on ${row.against.split('.').pop()} (floor ${row.floor}:1)` : '';
      console.log(`  ${row.mode.padEnd(5)} ${row.tokenPath.padEnd(42)} ${row.before} -> ${row.value}${detail}`);
    });
    if (!changes.length) console.log('The palette already matches the generation rules. Nothing to change.');
    else if (write) console.log(`${changes.length} values saved to ${path.join(path.relative(process.cwd(), tokensDir), 'color.json')}. Next: rebuild (npm run tokens:build).`);
    else console.log(`${changes.length} values would change. Run again with --write to save them.`);
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}
