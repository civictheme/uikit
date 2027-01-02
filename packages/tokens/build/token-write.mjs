/**
 * Shared write path for the token sources.
 *
 * Every tool that rewrites tokens/*.json (the Figma ingest, the colours:set
 * command and sibling tooling applying a recipe) goes through these helpers,
 * so they cannot diverge on the file conventions: colour objects with
 * 6-decimal components and a lowercase hex, `$value` as the light value, the
 * dark value under the io.civictheme.modes extension, and every other
 * property of a token left untouched.
 */
import fs from 'fs';
import path from 'path';
import { PACKAGE_DIR, MODES_EXTENSION, isDtcgSourceFile } from './lib.mjs';

export const TOKENS_DIR = path.join(PACKAGE_DIR, 'tokens');

export const round6 = (value) => Math.round(value * 1e6) / 1e6;

export function isToken(node) {
  return Boolean(node) && typeof node === 'object' && '$value' in node;
}

/** A colour object in the committed-file form, from 0-255 channel bytes. */
export function colourFromBytes(bytes, alpha = 1) {
  return {
    colorSpace: 'srgb',
    components: bytes.map((byte) => round6(byte / 255)),
    alpha: round6(alpha),
    hex: `#${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`,
  };
}

export function sameValue(a, b) {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return a.hex === b.hex && a.alpha === b.alpha;
}

export function describeValue(value) {
  if (value === null || value === undefined) return 'none';
  if (typeof value === 'string') return value;
  return value.alpha === 1 ? value.hex : `${value.hex}/alpha ${value.alpha}`;
}

/** The dark value a token currently resolves with (explicit, else light). */
export function effectiveDark(node) {
  return node.$extensions?.[MODES_EXTENSION]?.dark ?? node.$value;
}

/**
 * Writes a token's light and dark values in place.
 *
 * Merge semantics preserve each token's existing per-mode structure: an
 * explicit dark entry stays explicit even when it now equals light (some
 * committed tokens record an equal dark deliberately, e.g.
 * interaction-focus); one is only ADDED when the modes now diverge.
 */
export function applyModeValues(node, light, dark) {
  node.$value = light;
  const extensions = { ...node.$extensions };
  const hadDark = Boolean(extensions[MODES_EXTENSION] && 'dark' in extensions[MODES_EXTENSION]);
  if (!sameValue(light, dark) || hadDark) {
    // Keep the modes extension in its conventional first position.
    const rest = { ...extensions };
    delete rest[MODES_EXTENSION];
    const modes = { ...extensions[MODES_EXTENSION], dark };
    Object.keys(extensions).forEach((key) => delete extensions[key]);
    extensions[MODES_EXTENSION] = modes;
    Object.assign(extensions, rest);
  }
  if (Object.keys(extensions).length) node.$extensions = extensions;
}

/** Calls `visit(node, tokenPath)` for every token in a parsed source tree. */
export function walkTokens(tree, visit) {
  const walk = (node, segments) => {
    if (isToken(node)) {
      visit(node, segments.join('.'));
      return;
    }
    if (node && typeof node === 'object') {
      Object.entries(node).forEach(([key, child]) => {
        if (!key.startsWith('$')) walk(child, [...segments, key]);
      });
    }
  };
  walk(tree, []);
}

/** The sorted tokens/*.json file names in a source directory. */
export function sourceFileNames(dir = TOKENS_DIR) {
  return fs.readdirSync(dir).filter(isDtcgSourceFile).sort();
}

/** A parsed source tree in the committed-file serialisation. */
export function serialiseTree(tree) {
  return `${JSON.stringify(tree, null, 2)}\n`;
}
