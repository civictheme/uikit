/**
 * Public entry. A host calls mount({ host }) once; apps call registerApp()
 * before or after. The same API is exposed on window.CivicThemeDevToolbar
 * so a site can add a button without importing this module.
 */
import { createRegistry, defineToolbarApp, normaliseHost } from './registry.mjs';
import { CivicThemeDevtools, ELEMENT_NAME } from './toolbar.mjs';

export { defineToolbarApp } from './registry.mjs';
export { baseStyles } from './styles.mjs';

const GLOBAL_NAME = 'CivicThemeDevToolbar';

// One registry per page, even when two bundles each carry a copy of this
// module (a host bundle plus a separately built app).
const shared = globalThis[GLOBAL_NAME]?.shared ?? { registry: createRegistry(), element: null, host: normaliseHost() };

export function registerApp(definition) {
  return shared.registry.register(defineToolbarApp(definition));
}

export function isMounted() {
  return Boolean(shared.element?.isConnected);
}

export function mount({ host, parent = document.body } = {}) {
  if (isMounted()) return shared.element;
  if (!customElements.get(ELEMENT_NAME)) customElements.define(ELEMENT_NAME, CivicThemeDevtools);
  if (host) shared.host = normaliseHost(host);
  const element = document.createElement(ELEMENT_NAME);
  element.host = shared.host;
  shared.registry.list().forEach((app) => element.addApp(app));
  shared.stopListening?.();
  shared.stopListening = shared.registry.onRegister((app) => element.addApp(app));
  parent.append(element);
  shared.element = element;
  return element;
}

export function unmount() {
  shared.stopListening?.();
  shared.stopListening = null;
  shared.element?.remove();
  shared.element = null;
}

/** Mounts or unmounts; the host adapter given on first mount is kept. */
export function setEnabled(enabled, options) {
  if (enabled) mount(options);
  else unmount();
}

if (typeof window !== 'undefined' && !window[GLOBAL_NAME]) {
  window[GLOBAL_NAME] = { registerApp, defineToolbarApp, mount, unmount, setEnabled, isMounted, shared };
}
