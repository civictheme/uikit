/**
 * Reads the colours an element is painted with, the theme mode it sits in
 * and the component names around it. DOM-dependent; the matching itself is
 * in match.mjs.
 */
import { parseCssColour, resolvedKey } from './colour.mjs';
import { componentHints } from './match.mjs';

const ANCESTOR_LIMIT = 8;
const SIDES = ['top', 'right', 'bottom', 'left'];

export function describeElement(element) {
  // CivicTheme classes first; any other class is still better than a bare
  // tag name, which reads as an element with no class at all.
  const all = [...element.classList];
  const own = all.filter((name) => name.startsWith('ct-'));
  const classes = (own.length ? own : all).slice(0, 2).map((name) => `.${name}`).join('');
  return `${element.localName}${classes}`;
}

export function modeOf(element) {
  const scope = element.closest('.ct-theme-light, .ct-theme-dark');
  return scope?.classList.contains('ct-theme-dark') ? 'dark' : 'light';
}

function ancestors(element) {
  const chain = [];
  for (let node = element; node && node.nodeType === Node.ELEMENT_NODE && chain.length < ANCESTOR_LIMIT; node = node.parentElement) {
    chain.push(node);
  }
  return chain;
}

/** The nearest painted background at or above the element. */
export function backgroundOf(element) {
  for (let node = element; node && node.nodeType === Node.ELEMENT_NODE; node = node.parentElement) {
    const parsed = parseCssColour(getComputedStyle(node).backgroundColor);
    if (parsed && parsed.alpha > 0) return { parsed, from: node };
  }
  return null;
}

export function inspectElement(element) {
  const style = getComputedStyle(element);
  const colours = [];
  const add = (label, raw) => {
    const parsed = parseCssColour(raw);
    if (!parsed) return;
    const value = resolvedKey(parsed);
    if (colours.some((entry) => entry.label === label)) return;
    colours.push({ label, hex: parsed.hex, alpha: parsed.alpha, value });
  };

  add('Text', style.color);
  const background = backgroundOf(element);
  if (background) {
    add(background.from === element ? 'Background' : `Background (from ${describeElement(background.from)})`, getComputedStyle(background.from).backgroundColor);
  }
  const borderColours = new Set();
  SIDES.forEach((side) => {
    if (parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 && style.getPropertyValue(`border-${side}-style`) !== 'none') {
      borderColours.add(style.getPropertyValue(`border-${side}-color`));
    }
  });
  [...borderColours].forEach((raw, index) => add(borderColours.size > 1 ? `Border ${index + 1}` : 'Border', raw));
  if (element instanceof SVGElement) {
    if (style.fill && style.fill !== 'none') add('Fill', style.fill);
    if (style.stroke && style.stroke !== 'none') add('Stroke', style.stroke);
  }

  return {
    description: describeElement(element),
    mode: modeOf(element),
    hints: componentHints(ancestors(element).map((node) => [...node.classList])),
    colours,
  };
}
