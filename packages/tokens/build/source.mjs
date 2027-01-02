/**
 * Filesystem loader for the hand-edited token files (format.mjs).
 *
 * Reads `<type>.json` and `<type>.meta.json` for every known token type
 * found in a directory, validates them and returns the DTCG tree the build
 * works on, plus the mapping data. The directory is the caller's: the UI Kit
 * passes its own `tokens/`, a theme passes the one it owns.
 */
import fs from 'fs';
import path from 'path';
import { mergeTrees } from './model.mjs';
import { TOKEN_TYPES, treeFromTokenFile, assertMetaFile, metaLookups } from './format.mjs';

export const tokenFileName = (type) => `${type}.json`;
export const metaFileName = (type) => `${type}.meta.json`;

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (error) {
    throw new Error(`Cannot read ${file}: ${error.message}`, { cause: error });
  }
}

/**
 * Loads every token type present in `dir`.
 *
 * Returns `{ tree, meta, lookups, types, docs }`: the merged DTCG tree, the
 * merged mapping entries keyed by token path, lookup functions over them, the
 * token types found and each type's parsed token file.
 */
export function loadSource(dir) {
  const types = Object.keys(TOKEN_TYPES).filter((type) => fs.existsSync(path.join(dir, tokenFileName(type))));
  if (!types.length) {
    throw new Error(`No token file in ${dir} (expected ${Object.keys(TOKEN_TYPES).map(tokenFileName).join(' or ')})`);
  }
  const trees = [];
  const meta = {};
  const docs = {};
  types.forEach((type) => {
    const doc = readJson(path.join(dir, tokenFileName(type)));
    trees.push(treeFromTokenFile(doc, type));
    docs[type] = doc;
    const metaPath = path.join(dir, metaFileName(type));
    if (fs.existsSync(metaPath)) {
      const typeMeta = readJson(metaPath);
      assertMetaFile(typeMeta, Object.keys(doc.tokens), type);
      Object.entries(typeMeta).forEach(([tokenPath, entry]) => {
        if (tokenPath !== '$schema') meta[tokenPath] = entry;
      });
    }
  });
  return { tree: mergeTrees(...trees), meta, lookups: metaLookups(meta), types, docs };
}
