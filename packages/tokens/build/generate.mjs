/**
 * Palette generation from the brand colours. Pure: no Node built-ins.
 *
 * The rules are the `generate` entries of the mapping file, keyed by token
 * path:
 *
 *   contrast  Leonardo solves a colour on the key colour's scale to the
 *             recorded per-mode ratio, floored at the token's contrast
 *             target and measured against that target's `against` token.
 *             `key` is a token path, or "default" for the token's own
 *             current value.
 *   mix       a percentage tint or shade of another token (`of`), per mode.
 *             A mix of a contrast slot (the status surfaces) is computed
 *             after the contrast pass, from that slot's generated value.
 *
 * A token with no rule is left alone. Leonardo is loaded lazily from the
 * committed, pinned bundle (vendor/leonardo.mjs), so Node and a browser solve
 * with the same bytes.
 */
import { contrastRatio, roundRatio, targetsFromMeta } from './contrast.mjs';

/**
 * Re-solve bumps for when Leonardo lands a hair under the floor (its solves
 * are closest-on-scale, so a ratio of 2.998 against a floor of 3 is
 * possible). 0.05 per attempt leaves the result visually the same.
 */
const FLOOR_BUMP = 0.05;
const FLOOR_ATTEMPTS = 5;

/**
 * Leonardo 1.1.0 passes its own deprecated `colorspace` spelling internally
 * and warns once per colour. Silenced for the duration of a generate.
 */
function quietLeonardo(fn) {
  const { warn } = console;
  console.warn = (...args) => {
    if (typeof args[0] === 'string' && args[0].startsWith('Leonardo:')) return;
    warn(...args);
  };
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
}

async function loadLeonardo() {
  try {
    return await import('../vendor/leonardo.mjs');
  } catch (error) {
    throw new Error('Palette generation needs the vendored Leonardo bundle (vendor/leonardo.mjs). '
      + 'Rebuild it from the pinned package: npm run vendor-leonardo -w packages/tokens', { cause: error });
  }
}

/**
 * Sass-style mix toward white (tint) or black (shade), bytes rounded
 * half-to-even: the 1.x `ct-color-tint`/`ct-color-shade` maths, so the stock
 * brands reproduce the stock mix slots exactly.
 */
export function mixHex(hex, rule) {
  const amount = (rule.tint ?? rule.shade ?? 0) / 100;
  const toward = rule.tint !== undefined ? 255 : 0;
  const bytes = [1, 3, 5].map((i) => {
    const mixed = parseInt(hex.slice(i, i + 2), 16) * (1 - amount) + toward * amount;
    const floor = Math.floor(mixed);
    let byte = Math.round(mixed);
    if (Math.abs(mixed - floor - 0.5) < 1e-4) byte = floor % 2 === 0 ? floor : floor + 1;
    return byte.toString(16).padStart(2, '0');
  });
  return `#${bytes.join('')}`;
}

/** The `{ tokenPath: rule }` map stated in a mapping file. */
export function rulesFromMeta(meta) {
  return Object.fromEntries(Object.entries(meta)
    .filter(([, entry]) => entry.generate)
    .map(([tokenPath, entry]) => [tokenPath, entry.generate]));
}

/** True for a mix whose `of` is itself a generated contrast slot. */
function isDerivedMix(mix, rules) {
  return rules[mix.of]?.method === 'contrast';
}

