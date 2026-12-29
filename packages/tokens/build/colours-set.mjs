/**
 * colours:set — change a token's colour without hand-writing a colour object.
 *
 * Writes the committed-file form (6-decimal components, lowercase hex, light
 * as `$value`, dark under the io.civictheme.modes extension) into the right
 * tokens/*.json file, through the same write path as the Figma ingest. Only
 * the mode values change: `$description` and every other extension are kept.
 *
 * A value is a hex (#rgb, #rrggbb, #rrggbbaa), `transparent`, or an alias
 * (`color.palette.body` or `{color.palette.body}`).
 *
 * Mode semantics (the ingest merge rules):
 *   --light only  light changes; dark keeps its current effective value (an
 *                 explicit dark entry is added when dark was implicit)
 *   --dark only   writes the explicit dark entry
 *   --both        both modes; an existing explicit dark entry stays explicit
 *   --alias X     shorthand for --both {X}
 *
 * Fails, writing nothing, on an unknown token path, a malformed value, an
 * unknown alias target or an alias cycle.
 *
 * CLI: node build/colours-set.mjs <token.path> [--light <value>]
 *        [--dark <value>] [--both <value>] [--alias <token.path>] [--dry-run]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { mergeTrees, resolveTree } from './model.mjs';
import { TOKENS_DIR, colourFromBytes, sameValue, describeValue, effectiveDark, applyModeValues, walkTokens, sourceFileNames, serialiseTree } from './token-write.mjs';

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const TOKEN_PATH = /^color(\.[a-z0-9]+(-[a-z0-9]+)*)+$/;

/**
 * A user-supplied value in the committed-file form: a colour object for a
 * hex or `transparent`, a `{token.path}` reference for an alias. Throws on
 * anything else.
 */
export function parseValue(raw) {
  if (raw && typeof raw === 'object') {
    // An existing colour object (e.g. from a recipe-applied tree): rebuilt
    // from its hex so the committed-file conventions always hold.
    if (typeof raw.hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(raw.hex)) throw new Error(`${JSON.stringify(raw)} is not a colour object with a #rrggbb hex`);
    const bytes = [1, 3, 5].map((offset) => parseInt(raw.hex.slice(offset, offset + 2), 16));
    return colourFromBytes(bytes, raw.alpha ?? 1);
  }
  const value = String(raw).trim();
  if (value.toLowerCase() === 'transparent') return colourFromBytes([0, 0, 0], 0);
  if (HEX.test(value)) {
    let digits = value.slice(1).toLowerCase();
    if (digits.length === 3) digits = [...digits].map((digit) => digit + digit).join('');
    const bytes = [0, 2, 4].map((offset) => parseInt(digits.slice(offset, offset + 2), 16));
    const alpha = digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1;
    return colourFromBytes(bytes, alpha);
  }
  const target = value.startsWith('{') && value.endsWith('}') ? value.slice(1, -1) : value;
  if (TOKEN_PATH.test(target)) return `{${target}}`;
  throw new Error(`"${raw}" is not a hex colour (#rgb, #rrggbb, #rrggbbaa), "transparent" or a token path alias`);
}

/**
 * Applies a list of `{ tokenPath, light?, dark? }` edits (values as accepted
 * by parseValue; an omitted mode keeps its current effective value). Returns
 * `{ changes, files }` — `files` lists the source files rewritten. Throws
 * with every problem listed, writing nothing, on any failure.
 */
