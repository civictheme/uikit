/**
 * Colour -> tokens. The resolved maps already hold every token's value per
 * mode, so "which variable made this colour" is a reverse lookup, ranked by
 * how close the token's component is to the clicked element. Pure.
 */
const COMPONENT_CLASS = /^ct-([a-z0-9]+(?:-[a-z0-9]+)*?)(?:__|--|$)/;
const OTHER_COMPONENT = 1000;
const PALETTE = 2000;

/** `color.component.button.primary-color` -> `button`; null for other tiers. */
export function componentOf(tokenPath) {
  const parts = tokenPath.split('.');
  return parts[1] === 'component' ? parts[2] : null;
}

/** Component names from class lists, nearest element first, no repeats. */
export function componentHints(classLists) {
  const hints = [];
  classLists.forEach((classes) => {
    classes.forEach((name) => {
      const match = COMPONENT_CLASS.exec(name);
      if (match && !match[1].startsWith('theme') && !hints.includes(match[1])) hints.push(match[1]);
    });
  });
  return hints;
}

/**
 * Tokens whose resolved value in `mode` equals `value`, best guess first:
 * tokens of the nearest component, then of ancestors' components, then
 * other components, then the palette.
 */
export function matchTokens(resolved, mode, value, hints = []) {
  if (!value) return [];
  return Object.entries(resolved[mode])
    .filter(([tokenPath, tokenValue]) => tokenValue === value && !tokenPath.startsWith('color.brand.'))
    .map(([tokenPath]) => {
      const component = componentOf(tokenPath);
      // A token of `navigation-card` also fits a hint of `navigation-card`
      // exactly; a hint of `card` must not claim it.
      const hintIndex = component ? hints.indexOf(component) : -1;
      let rank = PALETTE;
      if (component) rank = hintIndex >= 0 ? hintIndex : OTHER_COMPONENT;
      return { tokenPath, component, rank };
    })
    .sort((a, b) => a.rank - b.rank || a.tokenPath.localeCompare(b.tokenPath));
}

/** Tokens that alias `tokenPath` directly, from one mode's flat token map. */
export function dependentsOf(flat, tokenPath) {
  const alias = `{${tokenPath}}`;
  return Object.keys(flat).filter((path) => flat[path].$value === alias);
}
