/**
 * Store behaviour against the shipped tokens: identity, overrides, aliases,
 * additions, rejection of bad input, undo and the overrides stylesheet.
 */
import assert from 'node:assert/strict';
import { loadTokens } from '@civictheme/tokens/build/lib.mjs';
import { resolveRecipe } from '@civictheme/colour-picker/engine/core.mjs';
import { loadTargets } from '@civictheme/colour-picker/engine/resolve.mjs';
import { emitScssOverrides } from '@civictheme/colour-picker/engine/emit.mjs';
import { createStore, overridesCss } from '../src/state.mjs';
import { parseCssColour, resolvedKey, toLiteral } from '../src/colour.mjs';

const tree = loadTokens();
const targets = loadTargets();
const memory = new Map();
const storage = { get: (key, fallback = null) => (memory.has(key) ? memory.get(key) : fallback), set: (key, value) => memory.set(key, value), remove: (key) => memory.delete(key) };

const store = createStore({ tree, targets, storage });

// Identity: nothing changed, nothing emitted.
assert.deepEqual(store.state.recipe, { version: 1 });
assert.equal(store.overridesCss(), '', 'an identity recipe emits no CSS');
assert.equal(store.changeCount(), 0);

// A palette override lands in one theme block and flows through aliases.
const HEADING = 'color.palette.heading';
const before = store.state.resolved.light[HEADING];
assert.ok(store.setLiteral(HEADING, 'light', '#123456'));
assert.equal(store.state.resolved.light[HEADING], '#123456');
assert.equal(store.state.resolved.dark[HEADING], store.base.resolved.dark[HEADING], 'the other theme is untouched');
const aliasing = Object.keys(store.base.resolved.light).filter((path) => path.startsWith('color.component.') && store.state.resolved.light[path] === '#123456');
assert.ok(aliasing.length > 0, 'component tokens aliasing the palette slot follow it');
let css = store.overridesCss();
assert.match(css, /\.ct-theme-light \{\n {2}--ct-color-heading: #123456;\n\}/);
assert.doesNotMatch(css, /\.ct-theme-dark/, 'no dark block when only light changed');
assert.doesNotMatch(css, /^\/\//m, 'no SCSS line comments in the applied CSS');
assert.equal(memory.get('recipe').overrides[HEADING].light, '#123456', 'every commit persists');

// The applied CSS is the engine's overrides emit minus its banner.
const engine = resolveRecipe(store.state.recipe, tree);
assert.equal(css, overridesCss(store.base.tree, store.base.resolved, engine.tree, engine.resolved));
assert.ok(emitScssOverrides(store.base.tree, store.base.resolved, engine.tree, engine.resolved).includes(css));

// Undo and redo.
store.undo();
assert.equal(store.state.resolved.light[HEADING], before);
assert.equal(store.overridesCss(), '');
store.redo();
assert.equal(store.state.resolved.light[HEADING], '#123456');

// Alias re-point on a component token: both themes, emitted as var().
const BUTTON = 'color.component.button.primary-background-color';
assert.ok(BUTTON in store.base.resolved.light, 'fixture token exists');
assert.ok(store.setAlias(BUTTON, HEADING));
assert.equal(store.state.resolved.light[BUTTON], '#123456');
assert.equal(store.state.resolved.dark[BUTTON], store.state.resolved.dark[HEADING]);
css = store.overridesCss();
assert.match(css, /--ct-button-primary-background-color: var\(--ct-color-heading\);/);
assert.match(css, /\.ct-theme-dark \{/);

// A literal on top of an alias changes one theme only.
assert.ok(store.setLiteral(BUTTON, 'dark', '#abcdef'));
assert.equal(store.state.resolved.dark[BUTTON], '#abcdef');
assert.equal(store.state.resolved.light[BUTTON], '#123456');

// Bad input is rejected and the last good recipe stays applied.
const good = structuredClone(store.state.recipe);
assert.equal(store.setLiteral(BUTTON, 'light', 'not-a-colour'), false);
assert.match(store.state.error, /must be "#rrggbb" or "transparent"/);
assert.deepEqual(store.state.recipe, good);
assert.equal(store.setAlias(BUTTON, 'color.palette.nope'), false);
assert.match(store.state.error, /aliases unknown token/);
assert.deepEqual(store.state.recipe, good);

// Additions: a palette slot and a component token aliasing it.
assert.ok(store.addToken('color.palette.brand-accent', { light: '#6a3bb5', dark: '#c9a1e8', target: 3 }));
assert.equal(store.state.error, null, 'a successful commit clears the error');
assert.ok(store.addToken('color.component.my-hero.background-color', { $value: '{color.palette.brand-accent}' }));
assert.equal(store.state.resolved.dark['color.component.my-hero.background-color'], '#c9a1e8');
css = store.overridesCss();
assert.match(css, /--ct-color-brand-accent: #6a3bb5;/);
assert.match(css, /--ct-my-hero-background-color: var\(--ct-color-brand-accent\);/);
assert.ok(store.isAddition('color.palette.brand-accent'));
assert.ok(store.contrast().has('light:color.palette.brand-accent'), 'an addition with a target is contrast-checked');
assert.equal(store.addToken(HEADING, { light: '#000000' }), false, 'an addition cannot collide with a core token');
assert.equal(store.addToken('color.palette.Bad_Name', { light: '#000000' }), false);

// Editing an addition edits the addition, not an override.
assert.ok(store.setLiteral('color.palette.brand-accent', 'light', '#111111'));
assert.equal(store.state.recipe.additions['color.palette.brand-accent'].light, '#111111');
assert.equal(store.state.recipe.overrides?.['color.palette.brand-accent'], undefined);

// Removing an addition that another token aliases is rejected by the engine.
assert.equal(store.clear('color.palette.brand-accent'), false);
assert.ok(store.clear('color.component.my-hero.background-color'));
assert.ok(store.clear('color.palette.brand-accent'));

// Clear and reset return to stock.
assert.ok(store.clear(BUTTON));
assert.equal(store.state.resolved.light[BUTTON], store.base.resolved.light[BUTTON]);
assert.ok(store.reset());
assert.deepEqual(store.state.recipe, { version: 1 });
assert.equal(store.overridesCss(), '');

// A stored recipe is restored; a broken one is set aside, not applied.
memory.set('recipe', { version: 1, overrides: { [HEADING]: { light: '#222222' } } });
assert.equal(createStore({ tree, targets, storage }).state.resolved.light[HEADING], '#222222');
memory.set('recipe', { version: 1, overrides: { 'color.palette.gone': { light: '#222222' } } });
const rejected = createStore({ tree, targets, storage });
assert.deepEqual(rejected.state.recipe, { version: 1 });
assert.match(rejected.state.error, /Stored recipe was not applied/);
assert.ok(memory.has('recipe.rejected'));

// The host recipe is used when this browser has no work in progress.
memory.clear();
assert.equal(createStore({ tree, targets, storage, initialRecipe: { version: 1, overrides: { [HEADING]: { dark: '#333333' } } } }).state.resolved.dark[HEADING], '#333333');

// Colour parsing.
assert.deepEqual(parseCssColour('rgb(0, 105, 143)'), { hex: '#00698f', alpha: 1 });
assert.deepEqual(parseCssColour('rgba(0, 0, 0, 0)'), { hex: '#000000', alpha: 0 });
assert.deepEqual(parseCssColour('rgb(255 255 255 / 50%)'), { hex: '#ffffff', alpha: 0.5 });
assert.deepEqual(parseCssColour('color(srgb 1 0 0)'), { hex: '#ff0000', alpha: 1 });
assert.equal(parseCssColour('oklch(0.5 0.1 200)'), null);
assert.equal(resolvedKey(parseCssColour('rgba(0, 0, 0, 0)')), 'transparent');
assert.equal(resolvedKey(parseCssColour('rgb(255 255 255 / 50%)')), null);
assert.equal(toLiteral('#ABC'), '#aabbcc');
assert.equal(toLiteral('00698F'), '#00698f');
assert.equal(toLiteral('transparent'), 'transparent');
assert.equal(toLiteral('blue'), null);

console.log('Store, overrides CSS and colour parsing checks passed.');
