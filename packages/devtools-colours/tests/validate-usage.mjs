/**
 * Checks the stylesheet-usage parsing: selector splitting, state and
 * pseudo-element stripping, and token references in declarations. The
 * stylesheet walk itself needs a browser and is checked there.
 */
import assert from 'node:assert/strict';
import { baseSelector, groupOf, splitSelectors, tokenDeclarations } from '../src/usage.mjs';

assert.deepEqual(splitSelectors('.a, .b:is(.c, .d), .e[title="x,y"]'), ['.a', '.b:is(.c, .d)', '.e[title="x,y"]']);

assert.deepEqual(baseSelector('.a'), { selector: '.a', state: null, pseudo: null });
assert.deepEqual(baseSelector('.a:hover'), { selector: '.a', state: 'hover', pseudo: null });
assert.deepEqual(baseSelector('.a:hover::before'), { selector: '.a', state: 'hover', pseudo: '::before' });
assert.deepEqual(baseSelector('.a:focus-visible .b'), { selector: '.a .b', state: 'focus-visible', pseudo: null });
// The legacy single-colon form is reported as `::after`.
assert.deepEqual(baseSelector('.a:after'), { selector: '.a', state: null, pseudo: '::after' });
assert.equal(baseSelector('.a:hover:focus').state, 'hover focus');
// A pseudo-element on its own leaves nothing to match an element with.
assert.equal(baseSelector('::selection').selector, '');

assert.deepEqual(
  tokenDeclarations('color: var(--ct-button-color); background-color: var( --ct-button-background-color, #fff); margin: 0;'),
  [{ prop: 'color', name: '--ct-button-color' }, { prop: 'background-color', name: '--ct-button-background-color' }],
);
// Token definitions and non-CivicTheme variables are not uses.
assert.deepEqual(tokenDeclarations('--ct-a: var(--ct-b); color: var(--other);'), []);
assert.deepEqual(
  tokenDeclarations('border: 1px solid var(--ct-card-border-color); box-shadow: 0 0 var(--ct-x), 0 1px var(--ct-y)').map((entry) => entry.name),
  ['--ct-card-border-color', '--ct-x', '--ct-y'],
);

assert.equal(groupOf('color'), 'text');
assert.equal(groupOf('background-color'), 'background');
assert.equal(groupOf('border-top-color'), 'border');
assert.equal(groupOf('outline-color'), 'border');
assert.equal(groupOf('fill'), 'other');

console.log('Usage parsing checks passed.');
