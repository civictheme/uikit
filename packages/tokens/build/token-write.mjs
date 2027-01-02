/**
 * Shared write path for the token file.
 *
 * Every tool that changes tokens/color.json (the set command, the Figma
 * ingest, the palette generator) goes through applyValues(), so they cannot
 * diverge on the file conventions: six-digit lowercase hex, one token per
 * line, the entry's form and its description preserved, untouched entries
 * and the key order left as they are.
 */
import fs from 'fs';
import path from 'path';
import { resolveTree } from './model.mjs';
import { modeValuesOf, serialiseTokenFile, tokenFileProblems, treeFromTokenFile, withModeValues } from './format.mjs';
import { tokenFileName } from './source.mjs';

/** Reads a token file: `{ file, original, doc }`. */
export function readTokenFile(tokensDir, type = 'color') {
  const file = path.join(tokensDir, tokenFileName(type));
  const original = fs.readFileSync(file, 'utf-8');
  return { file, original, doc: JSON.parse(original) };
}

/**
 * Applies `{ tokenPath: { mode: literal } }` to a token file. A mode left
 * out keeps the value it has now.
 *
 * Returns `{ changes, changed }`: `changes` lists each value that moved as
 * `path mode: old -> new`; `changed` is true when the file content differs.
 * Throws with every problem listed, writing nothing, on an unknown token, an
 * invalid value, an unknown alias target or an alias cycle.
 */
export function applyValues(edits, {
  tokensDir, outDir = tokensDir, type = 'color', dryRun = false, label = 'Token write',
}) {
  const { original, doc } = readTokenFile(tokensDir, type);
  const failures = [];
  const changes = [];
  Object.entries(edits).forEach(([tokenPath, wanted]) => {
    const entry = doc.tokens[tokenPath];
    if (!entry) {
      failures.push(`${tokenPath}: no such token in ${tokenFileName(type)}`);
      return;
    }
    const before = modeValuesOf(entry, doc.modes);
    const after = { ...before };
    Object.entries(wanted).forEach(([mode, value]) => {
      if (!doc.modes.includes(mode)) failures.push(`${tokenPath}: "${mode}" is not a mode of ${tokenFileName(type)}`);
      else if (value !== undefined) after[mode] = value;
    });
    doc.modes.forEach((mode) => {
      if (after[mode] !== before[mode]) changes.push(`${tokenPath} ${mode}: ${before[mode]} -> ${after[mode]}`);
    });
    doc.tokens[tokenPath] = withModeValues(entry, after, doc.modes);
  });

  if (!failures.length) {
    failures.push(...tokenFileProblems(doc, type));
  }
  if (!failures.length) {
    try {
      // Alias cycles surface here, in either mode.
      resolveTree(treeFromTokenFile(doc, type));
    } catch (error) {
      failures.push(error.message);
    }
  }
  if (failures.length) {
    throw new Error(`${label} FAILED, nothing written (${failures.length} problems):\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
  }

  const content = serialiseTokenFile(doc);
  const changed = content !== original;
  if (!dryRun && (changed || outDir !== tokensDir)) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, tokenFileName(type)), content);
  }
  return { changes, changed };
}
