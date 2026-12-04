/**
 * Registry, host and storage logic: the DOM-free parts of the shell.
 */
import assert from 'node:assert/strict';
import { createRegistry, defineToolbarApp, normaliseHost } from '../src/registry.mjs';
import { createStorage } from '../src/storage.mjs';

// App definitions.
const panel = defineToolbarApp({ id: 'colours', name: 'Colours', init() {} });
assert.equal(panel.kind, 'panel', 'kind defaults to panel');
assert.equal(defineToolbarApp({ id: 'hide', name: 'Hide', kind: 'action', run() {} }).kind, 'action');
assert.throws(() => defineToolbarApp({ id: 'Bad Id', name: 'x', init() {} }), /id must be a lowercase slug/);
assert.throws(() => defineToolbarApp({ id: 'a', name: 'A', kind: 'panel' }), /needs init/);
assert.throws(() => defineToolbarApp({ id: 'a', name: 'A', kind: 'action' }), /needs run/);
assert.throws(() => defineToolbarApp({ id: 'a', name: 'A', kind: 'widget', init() {} }), /kind must be one of/);
assert.throws(() => defineToolbarApp(null), /not an object/);

// Registry: order, duplicates, late registration.
const registry = createRegistry();
const seen = [];
const stop = registry.onRegister((app) => seen.push(app.id));
registry.register({ id: 'one', name: 'One', init() {} });
registry.register({ id: 'two', name: 'Two', kind: 'action', run() {} });
assert.deepEqual(registry.list().map((app) => app.id), ['one', 'two']);
assert.deepEqual(seen, ['one', 'two']);
assert.throws(() => registry.register({ id: 'one', name: 'Again', init() {} }), /already registered/);
stop();
registry.register({ id: 'three', name: 'Three', init() {} });
assert.deepEqual(seen, ['one', 'two'], 'a removed listener is not called');
assert.equal(registry.get('three').name, 'Three');

// Host adapter defaults.
const host = normaliseHost();
assert.equal(host.name, 'static');
assert.equal(host.capabilities.has('save'), false);
await assert.rejects(host.request('colours.save'), /unsupported: colours.save/);
assert.equal(normaliseHost({ name: 'drupal', capabilities: ['save'] }).capabilities.has('save'), true);

// Storage: namespacing, JSON round trip, corrupt values.
const memory = new Map();
const store = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key),
};
const a = createStorage('app.a', store);
const b = createStorage('app.b', store);
a.set('recipe', { version: 1 });
assert.deepEqual(a.get('recipe'), { version: 1 });
assert.equal(b.get('recipe'), null, 'namespaces do not leak');
assert.equal(b.get('missing', 'fallback'), 'fallback');
memory.set('civictheme.devtools.app.a.broken', '{not json');
assert.equal(a.get('broken', 'fallback'), 'fallback');
a.remove('recipe');
assert.equal(a.get('recipe'), null);

console.log('Registry, host and storage checks passed.');
