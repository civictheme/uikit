/**
 * The Colours toolbar app. Importing this module registers nothing; the
 * host calls registerApp(coloursApp) so load order stays explicit.
 */
import { defineToolbarApp } from '@civictheme/devtools';
import { applyCss, removeCss } from './apply.mjs';
import { tree, targets } from './data.mjs';
import { createPanel } from './panel.mjs';
import { createStore } from './state.mjs';

const ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="6" r="3.5" fill="currentColor" opacity="0.55"/><circle cx="10.5" cy="6" r="3.5" fill="currentColor" opacity="0.75"/><circle cx="8" cy="10.5" r="3.5" fill="currentColor"/></svg>';

let store = null;
let unsubscribe = null;

export const coloursApp = defineToolbarApp({
  id: 'colours',
  name: 'Colours',
  icon: ICON,
  kind: 'panel',

  /** Runs at mount: stored edits apply before the panel opens. */
  setup(app, host) {
    store = createStore({ tree, targets, initialRecipe: host.data?.recipe, storage: app.storage });
    const sync = () => {
      applyCss(store.overridesCss());
      app.setBadge(store.changeCount() || null);
    };
    unsubscribe = store.subscribe(sync);
    sync();
  },

  init(canvas, app) {
    createPanel(canvas, { store, app });
  },

  /** Runs when the toolbar unmounts: the page goes back to stock colours. */
  teardown() {
    unsubscribe?.();
    removeCss();
    store = null;
  },
});

export default coloursApp;
