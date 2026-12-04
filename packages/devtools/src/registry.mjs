/**
 * App registry: pure, no DOM. An app is a plain object describing one
 * toolbar button. `panel` apps get a canvas (a ShadowRoot) and open a
 * window above the bar; `action` apps run on click and have no canvas.
 */
const APP_KINDS = ['panel', 'action'];
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Validates an app definition and returns it. Throws listing every problem. */
export function defineToolbarApp(definition) {
  const problems = [];
  if (!definition || typeof definition !== 'object') throw new Error('Toolbar app invalid: not an object');
  const kind = definition.kind ?? 'panel';
  if (!(typeof definition.id === 'string' && ID_PATTERN.test(definition.id))) problems.push('id must be a lowercase slug');
  if (!(typeof definition.name === 'string' && definition.name)) problems.push('name is required');
  if (!APP_KINDS.includes(kind)) problems.push(`kind must be one of ${APP_KINDS.join(', ')}`);
  if (kind === 'panel' && typeof definition.init !== 'function') problems.push('a panel app needs init(canvas, app, host)');
  if (kind === 'action' && typeof definition.run !== 'function') problems.push('an action app needs run(app, host)');
  if (definition.icon !== undefined && typeof definition.icon !== 'string') problems.push('icon must be an SVG string');
  if (problems.length) throw new Error(`Toolbar app invalid (${definition.id ?? 'no id'}): ${problems.join('; ')}`);
  return { ...definition, kind };
}

/** An ordered set of apps with change notification. */
export function createRegistry() {
  const apps = new Map();
  const listeners = new Set();
  return {
    register(definition) {
      const app = defineToolbarApp(definition);
      if (apps.has(app.id)) throw new Error(`Toolbar app "${app.id}" is already registered`);
      apps.set(app.id, app);
      listeners.forEach((listener) => listener(app));
      return app;
    },
    get: (id) => apps.get(id),
    list: () => [...apps.values()],
    onRegister(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The host adapter with defaults filled in. */
export function normaliseHost(host = {}) {
  return {
    name: host.name ?? 'static',
    data: host.data ?? {},
    capabilities: new Set(host.capabilities ?? []),
    request: host.request ?? ((name) => Promise.reject(new Error(`unsupported: ${name}`))),
  };
}
