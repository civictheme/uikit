/**
 * Figma -> code ingest.
 *
 * Consumes the two files of a Figma native "Export mode" dump of the Colour
 * collection (Light and Dark: the UI downloads them together as Colour.zip)
 * and merges the values into tokens/color.json, so designer edits in Figma
 * flow to code. Only values change: descriptions, the entry forms, the key
 * order and the mapping file are left as they are.
 *
 * Export facts this relies on (verified against a full dump): aliases arrive
 * as DTCG reference strings with dot-separated Figma paths
 * ("{Interaction.Interaction Text}"); literals arrive as DTCG 2025.10 colour
 * objects with full-float components; each file's doc-level $extensions
 * carries com.figma.modeName. com.figma.* extensions are dropped on ingest.
 *
 * Drift guard: any unknown, missing or renamed variable, a mode-file mix-up,
 * a non-srgb colour or a partly transparent colour fails the whole run.
 * Nothing is written.
 *
 * CLI: node build/figma-ingest.mjs <Light.tokens.json> <Dark.tokens.json>
 *        [--tokens <dir>] [--out <dir>] [--dry-run]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { TOKENS_DIR } from './lib.mjs';
import { figmaNameIndex } from './format.mjs';
import { loadSource } from './source.mjs';
import { applyValues } from './token-write.mjs';

const MODE_NAME_EXTENSION = 'com.figma.modeName';
const MODE_NAMES = { light: 'Light', dark: 'Dark' };

const isToken = (node) => Boolean(node) && typeof node === 'object' && '$value' in node;

/** Flattens an export document to a `figmaName -> $value` map. */
function flattenExport(doc, failures, label) {
  const values = new Map();
  const walk = (node, segments) => {
    if (isToken(node)) {
      if (node.$type !== 'color') failures.push(`${label}: "${segments.join('/')}" has $type "${node.$type}", expected "color"`);
      values.set(segments.join('/'), node.$value);
      return;
    }
    if (node && typeof node === 'object') {
      Object.entries(node).forEach(([key, child]) => {
        if (!key.startsWith('$')) walk(child, [...segments, key]);
      });
    }
  };
  walk(doc, []);
  return values;
}

/**
 * An export $value as the token file stores it: an alias string becomes a
 * `{token.path}` reference; a colour object is byte-rounded to a six-digit
 * hex, or `transparent` at alpha 0.
 */
function literalOf(exportValue, names, failures, context) {
  if (typeof exportValue === 'string') {
    if (!/^\{[^{}]+\}$/.test(exportValue)) {
      failures.push(`${context}: unrecognised string value ${JSON.stringify(exportValue)}`);
      return null;
    }
    // Figma variable names never contain dots, so the dot-separated alias
    // path translates to the slash-separated name unambiguously.
    const figmaName = exportValue.slice(1, -1).replaceAll('.', '/');
    if (!names.has(figmaName)) {
      failures.push(`${context}: alias target "${figmaName}" is not the Figma name of any token`);
      return null;
    }
    return `{${names.get(figmaName)}}`;
  }
  if (!exportValue || typeof exportValue !== 'object' || !Array.isArray(exportValue.components)) {
    failures.push(`${context}: unrecognised value ${JSON.stringify(exportValue)}`);
    return null;
  }
  if (exportValue.colorSpace !== 'srgb') {
    failures.push(`${context}: colorSpace "${exportValue.colorSpace}" is not srgb`);
    return null;
  }
  const alpha = exportValue.alpha ?? 1;
  if (alpha === 0) return 'transparent';
  if (alpha !== 1) {
    failures.push(`${context}: alpha ${alpha} has no form in color.json (six-digit hex or transparent)`);
    return null;
  }
  return `#${exportValue.components.map((channel) => Math.round(channel * 255).toString(16).padStart(2, '0')).join('')}`;
}