export function setColours(edits, { tokensDir = TOKENS_DIR, outDir = tokensDir, dryRun = false } = {}) {
  const failures = [];
  const wanted = new Map();
  edits.forEach((edit) => {
    if (edit.light === undefined && edit.dark === undefined) {
      failures.push(`${edit.tokenPath}: no value given`);
      return;
    }
    const parsed = { ...wanted.get(edit.tokenPath) };
    ['light', 'dark'].forEach((mode) => {
      if (edit[mode] === undefined) return;
      try {
        parsed[mode] = parseValue(edit[mode]);
      } catch (error) {
        failures.push(`${edit.tokenPath} (${mode}): ${error.message}`);
      }
    });
    wanted.set(edit.tokenPath, parsed);
  });

  const sources = sourceFileNames(tokensDir).map((file) => {
    const original = fs.readFileSync(path.join(tokensDir, file), 'utf-8');
    return { file, original, tree: JSON.parse(original) };
  });
  const changes = [];
  const found = new Set();

  sources.forEach(({ tree }) => {
    walkTokens(tree, (node, tokenPath) => {
      const edit = wanted.get(tokenPath);
      if (!edit) return;
      found.add(tokenPath);
      const oldLight = node.$value;
      const oldDark = effectiveDark(node);
      const light = edit.light ?? oldLight;
      const dark = edit.dark ?? oldDark;
      if (!sameValue(light, oldLight)) changes.push(`${tokenPath} light: ${describeValue(oldLight)} -> ${describeValue(light)}`);
      if (!sameValue(dark, oldDark)) changes.push(`${tokenPath} dark: ${describeValue(oldDark)} -> ${describeValue(dark)}`);
      applyModeValues(node, light, dark);
    });
  });

  wanted.forEach((edit, tokenPath) => {
    if (!found.has(tokenPath)) failures.push(`${tokenPath}: no such token in ${path.relative(process.cwd(), tokensDir) || '.'}/*.json`);
  });

  if (!failures.length) {
    try {
      // Unknown alias targets and alias cycles surface here, in either mode.
      // Cloned: mergeTrees merges later files into the first file's objects.
      resolveTree(mergeTrees(...sources.map(({ tree }) => structuredClone(tree))));
    } catch (error) {
      failures.push(error.message);
    }
  }

  if (failures.length) {
    throw new Error(`Colour write FAILED, nothing written (${failures.length} problems):\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
  }

  const files = [];
  sources.forEach(({ file, original, tree }) => {
    const content = serialiseTree(tree);
    if (content === original && outDir === tokensDir) return;
    if (content !== original) files.push(file);
    if (!dryRun) {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, file), content);
    }
  });
  return { changes, files };
}

function usage() {
  return `Usage: node ${path.relative(process.cwd(), fileURLToPath(import.meta.url))} <token.path> [--light <value>] [--dark <value>] [--both <value>] [--alias <token.path>] [--dry-run]

  <value>  a hex (#rgb, #rrggbb, #rrggbbaa), "transparent", or a token path alias
  --light  set the light value; dark keeps its current value
  --dark   set the dark value
  --both   set both modes to one value
  --alias  point both modes at another token (same as --both <token.path>)

Examples:
  colours:set -- color.palette.heading --light "#1a2b3c" --dark "#f0f4f8"
  colours:set -- color.component.label.color --alias color.palette.body`;
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  const args = process.argv.slice(2);
  const flags = {};
  const positional = [];
  let dryRun = false;
  let bad = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (['--light', '--dark', '--both', '--alias'].includes(arg)) {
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
    process.exit(2);
  }
  try {
    const edit = { tokenPath: positional[0], light: both ?? flags.light, dark: both ?? flags.dark };
    const result = setColours([edit], { dryRun });
    if (!result.changes.length) {
      console.log(`${edit.tokenPath}: already at that value — nothing to change.`);
    } else {
      console.log(`${result.changes.length} value ${result.changes.length === 1 ? 'change' : 'changes'}${dryRun ? ' (dry run — nothing written)' : ` -> ${result.files.map((file) => path.join(path.relative(process.cwd(), TOKENS_DIR), file)).join(', ')}`}:`);
      result.changes.forEach((change) => console.log(`  - ${change}`));
      if (!dryRun) console.log('Next: npm run colours (from the repo root) to rebuild and run the gates.');
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
