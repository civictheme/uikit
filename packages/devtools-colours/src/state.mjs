/**
 * Recipe store. The state is a colour-picker recipe; every change is
 * validated and resolved by the same engine the CLI and the full picker
 * use. A change that fails validation is rejected and the last good recipe
 * stays in place. Pure apart from the injected storage.
 */
import { resolveRecipe, targetsForRecipe, RECIPE_VERSION } from '@civictheme/colour-picker/engine/core.mjs';
import { checkContrast } from '@civictheme/colour-picker/engine/contrast.mjs';
import { emitScssOverrides, emitCss } from '@civictheme/colour-picker/engine/emit.mjs';

const UNDO_LIMIT = 100;
const MODES = ['light', 'dark'];

export const identityRecipe = () => ({ version: RECIPE_VERSION });

/** Removes empty containers so an untouched recipe stays `{ version: 1 }`. */
function tidy(recipe) {
  const next = structuredClone(recipe);
  ['overrides', 'additions', 'generated'].forEach((key) => {
    if (next[key] && !Object.keys(next[key]).length) delete next[key];
  });
  return next;
}

/**
 * The overrides stylesheet without the engine's `//` banner lines, which
 * are not valid CSS.
 */
export function overridesCss(baseTree, baseResolved, tree, resolved) {
  return emitScssOverrides(baseTree, baseResolved, tree, resolved)
    .split('\n')
    .filter((line) => !line.startsWith('//'))
    .join('\n')
    .trim();
}

export function createStore({ tree, targets, initialRecipe, storage }) {
  const base = resolveRecipe(identityRecipe(), tree);
  const listeners = new Set();
  const undoStack = [];
  const redoStack = [];
  const state = { recipe: identityRecipe(), tree: base.tree, resolved: base.resolved, error: null };

  const compute = (recipe) => {
    const { tree: applied, resolved } = resolveRecipe(recipe, tree);
    return { recipe, tree: applied, resolved };
  };

  const commit = (recipe, { record = true } = {}) => {
    const next = tidy(recipe);
    let computed;
    try {
      computed = compute(next);
    } catch (error) {
      state.error = error.message;
      listeners.forEach((listener) => listener(state));
      return false;
    }
    if (record) {
      undoStack.push(state.recipe);
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
      redoStack.length = 0;
    }
    Object.assign(state, computed, { error: null });
    storage?.set('recipe', state.recipe);
    listeners.forEach((listener) => listener(state));
    return true;
  };

  const isAddition = (tokenPath) => Boolean(state.recipe.additions?.[tokenPath]);
  const specKey = (tokenPath) => (isAddition(tokenPath) ? 'additions' : 'overrides');

  const store = {
    state,
    base,
    targets,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setRecipe: (recipe) => commit(recipe),
    isAddition,
    isChanged: (tokenPath) => Boolean(state.recipe.overrides?.[tokenPath] || state.recipe.additions?.[tokenPath]),
    changeCount: () => Object.keys(state.recipe.overrides ?? {}).length + Object.keys(state.recipe.additions ?? {}).length,

    /** Sets a literal ("#rrggbb" or "transparent") for one mode of a token. */
    setLiteral(tokenPath, mode, literal, options) {
      const key = specKey(tokenPath);
      const recipe = structuredClone(state.recipe);
      recipe[key] = recipe[key] ?? {};
      recipe[key][tokenPath] = { ...recipe[key][tokenPath], [mode]: literal };
      return commit(recipe, options);
    },

    /** Points a token at another token in both modes, dropping its literals. */
    setAlias(tokenPath, targetPath) {
      const key = specKey(tokenPath);
      const recipe = structuredClone(state.recipe);
      recipe[key] = recipe[key] ?? {};
      const spec = { ...recipe[key][tokenPath], $value: `{${targetPath}}` };
      delete spec.light;
      delete spec.dark;
      recipe[key][tokenPath] = spec;
      return commit(recipe);
    },

    /** Drops an override (back to the default) or removes an addition. */
    clear(tokenPath) {
      const recipe = structuredClone(state.recipe);
      const key = specKey(tokenPath);
      if (!recipe[key]?.[tokenPath]) return true;
      delete recipe[key][tokenPath];
      return commit(recipe);
    },

    addToken(tokenPath, spec) {
      const recipe = structuredClone(state.recipe);
      recipe.additions = { ...recipe.additions, [tokenPath]: spec };
      return commit(recipe);
    },

    reset: () => commit(identityRecipe()),

    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    undo() {
      if (!undoStack.length) return;
      redoStack.push(state.recipe);
      commit(undoStack.pop(), { record: false });
    },
    redo() {
      if (!redoStack.length) return;
      undoStack.push(state.recipe);
      commit(redoStack.pop(), { record: false });
    },
    /** Marks the current recipe as an undo point (used around colour drags). */
    checkpoint() {
      undoStack.push(state.recipe);
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
      redoStack.length = 0;
    },

    overridesCss: () => overridesCss(base.tree, base.resolved, state.tree, state.resolved),
    variablesCss: () => emitCss(state.tree, state.resolved),
    recipeJson: () => `${JSON.stringify(state.recipe, null, 2)}\n`,

    /** Contrast rows keyed `${mode}:${tokenPath}`, for tokens with a target. */
    contrast() {
      const rows = checkContrast(state.resolved, targetsForRecipe(state.recipe, targets));
      return new Map(rows.map((row) => [`${row.mode}:${row.tokenPath}`, row]));
    },
  };

  // Work in progress in this browser wins over the host's stored recipe.
  const stored = storage?.get('recipe') ?? initialRecipe;
  if (stored && !commit(stored, { record: false })) {
    // A stored recipe that no longer validates (tokens renamed upstream) is
    // kept out of the way rather than applied half-way.
    storage?.set('recipe.rejected', stored);
    state.error = `Stored recipe was not applied: ${state.error}`;
  }
  return store;
}

export { MODES };
