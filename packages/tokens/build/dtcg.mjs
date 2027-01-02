/**
 * The standard outputs: a Design Tokens Format Module 2025.10 token file and
 * a Resolver Module 2025.10 document. Pure: no Node built-ins.
 *
 *   color.tokens.json    every token at its default-mode value, with
 *                        `$description`, and no vendor extensions
 *   color.resolver.json  one set (the token file) and one modifier, `mode`,
 *                        whose contexts state the tokens that differ from
 *                        the default mode
 *
 * A tool that reads the two resolves any mode without knowing this
 * package's own file format. resolveDocument() is that resolution, as the
 * Resolver Module defines it, and the test compares it with the build's own.
 */
import { MODES, MODES_EXTENSION, flattenTree, isAlias, aliasTarget, hexOf } from './model.mjs';

export const DTCG_VERSION = '2025.10';
export const MODIFIER = 'mode';

/** A token tree from `[tokenPath, token]` pairs. Root groups state the type. */
function treeOf(entries) {
  const tree = {};
  entries.forEach(([tokenPath, token]) => {
    const segments = tokenPath.split('.');
    const leaf = segments.pop();
    let group = tree;
    segments.forEach((segment, depth) => {
      if (!group[segment]) group[segment] = depth === 0 ? { $type: segment } : {};
      group = group[segment];
    });
    group[leaf] = token;
  });
  return tree;
}

/** The token file: every token at its default-mode value. */
export function dtcgTokens(tree) {
  return treeOf(Object.entries(flattenTree(tree)).map(([tokenPath, token]) => {
    const out = { $value: token.$value };
    if (token.$description) out.$description = token.$description;
    return [tokenPath, out];
  }));
}

/** The tokens a mode states a value for, as a token tree. */
function contextTree(tree, mode) {
  return treeOf(Object.entries(flattenTree(tree))
    .filter(([, token]) => token.$extensions?.[MODES_EXTENSION] && mode in token.$extensions[MODES_EXTENSION])
    .map(([tokenPath, token]) => [tokenPath, { $value: token.$extensions[MODES_EXTENSION][mode] }]));
}

/**
 * The resolver document. `tokensFile` is the token file's name, referenced
 * relative to the resolver document.
 */
export function dtcgResolver(tree, { tokensFile, name = 'CivicTheme colour tokens' }) {
  const [defaultMode, ...otherModes] = MODES;
  const contexts = { [defaultMode]: [] };
  otherModes.forEach((mode) => {
    contexts[mode] = [contextTree(tree, mode)];
  });
  return {
    name,
    version: DTCG_VERSION,
    description: `Resolves the tokens for one mode. The "${defaultMode}" context is the token file as written; each other context states the tokens that differ.`,
    sets: {
      base: { sources: [{ $ref: tokensFile }] },
    },
    modifiers: {
      [MODIFIER]: { description: 'The colour mode.', contexts, default: defaultMode },
    },
    resolutionOrder: [{ $ref: '#/sets/base' }, { $ref: `#/modifiers/${MODIFIER}` }],
  };
}

/**
 * Resolves a resolver document for an input such as `{ mode: 'dark' }`, as
 * the Resolver Module defines: walk `resolutionOrder`; a set combines its
 * sources in order; a modifier combines the sources of the chosen context;
 * a later token replaces an earlier one; aliases resolve at the end.
 * `loadFile(ref)` returns the parsed token file a `$ref` names.
 *
 * Returns the flat `{ tokenPath: hex }` map.
 */
export function resolveDocument(resolver, loadFile, input = {}) {
  if (resolver.version !== DTCG_VERSION) throw new Error(`Resolver version must be ${DTCG_VERSION}`);
  const flat = {};
  const take = (sources) => sources.forEach((source) => {
    Object.assign(flat, flattenTree('$ref' in source ? loadFile(source.$ref) : source));
  });
  const pointer = (ref) => {
    const match = /^#\/(sets|modifiers)\/(.+)$/.exec(ref);
    if (!match || !resolver[match[1]]?.[match[2]]) throw new Error(`Invalid reference "${ref}"`);
    return { kind: match[1], name: match[2], value: resolver[match[1]][match[2]] };
  };
  Object.keys(input).forEach((key) => {
    if (!resolver.modifiers?.[key]) throw new Error(`Unknown modifier "${key}"`);
  });
  resolver.resolutionOrder.forEach((item) => {
    const { kind, name, value } = pointer(item.$ref);
    if (kind === 'sets') {
      take(value.sources);
      return;
    }
    const context = input[name] ?? value.default;
    if (!(context in value.contexts)) throw new Error(`Modifier "${name}" has no context "${context}"`);
    take(value.contexts[context]);
  });

  const out = {};
  const resolving = new Set();
  const resolvePath = (tokenPath) => {
    if (tokenPath in out) return out[tokenPath];
    if (!(tokenPath in flat)) throw new Error(`Alias references unknown token "${tokenPath}"`);
    if (resolving.has(tokenPath)) throw new Error(`Alias cycle through "${tokenPath}"`);
    resolving.add(tokenPath);
    const value = flat[tokenPath].$value;
    out[tokenPath] = isAlias(value) ? resolvePath(aliasTarget(value)) : hexOf(value);
    resolving.delete(tokenPath);
    return out[tokenPath];
  };
  Object.keys(flat).forEach(resolvePath);
  return out;
}
