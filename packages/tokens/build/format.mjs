/**
 * The hand-edited token file format (version 2) and its mapping file.
 *
 * A token file is named after its token type (`color.json`) and carries:
 *
 *   {
 *     "version": 2,
 *     "modes": ["light", "dark"],
 *     "tokens": {
 *       "color.palette.heading": { "light": "#002a39", "dark": "#f7fdff" },
 *       "color.component.chip.color": { "$value": "{color.palette.body}" }
 *     }
 *   }
 *
 * A token entry is either `{ "$value": v }` (one value for every mode) or
 * one key per mode; the first declared mode is required and the others
 * default to it. A value is a literal of the token type or an alias
 * (`{token.path}`). `description` is optional.
 *
 * The mapping file (`color.meta.json`) is keyed by token path and carries
 * everything about a token that is not its value or description: Figma name
 * and scopes, contrast target, the `emit` flag and the palette generation
 * rule.
 *
 * This module is pure (no Node built-ins), so browser tooling can share it.
 * It converts a token file to the DTCG tree the rest of the build works on
 * (model.mjs), and serialises both files in their committed one-entry-per-line
 * form.
 */
import { MODES_EXTENSION, isAlias, aliasTarget } from './model.mjs';

export const FORMAT_VERSION = 2;

const RESERVED_KEYS = ['$value', 'description'];
const HEX = /^#[0-9a-f]{6}$/;
const round6 = (value) => Math.round(value * 1e6) / 1e6;

/** Every Figma colour scope: the default for a token the mapping file omits. */
export const ALL_COLOUR_SCOPES = ['FRAME_FILL', 'SHAPE_FILL', 'TEXT_FILL', 'STROKE', 'EFFECT_COLOR'];

/**
 * Token types. Each converts between the literal written in the token file
 * and the DTCG value the build works on. A later token type is one more
 * entry here and one more pair of files.
 */
export const TOKEN_TYPES = {
  color: {
    /** Problem text for an invalid literal, or null. */
    check(literal) {
      if (literal === 'transparent' || (typeof literal === 'string' && HEX.test(literal))) return null;
      return 'expected a six-digit lowercase hex (#rrggbb), "transparent" or an alias';
    },
    /** `#rrggbb` or `transparent` to a DTCG 2025.10 colour object. */
    parse(literal) {
      if (literal === 'transparent') {
        return { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0, hex: '#000000' };
      }
      const bytes = [1, 3, 5].map((index) => parseInt(literal.slice(index, index + 2), 16));
      return { colorSpace: 'srgb', components: bytes.map((byte) => round6(byte / 255)), alpha: 1, hex: literal };
    },
    /** A DTCG colour object to the literal written in the token file. */
    format(value) {
      if (value.alpha === 0) return 'transparent';
      if (value.alpha !== 1) throw new Error(`Partial alpha (${value.alpha}) has no literal form`);
      return value.hex.toLowerCase();
    },
  },
};

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * The problems in a parsed token file, as a list of strings (empty when the
 * file is valid). `type` is the file's token type, from its file name.
 */
