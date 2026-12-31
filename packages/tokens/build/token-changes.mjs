/**
 * Token change operations: the model behind apply-token-changes.mjs.
 *
 * A change file is an ordered list of operations, each tagged with a stage.
 * This module applies one stage of it to parsed token source trees. It reads
 * and changes the trees in memory only, so the same code checks a change file
 * (generate-token-changes.mjs) and applies it (apply-token-changes.mjs).
 *
 * Values in a change file are strings: a DTCG alias (`{color.palette.body}`),
 * a hex colour (`#002937`) or `transparent`.
 *
 * Guards:
 *  - an operation that is already applied is skipped;
 *  - `repoint` and `rename` check the old state first and stop on a mismatch;
 *  - a stage is refused while an operation of an earlier stage is pending.
 */
import { MODES_EXTENSION, isAlias, aliasTarget } from './model.mjs';
import { applyModeValues, colourFromBytes, effectiveDark, isToken, walkTokens } from './token-write.mjs';

export const STAGES = ['1', '2', '3', '4a', '4b', '4c', '4d', '5', '5b'];

export const OPERATIONS = ['add-palette', 'add-constant', 'add', 'repoint', 'rename', 'move'];

/** The source file each token tier is stored in. */
export const TIER_FILES = {
  brand: 'color.brand.json',
  palette: 'color.palette.json',
  special: 'color.special.json',
  component: 'color.components.json',
};

/** A change-file value string for a committed `$value`. */
export function valueToString(value) {
  if (typeof value === 'string') return value;
  if (value.alpha === 0) return 'transparent';
  if (value.alpha !== 1) throw new Error(`Unsupported alpha ${value.alpha} on ${value.hex}`);
  return value.hex.toLowerCase();
}

/** The committed `$value` for a change-file value string. */
export function valueFromString(text) {
  if (isAlias(text)) return text;
  if (text === 'transparent') return colourFromBytes([0, 0, 0], 0);
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(text);
  if (!match) throw new Error(`Unsupported value "${text}": expected an alias, #rrggbb or transparent`);
  return colourFromBytes(match.slice(1).map((pair) => parseInt(pair, 16)));
}

/** The old path -> new path map of every rename and move in a change file. */
export function renameMapOf(operations) {
  return Object.fromEntries(operations.filter((op) => op.op === 'rename' || op.op === 'move').map((op) => [op.from, op.to]));
}

/**
 * Token source trees keyed by file name, with the lookups the operations need.
 * `renames` maps old paths to new ones, so an operation written against an
 * old name still finds its token after a later stage renamed it.
 */
export class TokenSources {
  constructor(files, renames = {}) {
    this.files = files;
    this.renames = renames;
  }

  /** The newest name of a path. */
  current(tokenPath) {
    return this.renames[tokenPath] ?? tokenPath;
  }

  find(tokenPath) {
    const segments = tokenPath.split('.');
    for (const [file, tree] of Object.entries(this.files)) {
      let node = tree;
      let parent = null;
      for (const segment of segments) {
        parent = node;
        node = node && typeof node === 'object' ? node[segment] : undefined;
      }
      if (isToken(node)) return { file, parent, key: segments.at(-1), node };
    }
    return null;
  }

  /** The token at a path, under its old or its new name. */
  locate(tokenPath) {
    return this.find(tokenPath) ?? this.find(this.current(tokenPath));
  }

  /** A value with its alias target moved to the target's newest name. */
  canonical(text) {
    return isAlias(text) ? `{${this.current(aliasTarget(text))}}` : text;
  }

  values(node) {
    return {
      light: this.canonical(valueToString(node.$value)),
      dark: this.canonical(valueToString(effectiveDark(node))),
    };
  }

  same(node, want) {
    const have = this.values(node);
    return have.light === this.canonical(want.light) && have.dark === this.canonical(want.dark);
  }

  /** An alias target as it is named in the trees right now. */
  present(text) {
    if (!isAlias(text)) return text;
    const target = aliasTarget(text);
    if (this.find(target)) return text;
    const renamed = this.current(target);
    if (this.find(renamed)) return `{${renamed}}`;
    const old = Object.keys(this.renames).find((from) => this.renames[from] === target && this.find(from));
    if (old) return `{${old}}`;
    throw new Error(`Alias target "${target}" does not exist`);
  }

  set(node, want) {
    applyModeValues(node, valueFromString(this.present(want.light)), valueFromString(this.present(want.dark)));
  }

  add(tokenPath, want) {
    const segments = tokenPath.split('.');
    const file = TIER_FILES[segments[1]];
    if (!file) throw new Error(`No source file for the "${segments[1]}" tier of "${tokenPath}"`);
    this.files[file] = this.files[file] ?? {};
    let group = this.files[file];
    segments.slice(0, -1).forEach((segment) => {
      group[segment] = group[segment] ?? {};
      group = group[segment];
    });
    const node = { $value: null };
    group[segments.at(-1)] = node;
    this.set(node, want);
  }

