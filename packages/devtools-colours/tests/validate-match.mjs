/**
 * Reverse lookup: every shipped token is found from its own value in its
 * own theme, and ranking prefers the clicked element's component.
 */
import assert from 'node:assert/strict';
import { loadTokens, resolveModes, flattenTree, treeForMode } from '@civictheme/tokens/build/lib.mjs';
import { componentHints, componentOf, dependentsOf, matchTokens } from '../src/match.mjs';

const tree = loadTokens();
const resolved = resolveModes(tree);

// Every palette and component token finds itself.
let checked = 0;
['light', 'dark'].forEach((mode) => {
  Object.entries(resolved[mode]).forEach(([tokenPath, value]) => {
    if (tokenPath.startsWith('color.brand.')) return;
    assert.ok(matchTokens(resolved, mode, value).some((match) => match.tokenPath === tokenPath), `${mode} ${tokenPath} not found from ${value}`);
    checked += 1;
  });
});
assert.ok(checked > 800, `expected the full token set, checked ${checked}`);

// Brand inputs are never offered: they are not CSS custom properties.
assert.ok(matchTokens(resolved, 'light', resolved.light['color.brand.brand1']).every((match) => !match.tokenPath.startsWith('color.brand.')));

// Component hints from class lists: BEM parts stripped, theme classes
// ignored, nearest first, no repeats.
assert.deepEqual(
  componentHints([['ct-button', 'ct-button--primary', 'ct-theme-light'], ['ct-navigation-card__content'], ['ct-navigation-card', 'ct-theme-dark'], ['layout']]),
  ['button', 'navigation-card'],
);
assert.equal(componentOf('color.component.navigation-card.title-color'), 'navigation-card');
assert.equal(componentOf('color.palette.heading'), null);

// Ranking: the element's own component, then its ancestors', then other
// components, then the palette.
const BUTTON = 'color.component.button.primary-background-color';
const value = resolved.light[BUTTON];
const ranked = matchTokens(resolved, 'light', value, ['button', 'banner']);
assert.equal(ranked[0].component, 'button', 'the nearest component leads');
const ranks = ranked.map((match) => match.rank);
assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), 'results are sorted by rank');
const firstPalette = ranked.findIndex((match) => match.component === null);
const lastComponent = ranked.findLastIndex((match) => match.component !== null);
if (firstPalette >= 0) assert.ok(firstPalette > lastComponent, 'palette tokens come after component tokens');
assert.ok(ranked.some((match) => match.component === null), 'the palette token behind the value is offered');

// A hint must match the whole component name.
const card = matchTokens(resolved, 'light', resolved.light['color.component.navigation-card.background-color'], ['card']);
const navigationCard = card.filter((match) => match.component === 'navigation-card');
assert.ok(navigationCard.length > 0, 'the navigation-card token behind the value is offered');
assert.ok(navigationCard.every((match) => match.rank >= 1000), 'a "card" hint does not claim navigation-card tokens');

// No value, no matches.
assert.deepEqual(matchTokens(resolved, 'light', null), []);
assert.deepEqual(matchTokens(resolved, 'light', '#fedcba'), []);

// Dependents: tokens that alias a palette slot directly.
const flat = flattenTree(treeForMode(tree, 'light'));
const dependents = dependentsOf(flat, 'color.palette.heading');
assert.ok(dependents.length > 0);
assert.ok(dependents.every((path) => flat[path].$value === '{color.palette.heading}'));

console.log(`Match checks passed (${checked} token/theme pairs).`);
