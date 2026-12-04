/**
 * Namespaced JSON storage. Falls back to memory when localStorage is
 * missing or blocked (private mode, sandboxed iframes).
 */
const PREFIX = 'civictheme.devtools';

function backing() {
  try {
    const store = globalThis.localStorage;
    store.getItem(PREFIX);
    return store;
  } catch {
    const memory = new Map();
    return {
      getItem: (key) => (memory.has(key) ? memory.get(key) : null),
      setItem: (key, value) => memory.set(key, value),
      removeItem: (key) => memory.delete(key),
    };
  }
}

export function createStorage(namespace, store = backing()) {
  const keyFor = (key) => `${PREFIX}.${namespace}.${key}`;
  return {
    get(key, fallback = null) {
      const raw = store.getItem(keyFor(key));
      if (raw === null || raw === undefined) return fallback;
      try {
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        store.setItem(keyFor(key), JSON.stringify(value));
      } catch {
        // Quota or blocked storage: the value just does not persist.
      }
    },
    remove(key) {
      store.removeItem(keyFor(key));
    },
  };
}