export function tokenFileProblems(doc, type) {
  const problems = [];
  const tokenType = TOKEN_TYPES[type];
  if (!tokenType) return [`Unknown token type "${type}"`];
  if (!isObject(doc)) return ['The token file must be a JSON object'];

  Object.keys(doc).forEach((key) => {
    if (!['$schema', 'version', 'modes', 'tokens'].includes(key)) problems.push(`Unknown top-level key "${key}"`);
  });
  if (doc.version !== FORMAT_VERSION) problems.push(`"version" must be ${FORMAT_VERSION}`);

  const modes = Array.isArray(doc.modes) ? doc.modes : null;
  if (!modes || modes.some((mode) => typeof mode !== 'string' || !mode)) {
    problems.push('"modes" must be a list of mode names');
  } else {
    modes.forEach((mode) => {
      if (RESERVED_KEYS.includes(mode) || mode.startsWith('$')) problems.push(`Mode "${mode}" uses a reserved name`);
    });
    if (new Set(modes).size !== modes.length) problems.push('"modes" lists a mode twice');
  }
  if (!isObject(doc.tokens)) {
    problems.push('"tokens" must be an object keyed by token path');
    return problems;
  }
  if (problems.length) return problems;

  const paths = Object.keys(doc.tokens);
  const checkValue = (tokenPath, key, value) => {
    if (isAlias(value)) {
      const target = aliasTarget(value);
      if (!(target in doc.tokens) && target.split('.')[0] === type) {
        problems.push(`${tokenPath}: "${key}" aliases unknown token "${target}"`);
      }
      return;
    }
    const problem = tokenType.check(value);
    if (problem) problems.push(`${tokenPath}: "${key}" is ${JSON.stringify(value)}; ${problem}`);
  };

  paths.forEach((tokenPath) => {
    const segments = tokenPath.split('.');
    if (segments[0] !== type) problems.push(`${tokenPath}: the path must start with "${type}."`);
    if (segments.length < 2 || segments.some((segment) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(segment))) {
      problems.push(`${tokenPath}: path segments are lowercase words joined by hyphens`);
    }
    const entry = doc.tokens[tokenPath];
    if (!isObject(entry)) {
      problems.push(`${tokenPath}: the entry must be an object`);
      return;
    }
    const keys = Object.keys(entry);
    keys.forEach((key) => {
      if (!RESERVED_KEYS.includes(key) && !modes.includes(key)) problems.push(`${tokenPath}: unknown key "${key}"`);
    });
    if ('description' in entry && typeof entry.description !== 'string') problems.push(`${tokenPath}: "description" must be text`);
    const modeKeys = keys.filter((key) => modes.includes(key));
    if ('$value' in entry) {
      if (modeKeys.length) problems.push(`${tokenPath}: use "$value" or mode keys, not both`);
      checkValue(tokenPath, '$value', entry.$value);
    } else if (!modes.length) {
      problems.push(`${tokenPath}: "$value" is required when the file declares no modes`);
    } else if (!(modes[0] in entry)) {
      problems.push(`${tokenPath}: "${modes[0]}" is required (or use "$value")`);
    } else {
      modeKeys.forEach((key) => checkValue(tokenPath, key, entry[key]));
    }
  });

  // A path may not also be a group of another path (color.a and color.a.b).
  const seen = new Set(paths);
  paths.forEach((tokenPath) => {
    const segments = tokenPath.split('.');
    for (let length = 1; length < segments.length; length += 1) {
      if (seen.has(segments.slice(0, length).join('.'))) {
        problems.push(`${tokenPath}: "${segments.slice(0, length).join('.')}" is also a token`);
      }
    }
  });
  return problems;
}

/** The problems in a parsed mapping file, as a list of strings. */
export function metaFileProblems(meta, tokenPaths) {
  const problems = [];
  if (!isObject(meta)) return ['The mapping file must be a JSON object keyed by token path'];
  const known = new Set(tokenPaths);
  Object.entries(meta).forEach(([tokenPath, entry]) => {
    if (tokenPath === '$schema') return;
    if (!known.has(tokenPath)) {
      problems.push(`${tokenPath}: no such token in the token file`);
      return;
    }
    if (!isObject(entry)) {
      problems.push(`${tokenPath}: the entry must be an object`);
      return;
    }
    Object.keys(entry).forEach((key) => {
      if (!['figma', 'contrast', 'emit', 'generate'].includes(key)) problems.push(`${tokenPath}: unknown key "${key}"`);
    });
    if ('emit' in entry && typeof entry.emit !== 'boolean') problems.push(`${tokenPath}: "emit" must be true or false`);
    if ('figma' in entry) {
      const { name, scopes, ...rest } = isObject(entry.figma) ? entry.figma : { invalid: true };
      if (Object.keys(rest).length) problems.push(`${tokenPath}: "figma" takes "name" and "scopes"`);
      if (name !== undefined && (typeof name !== 'string' || !name)) problems.push(`${tokenPath}: "figma.name" must be text`);
      if (scopes !== undefined && (!Array.isArray(scopes) || scopes.some((scope) => !ALL_COLOUR_SCOPES.includes(scope)))) {
        problems.push(`${tokenPath}: "figma.scopes" must list scopes from ${ALL_COLOUR_SCOPES.join(', ')}`);
      }
    }
    if ('contrast' in entry) {
      const { target, against } = isObject(entry.contrast) ? entry.contrast : {};
      if (typeof target !== 'number' || !(target > 1 && target <= 21)) problems.push(`${tokenPath}: "contrast.target" must be a number above 1, up to 21`);
      if (!known.has(against)) problems.push(`${tokenPath}: "contrast.against" must be a token path`);
    }
    if ('generate' in entry && !isObject(entry.generate)) problems.push(`${tokenPath}: "generate" must be an object`);
  });
  return problems;
}