function checkRules(rules, resolved, targets, modes) {
  const problems = [];
  const known = (tokenPath) => resolved[modes[0]][tokenPath] !== undefined;
  Object.entries(rules).forEach(([tokenPath, rule]) => {
    if (!known(tokenPath)) problems.push(`${tokenPath}: not a token`);
    if (rule.method === 'contrast') {
      if (rule.key !== 'default' && !known(rule.key)) problems.push(`${tokenPath}: unknown key "${rule.key}"`);
      if (!targets[tokenPath]) problems.push(`${tokenPath}: a contrast rule needs a "contrast" entry`);
      modes.forEach((mode) => {
        if (typeof rule.ratio?.[mode] !== 'number') problems.push(`${tokenPath}: no ${mode} ratio`);
      });
    } else if (rule.method === 'mix') {
      modes.forEach((mode) => {
        const mix = rule[mode];
        if (!mix || !known(mix.of)) problems.push(`${tokenPath}: the ${mode} mix must state a token in "of"`);
        else if (mix.tint !== undefined && mix.shade !== undefined) problems.push(`${tokenPath}: the ${mode} mix has both tint and shade`);
      });
    } else problems.push(`${tokenPath}: unknown method "${rule.method}"`);
  });
  if (problems.length) {
    throw new Error(`The generation rules are invalid (${problems.length} problems):\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }
}

/**
 * Runs the generation rules over resolved token values.
 *
 * `resolved` is the `{ mode: { tokenPath: hex } }` map of the current tokens
 * and `meta` the mapping file. Returns `{ values, rows }`: `values` is
 * `{ tokenPath: { mode: hex } }` for every token with a rule, and `rows`
 * reports, per token and mode, the method, the value before, the generated
 * value and, for a contrast rule, the requested ratio, the floor and the
 * ratio reached.
 */
export async function generatePalette({ resolved, meta }) {
  const modes = Object.keys(resolved);
  const rules = rulesFromMeta(meta);
  const targets = targetsFromMeta(meta);
  checkRules(rules, resolved, targets, modes);
  const { Color, Theme } = await loadLeonardo();

  // Pass 1: mixes of a token that is not generated. They include every
  // background the contrast solves measure against.
  const state = Object.fromEntries(modes.map((mode) => [mode, { ...resolved[mode] }]));
  const values = {};
  const rows = [];
  const mixPass = (derived) => {
    Object.entries(rules).forEach(([tokenPath, rule]) => {
      if (rule.method !== 'mix' || modes.some((mode) => isDerivedMix(rule[mode], rules)) !== derived) return;
      const spec = {};
      modes.forEach((mode) => {
        const source = rule[mode].of;
        const from = isDerivedMix(rule[mode], rules) ? values[source][mode] : resolved[mode][source];
        const value = mixHex(from, rule[mode]);
        rows.push({
          tokenPath, mode, method: 'mix', before: resolved[mode][tokenPath], value,
        });
        state[mode][tokenPath] = value;
        spec[mode] = value;
      });
      values[tokenPath] = spec;
    });
  };
  mixPass(false);

  // Pass 2: contrast slots, one Leonardo solve per slot and mode against the
  // exact background hex from the state after pass 1.
  const solve = (keys, background, ratio) => quietLeonardo(() => {
    const theme = new Theme({
      colors: [new Color({ name: 'slot', colorKeys: keys, ratios: [ratio] })],
      backgroundColor: background,
      output: 'HEX',
    });
    return theme.contrastColors[1].values[0].value.toLowerCase();
  });
  Object.entries(rules).forEach(([tokenPath, rule]) => {
    if (rule.method !== 'contrast') return;
    const { target: floor, against } = targets[tokenPath];
    const spec = {};
    modes.forEach((mode) => {
      const keys = rule.key === 'default'
        ? [resolved[mode][tokenPath]]
        : [...new Set(modes.map((keyMode) => resolved[keyMode][rule.key]))];
      const againstValue = state[mode][against];
      let request = Math.max(rule.ratio[mode], floor);
      let value = solve(keys, againstValue, request);
      for (let attempt = 1; contrastRatio(value, againstValue) < floor && attempt <= FLOOR_ATTEMPTS; attempt += 1) {
        request = floor + FLOOR_BUMP * attempt;
        value = solve(keys, againstValue, request);
      }
      rows.push({
        tokenPath,
        mode,
        method: 'contrast',
        before: resolved[mode][tokenPath],
        value,
        against,
        againstValue,
        request,
        floor,
        ratio: roundRatio(contrastRatio(value, againstValue)),
      });
      spec[mode] = value;
    });
    values[tokenPath] = spec;
  });

  // Pass 3: mixes of a contrast slot, from the value solved above.
  mixPass(true);

  return { values, rows };
}