function loadExportFile(file, expectedModeName, failures) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf-8'));
  const modeName = doc.$extensions?.[MODE_NAME_EXTENSION];
  if (modeName && modeName !== expectedModeName) {
    failures.push(`${path.basename(file)}: carries ${MODE_NAME_EXTENSION} "${modeName}" but was given as the ${expectedModeName} file. Are the mode files swapped?`);
  }
  return flattenExport(doc, failures, path.basename(file));
}

/**
 * Runs the ingest. Returns `{ changes, tokenCount, changed }` on success;
 * throws with every problem listed, writing nothing, on any failure.
 */
export function ingest({
  lightFile, darkFile, tokensDir = TOKENS_DIR, outDir = tokensDir, dryRun = false,
}) {
  const failures = [];
  const exports = {
    light: loadExportFile(lightFile, MODE_NAMES.light, failures),
    dark: loadExportFile(darkFile, MODE_NAMES.dark, failures),
  };
  const { docs, lookups } = loadSource(tokensDir);
  const tokenPaths = Object.keys(docs.color.tokens);
  const names = figmaNameIndex(tokenPaths, lookups.nameFor);
  const modes = Object.keys(exports);

  const edits = {};
  tokenPaths.forEach((tokenPath) => {
    const figmaName = lookups.nameFor(tokenPath);
    const missingFrom = modes.filter((mode) => !exports[mode].has(figmaName));
    if (missingFrom.length) {
      failures.push(`${tokenPath}: "${figmaName}" is missing from the ${missingFrom.join(' and ')} export. Was it deleted or renamed in Figma?`);
      return;
    }
    const values = Object.fromEntries(modes.map((mode) => [
      mode,
      literalOf(exports[mode].get(figmaName), names, failures, `${tokenPath} (${mode})`),
    ]));
    if (modes.every((mode) => values[mode] !== null)) edits[tokenPath] = values;
  });

  modes.forEach((mode) => {
    exports[mode].forEach((value, figmaName) => {
      if (!names.has(figmaName)) failures.push(`${mode} export: variable "${figmaName}" is not the Figma name of any token. Was it added or renamed in Figma?`);
    });
  });

  if (failures.length) {
    throw new Error(`Figma ingest FAILED, nothing written (${failures.length} problems):\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
  }
  const { changes, changed } = applyValues(edits, {
    tokensDir, outDir, dryRun, label: 'Figma ingest',
  });
  return { changes, tokenCount: tokenPaths.length, changed };
}

/** Runs the command with the given arguments; returns the exit code. */
export function runIngest(args) {
  const dryRun = args.includes('--dry-run');
  const valueFlags = ['--out', '--tokens'];
  const flag = (name) => (args.includes(name) ? path.resolve(args[args.indexOf(name) + 1]) : undefined);
  const positional = args.filter((arg, i) => !arg.startsWith('--') && !valueFlags.includes(args[i - 1]));
  if (positional.length !== 2) {
    console.error(`Usage: node ${path.relative(process.cwd(), fileURLToPath(import.meta.url))} <Light.tokens.json> <Dark.tokens.json> [--tokens <dir>] [--out <dir>] [--dry-run]`);
    return 2;
  }
  try {
    const tokensDir = flag('--tokens') ?? TOKENS_DIR;
    const outDir = flag('--out') ?? tokensDir;
    const result = ingest({
      lightFile: positional[0], darkFile: positional[1], tokensDir, outDir, dryRun,
    });
    const target = dryRun ? '(dry run: nothing written)' : `-> ${path.join(path.relative(process.cwd(), outDir), 'color.json')}`;
    console.log(`Figma ingest: ${result.tokenCount} tokens matched ${target}`);
    if (result.changes.length) {
      console.log(`${result.changes.length} value changes:`);
      result.changes.forEach((change) => console.log(`  - ${change}`));
    } else {
      console.log('No value changes. Figma and code are in sync.');
    }
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) process.exit(runIngest(process.argv.slice(2)));