function assertValid(problems, label) {
  if (problems.length) {
    throw new Error(`${label} is invalid:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }
}

/**
 * Converts a valid token file to a DTCG tree: the first mode's value in
 * `$value`, the other modes under `$extensions["io.civictheme.modes"]`.
 * A mode the entry states is recorded even when it equals the default.
 */
export function treeFromTokenFile(doc, type) {
  assertValid(tokenFileProblems(doc, type), `The ${type} token file`);
  const tokenType = TOKEN_TYPES[type];
  const toValue = (value) => (isAlias(value) ? value : tokenType.parse(value));
  const [defaultMode, ...otherModes] = doc.modes;
  const tree = {};
  Object.entries(doc.tokens).forEach(([tokenPath, entry]) => {
    const segments = tokenPath.split('.');
    const leaf = segments.pop();
    let group = tree;
    segments.forEach((segment) => {
      group[segment] = group[segment] || {};
      group = group[segment];
    });
    const token = {};
    if ('$value' in entry) {
      token.$value = toValue(entry.$value);
    } else {
      token.$value = toValue(entry[defaultMode]);
      const modes = {};
      otherModes.forEach((mode) => {
        if (mode in entry) modes[mode] = toValue(entry[mode]);
      });
      if (Object.keys(modes).length) token.$extensions = { [MODES_EXTENSION]: modes };
    }
    if (entry.description) token.$description = entry.description;
    group[leaf] = token;
  });
  return tree;
}

const titleCase = (slug) => slug.split('-').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');

/**
 * The Figma variable name derived from a token path, for a token whose
 * mapping entry states none: `Component/<Component>/<Property>` for a
 * component token, `Custom/<Name>` for anything else.
 */
export function derivedFigmaName(tokenPath) {
  const segments = tokenPath.split('.');
  if (segments.length === 4 && segments[1] === 'component') {
    return `Component/${titleCase(segments[2])}/${titleCase(segments[3])}`;
  }
  return `Custom/${titleCase(segments[segments.length - 1])}`;
}

/** Lookup functions over a valid mapping file. */
export function metaLookups(meta) {
  return {
    nameFor: (tokenPath) => meta[tokenPath]?.figma?.name ?? derivedFigmaName(tokenPath),
    scopesFor: (tokenPath) => meta[tokenPath]?.figma?.scopes ?? ALL_COLOUR_SCOPES,
    isEmitted: (tokenPath) => meta[tokenPath]?.emit !== false,
    contrastFor: (tokenPath) => meta[tokenPath]?.contrast ?? null,
    generateFor: (tokenPath) => meta[tokenPath]?.generate ?? null,
  };
}

/**
 * The Figma variable name -> token path map for a set of token paths: the
 * ingest direction. Throws when two tokens share a name.
 */
export function figmaNameIndex(tokenPaths, nameFor) {
  const index = new Map();
  tokenPaths.forEach((tokenPath) => {
    const name = nameFor(tokenPath);
    if (index.has(name)) throw new Error(`Figma name "${name}" is used by ${index.get(name)} and ${tokenPath}`);
    index.set(name, tokenPath);
  });
  return index;
}

/**
 * A value typed by a person, as the literal the token file stores: a hex is
 * lowercased and a three-digit hex expanded; a token path becomes an alias.
 * Throws on anything else.
 */
export function normaliseValue(raw, type = 'color') {
  const value = String(raw).trim();
  const lower = value.toLowerCase();
  if (type === 'color' && /^#[0-9a-f]{3}$/.test(lower)) {
    return `#${[...lower.slice(1)].map((digit) => digit + digit).join('')}`;
  }
  if (TOKEN_TYPES[type].check(lower) === null) return lower;
  const target = isAlias(value) ? aliasTarget(value) : value;
  if (new RegExp(`^${type}(\\.[a-z0-9]+(-[a-z0-9]+)*)+$`).test(target)) return `{${target}}`;
  throw new Error(`"${raw}" is not a hex colour (#rgb or #rrggbb), "transparent" or a token path`);
}

/** The value a token entry states or defaults to in each mode. */
export function modeValuesOf(entry, modes) {
  return Object.fromEntries(modes.map((mode) => [mode, '$value' in entry ? entry.$value : entry[mode] ?? entry[modes[0]]]));
}

/**
 * A token entry with new mode values. The entry's form is preserved: a mode
 * it states stays stated, even when it now equals the default; a mode is
 * added only when its value differs from the default; an entry with one
 * value for every mode stays in the `$value` form while the modes agree.
 */
export function withModeValues(entry, values, modes) {
  const [defaultMode, ...otherModes] = modes;
  const next = {};
  if ('$value' in entry && otherModes.every((mode) => values[mode] === values[defaultMode])) {
    next.$value = values[defaultMode];
  } else {
    next[defaultMode] = values[defaultMode];
    otherModes.forEach((mode) => {
      if (mode in entry || values[mode] !== values[defaultMode]) next[mode] = values[mode];
    });
  }
  if ('description' in entry) next.description = entry.description;
  return next;
}

/** Throws unless the mapping file is valid for the given token paths. */
export function assertMetaFile(meta, tokenPaths, type) {
  assertValid(metaFileProblems(meta, tokenPaths), `The ${type} mapping file`);
}

/** JSON on one line with a space after each separator. */
function inline(value) {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (isObject(value)) {
    const entries = Object.entries(value).map(([key, child]) => `${JSON.stringify(key)}: ${inline(child)}`);
    return entries.length ? `{ ${entries.join(', ')} }` : '{}';
  }
  return JSON.stringify(value);
}

/** A token file in its committed form: one token per line. */
export function serialiseTokenFile(doc) {
  const lines = ['{'];
  if ('$schema' in doc) lines.push(`  "$schema": ${JSON.stringify(doc.$schema)},`);
  lines.push(`  "version": ${JSON.stringify(doc.version)},`);
  lines.push(`  "modes": ${inline(doc.modes)},`);
  lines.push('  "tokens": {');
  const entries = Object.entries(doc.tokens);
  entries.forEach(([tokenPath, entry], index) => {
    lines.push(`    ${JSON.stringify(tokenPath)}: ${inline(entry)}${index < entries.length - 1 ? ',' : ''}`);
  });
  lines.push('  }', '}');
  return `${lines.join('\n')}\n`;
}

/** A mapping file in its committed form: one token per line. */
export function serialiseMetaFile(meta) {
  const entries = Object.entries(meta);
  const lines = entries.map(([tokenPath, entry], index) => `  ${JSON.stringify(tokenPath)}: ${inline(entry)}${index < entries.length - 1 ? ',' : ''}`);
  return `{\n${lines.join('\n')}\n}\n`;
}