  /** Moves a token to a new path and points every alias of it there. */
  rename(from, to) {
    const found = this.find(from);
    const fromSegments = from.split('.');
    const toSegments = to.split('.');
    const sameGroup = fromSegments.slice(0, -1).join('.') === toSegments.slice(0, -1).join('.');
    if (sameGroup) {
      // Rebuild the group so the token stays at its position in the file.
      const entries = Object.entries(found.parent).map(([key, value]) => (key === found.key ? [toSegments.at(-1), value] : [key, value]));
      Object.keys(found.parent).forEach((key) => delete found.parent[key]);
      entries.forEach(([key, value]) => { found.parent[key] = value; });
    } else {
      delete found.parent[found.key];
      let group = this.files[found.file];
      toSegments.slice(0, -1).forEach((segment) => {
        group[segment] = group[segment] ?? {};
        group = group[segment];
      });
      group[toSegments.at(-1)] = found.node;
      // Drop the old group once it is empty.
      if (!Object.keys(found.parent).some((key) => !key.startsWith('$'))) {
        const owner = fromSegments.slice(0, -2).reduce((node, segment) => node[segment], this.files[found.file]);
        delete owner[fromSegments.at(-2)];
      }
    }
    const oldAlias = `{${from}}`;
    const newAlias = `{${to}}`;
    Object.values(this.files).forEach((tree) => walkTokens(tree, (node) => {
      if (node.$value === oldAlias) node.$value = newAlias;
      const modes = node.$extensions?.[MODES_EXTENSION];
      if (modes) Object.keys(modes).forEach((mode) => { if (modes[mode] === oldAlias) modes[mode] = newAlias; });
    }));
  }
}

const describe = (want) => (want.light === want.dark ? want.light : `${want.light} · dark: ${want.dark}`);

/**
 * Where an operation stands against the trees: `applied`, `pending`, or
 * `conflict` with the reason.
 */
export function statusOf(sources, op) {
  const conflict = (reason) => ({ state: 'conflict', reason });
  if (op.op === 'add' || op.op === 'add-palette' || op.op === 'add-constant') {
    const found = sources.locate(op.path);
    if (!found) return { state: 'pending' };
    // A later repoint of an added token moves it on; it then counts as applied.
    return { state: 'applied', drifted: !sources.same(found.node, op.value) };
  }
  if (op.op === 'repoint') {
    const found = sources.locate(op.path);
    if (!found) return conflict(`"${op.path}" does not exist`);
    if (sources.same(found.node, op.to)) return { state: 'applied' };
    if (sources.same(found.node, op.from)) return { state: 'pending' };
    return conflict(`"${op.path}" is ${describe(sources.values(found.node))}; expected ${describe(op.from)} (before) or ${describe(op.to)} (after)`);
  }
  if (op.op === 'rename' || op.op === 'move') {
    const from = sources.find(op.from);
    const to = sources.find(op.to);
    if (from && !to) return { state: 'pending' };
    if (!from && to) return { state: 'applied' };
    return conflict(from ? `both "${op.from}" and "${op.to}" exist` : `neither "${op.from}" nor "${op.to}" exists`);
  }
  throw new Error(`Unknown operation "${op.op}"`);
}

function applyOne(sources, op) {
  if (op.op === 'add' || op.op === 'add-palette' || op.op === 'add-constant') sources.add(op.path, op.value);
  else if (op.op === 'repoint') sources.set(sources.locate(op.path).node, op.to);
  else sources.rename(op.from, op.to);
}

/**
 * Applies one stage. Returns the operations it applied and the ones it
 * skipped because they were applied already. Throws when an earlier stage is
 * pending or an operation conflicts; the trees may then be part changed, so a
 * caller saves them only after this returns.
 */
export function applyStage(sources, operations, stage) {
  if (!STAGES.includes(stage)) throw new Error(`Unknown stage "${stage}": expected one of ${STAGES.join(', ')}`);
  const earlier = STAGES.slice(0, STAGES.indexOf(stage));
  const missing = operations.filter((op) => earlier.includes(op.stage) && statusOf(sources, op).state !== 'applied');
  if (missing.length) {
    const stages = [...new Set(missing.map((op) => op.stage))].join(', ');
    throw new Error(`Stage ${stage} refused: ${missing.length} operation(s) of stage ${stages} are not applied, e.g. ${missing[0].op} ${missing[0].path ?? missing[0].from}`);
  }
  const applied = [];
  const skipped = [];
  operations.filter((op) => op.stage === stage).forEach((op) => {
    const status = statusOf(sources, op);
    if (status.state === 'conflict') throw new Error(`Stage ${stage} stopped at ${op.op}: ${status.reason}`);
    if (status.state === 'applied') {
      if (status.drifted) throw new Error(`Stage ${stage} stopped at ${op.op}: "${op.path}" exists with another value`);
      skipped.push(op);
      return;
    }
    applyOne(sources, op);
    applied.push(op);
  });
  return { applied, skipped };
}
