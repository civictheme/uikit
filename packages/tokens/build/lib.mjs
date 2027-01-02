/**
 * Shared token loading and resolution for the build and the tests, so both
 * consume the same path. The pure model (mode handling, flattening, alias
 * resolution) is model.mjs and the file loader is source.mjs; this module
 * adds this package's own directories and re-exports the model.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import { resolveTree } from './model.mjs';
import { loadSource } from './source.mjs';

export {
  MODES,
  MODES_EXTENSION,
  deepMerge,
  mergeTrees,
  treeForMode,
  flattenTree,
  hexOf,
  isAlias,
  aliasTarget,
} from './model.mjs';

export const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The UI Kit's own token files. A theme passes its own directory instead. */
export const TOKENS_DIR = path.join(PACKAGE_DIR, 'tokens');

/** The DTCG tree of the token files in a directory. */
export function loadTokens(tokensDir = TOKENS_DIR) {
  return loadSource(tokensDir).tree;
}

/** Every mode's resolved `{ tokenPath: hex }` map for a tree. */
export function resolveModes(tree = loadTokens()) {
  return resolveTree(tree);
}
