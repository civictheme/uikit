/**
 * Tokens an element's CSS provably uses: the `var(--ct-…)` references in
 * the declarations of every stylesheet rule that matches it. This is the
 * exact counterpart to match.mjs, which only finds tokens with the same
 * value.
 *
 * It does not re-implement the cascade. When two matching rules set the
 * same property, both tokens are reported; the caller compares each with
 * the computed colour to tell which one is painting now.
 */
const STATE = /:(hover|focus-visible|focus-within|focus|active|visited)\b/g;
const PSEUDO_ELEMENT = /::[a-z-]+(\([^)]*\))?|:(before|after|first-line|first-letter)\b/g;
const VAR = /var\(\s*(--ct-[a-z0-9-]+)/g;
const INDEX_MAX_AGE = 5000;

/** Splits a selector list on its top-level commas. */
export function splitSelectors(selectorText) {
  const parts = [];
  let depth = 0;
  let current = '';
  [...selectorText].forEach((char) => {
    if (char === '(' || char === '[') depth += 1;
    if (char === ')' || char === ']') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  });
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/**
 * A selector with interaction states and pseudo-elements removed, so it
 * can be tested against the element as it is now. `.a:hover::before`
 * becomes `{ selector: '.a', state: 'hover', pseudo: '::before' }`.
 */
export function baseSelector(selector) {
  const states = [];
  let pseudo = null;
  const stripped = selector
    .replace(PSEUDO_ELEMENT, (match) => {
      pseudo = match.startsWith('::') ? match : `:${match}`;
      return '';
    })
    .replace(STATE, (match, name) => {
      if (!states.includes(name)) states.push(name);
      return '';
    })
    .trim();
  return { selector: stripped, state: states.length ? states.join(' ') : null, pseudo };
}

/** `prop: value` pairs of a declaration block that reference a token. */
export function tokenDeclarations(cssText) {
  const found = [];
  cssText.split(';').forEach((declaration) => {
    const colon = declaration.indexOf(':');
    if (colon < 0) return;
    const prop = declaration.slice(0, colon).trim().toLowerCase();
    // A custom property that references a token is a token definition
    // (an alias), not a use of it.
    if (!prop || prop.startsWith('--')) return;
    const names = [...declaration.slice(colon + 1).matchAll(VAR)].map((match) => match[1]);
    names.forEach((name) => found.push({ prop, name }));
  });
  return found;
}

/** Which colour of the element a property paints. */
export function groupOf(prop) {
  if (prop === 'color') return 'text';
  if (prop.startsWith('background')) return 'background';
  if (prop.startsWith('border') || prop.startsWith('outline')) return 'border';
  return 'other';
}

function mediaApplies(rule, view) {
  if (typeof rule.conditionText !== 'string' || rule.constructor.name !== 'CSSMediaRule') return true;
  try {
    return view.matchMedia(rule.conditionText).matches;
  } catch {
    return true;
  }
}

/** Every rule that references a token, flattened out of the page's sheets. */
function buildIndex(doc) {
  const entries = [];
  const walk = (rules) => {
    [...rules].forEach((rule) => {
      if (rule.selectorText && rule.style) {
        const declarations = tokenDeclarations(rule.style.cssText);
        if (!declarations.length) return;
        splitSelectors(rule.selectorText).forEach((selector) => {
          const base = baseSelector(selector);
          if (base.selector) entries.push({ ...base, declarations });
        });
        return;
      }
      if (rule.cssRules && mediaApplies(rule, doc.defaultView)) walk(rule.cssRules);
    });
  };
  [...doc.styleSheets].forEach((sheet) => {
    try {
      walk(sheet.cssRules);
    } catch {
      // A stylesheet from another origin without CORS headers cannot be
      // read; its rules are left out.
    }
  });
  return entries;
}

export function createUsage(doc = document) {
  let index = null;
  let builtAt = 0;
  let sheetCount = -1;

  const current = () => {
    const now = Date.now();
    if (!index || doc.styleSheets.length !== sheetCount || now - builtAt > INDEX_MAX_AGE) {
      index = buildIndex(doc);
      builtAt = now;
      sheetCount = doc.styleSheets.length;
    }
    return index;
  };

  return {
    /** `{ name, prop, group, state, pseudo }` for each token reference. */
    forElement(element) {
      const seen = new Set();
      const used = [];
      current().forEach((entry) => {
        let matches = false;
        try {
          matches = element.matches(entry.selector);
        } catch {
          // Stripping a state can leave an invalid selector, such as
          // `:not()`; such a rule is skipped.
        }
        if (!matches) return;
        entry.declarations.forEach(({ prop, name }) => {
          const key = `${name}|${prop}|${entry.state}|${entry.pseudo}`;
          if (seen.has(key)) return;
          seen.add(key);
          used.push({ name, prop, group: groupOf(prop), state: entry.state, pseudo: entry.pseudo });
        });
      });
      return used;
    },
    ruleCount: () => current().length,
  };
}
