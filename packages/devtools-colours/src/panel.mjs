/**
 * The colours panel: token list + editor, picked-element view, add-token
 * form and export. Plain DOM inside the app's shadow root.
 */
import 'vanilla-colorful/hex-color-picker.js';
import { flattenTree, treeForMode, isAlias, aliasTarget } from '@civictheme/tokens/build/model.mjs';
import { cssNameFor } from '@civictheme/tokens/build/emit.mjs';
import { toLiteral } from './colour.mjs';
import { backgroundOf, describeElement, inspectElement } from './inspect.mjs';
import { createUsage } from './usage.mjs';
import { componentOf, dependentsOf, matchTokens } from './match.mjs';
import { MODES } from './state.mjs';
import { panelStyles } from './styles.mjs';

const VIEWS = [['tokens', 'Tokens'], ['element', 'Element'], ['add', 'Add token'], ['export', 'Export']];
const MATCH_PREVIEW = 6;
const HOVER_LINES = 4;
const INHERIT_LIMIT = 12;
const GROUP_ORDER = ['text', 'background', 'border', 'other'];
const PICK_HELP ='Scroll or ↑ ↓ for the elements behind it. Esc to cancel.';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Tiny element builder: h('button', { class: 'x', onclick }, 'Label'). */
function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key === 'class') element.className = value;
    else if (key in element && key !== 'list') element[key] = value;
    else element.setAttribute(key, value === true ? '' : value);
  });
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

const swatch = (value) => h('span', { class: 'dt-swatch', title: value }, h('span', { style: `background:${value === 'transparent' ? 'transparent' : value}` }));

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createPanel(canvas, { store, app }) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(panelStyles);
  canvas.adoptedStyleSheets = [...canvas.adoptedStyleSheets, sheet];

  const ui = {
    view: app.storage.get('view', 'tokens'),
    mode: app.storage.get('mode', 'light'),
    search: '',
    changedOnly: false,
    selected: null,
    picked: null,
    pickedElement: null,
    pickedUsage: [],
    pickStack: [],
    showAllMatches: new Set(),
    pickChoices: null,
    prefill: null,
    recordNext: true,
  };
  const usage = createUsage();
  let editorKey = null;
  let frame = 0;
  // Assigned at the bottom; the view functions above it call it.
  let render = () => {};

  const flatFor = (mode) => flattenTree(treeForMode(store.state.tree, mode));
  const editable = (tokenPath) => !tokenPath.startsWith('color.brand.');
  const valueOf = (tokenPath, mode = ui.mode) => store.state.resolved[mode][tokenPath];

  const root = h('div', { class: 'app' });
  const errorBox = h('div', { class: 'dt-notice error', role: 'alert', hidden: true });
  const viewBox = h('div', { class: 'view' });
  const tabs = h('div', { class: 'dt-tabs', role: 'tablist' });
  const undoButton = h('button', { class: 'dt-button dt-button--ghost', type: 'button', title: 'Undo', onclick: () => store.undo() }, 'Undo');
  const redoButton = h('button', { class: 'dt-button dt-button--ghost', type: 'button', title: 'Redo', onclick: () => store.redo() }, 'Redo');

  function setView(view) {
    ui.view = view;
    app.storage.set('view', view);
    editorKey = null;
    render();
  }

  function selectToken(tokenPath, mode = ui.mode) {
    ui.selected = tokenPath;
    ui.mode = mode;
    ui.pickChoices = null;
    app.storage.set('mode', mode);
    setView('tokens');
  }

  /**
   * Colour tokens the element's CSS references, as
   * `{ tokenPath, name, prop, group, state, pseudo, from }`. Text colour
   * inherits and backgrounds show through, so when the element sets
   * neither itself the nearest ancestor that does is included, with
   * `from` naming it.
   */
  function usedTokens(element) {
    const names = new Map(Object.keys(flatFor('light')).filter(editable).map((tokenPath) => [cssNameFor(tokenPath), tokenPath]));
    const found = usage.forElement(element).map((entry) => ({ ...entry, from: null }));

    if (!found.some((entry) => entry.group === 'text' && !entry.state && !entry.pseudo)) {
      for (let node = element.parentElement, depth = 0; node && depth < INHERIT_LIMIT; node = node.parentElement, depth += 1) {
        const inherited = usage.forElement(node).filter((entry) => entry.group === 'text' && !entry.state && !entry.pseudo);
        if (inherited.length) {
          found.push(...inherited.map((entry) => ({ ...entry, from: describeElement(node) })));
          break;
        }
      }
    }
    const painted = backgroundOf(element)?.from;
    if (painted && painted !== element) {
      const behind = usage.forElement(painted).filter((entry) => entry.group === 'background' && !entry.state && !entry.pseudo);
      found.push(...behind.map((entry) => ({ ...entry, from: describeElement(painted) })));
    }

    const rank = (entry) => (entry.state || entry.pseudo ? 1 : 0) + (entry.from ? 2 : 0);
    return found
      .filter((entry) => names.has(entry.name))
      .map((entry) => ({ ...entry, tokenPath: names.get(entry.name) }))
      .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || rank(a) - rank(b));
  }

  const usageLabel = (entry) => [entry.prop, entry.state, entry.pseudo].filter(Boolean).join(' · ');

  /** Lines for the picker's hover label: what the element uses. */
  function hoverInfo(element) {
    const used = usedTokens(element).filter((entry) => !entry.state && !entry.pseudo);
    const lines = used.slice(0, HOVER_LINES).map((entry) => `${entry.prop}: ${entry.name}${entry.from ? ' (inherited)' : ''}`);
    if (used.length > HOVER_LINES) lines.push(`+${used.length - HOVER_LINES} more`);
    return lines.length ? lines : ['no colour tokens set here'];
  }

  /** Shows one element of the picked stack in the Element view. */
  function showPicked(element) {
    ui.pickedElement = element;
    ui.picked = inspectElement(element);
    ui.pickedUsage = usedTokens(element);
    ui.showAllMatches.clear();
    setView('element');
  }

  async function pickElement() {
    const picked = await app.pickElement({ hint: `Click an element to see its colour tokens. ${PICK_HELP}`, info: hoverInfo });
    if (!picked) return;
    ui.pickStack = picked.stack;
    showPicked(picked.element);
  }

  async function pickColourFor(tokenPath) {
    const picked = await app.pickElement({ hint: `Click an element to take its colour. ${PICK_HELP}` });
    if (!picked) return;
    const choices = inspectElement(picked.element).colours.filter((colour) => colour.alpha === 1);
    if (choices.length === 1) store.setLiteral(tokenPath, ui.mode, choices[0].hex);
    else ui.pickChoices = choices;
    editorKey = null;
    render();
  }

  async function eyedrop(tokenPath) {
    try {
      const result = await new window.EyeDropper().open();
      store.setLiteral(tokenPath, ui.mode, result.sRGBHex.toLowerCase());
    } catch {
      // Cancelled by the user.
    }
  }

  // ---- Tokens view -------------------------------------------------------

  function tokenRow(tokenPath, flat, contrast) {
    const value = valueOf(tokenPath);
    const raw = flat[tokenPath].$value;
    const row = contrast.get(`${ui.mode}:${tokenPath}`);
    return h('li', {}, h(
      'button',
      { class: 'token', type: 'button', 'aria-current': String(ui.selected === tokenPath), 'data-token': tokenPath, onclick: () => selectToken(tokenPath) },
      swatch(value),
      h('span', { class: 'token__name dt-mono' }, cssNameFor(tokenPath)),
      h('span', { class: 'token__alias dt-mono' }, isAlias(raw) ? `→ ${cssNameFor(aliasTarget(raw))}` : value),
      row && h('span', { class: `dt-chip ${row.pass ? 'dt-chip--pass' : 'dt-chip--warn'}`, title: `Target ${row.target}:1 against ${row.against}` }, row.ratio === null ? 'n/a' : `${row.ratio}:1`),
      store.isChanged(tokenPath) && h('span', { class: 'token__dot', title: store.isAddition(tokenPath) ? 'Added token' : 'Overridden' }),
    ));
  }

  function renderList(listEl, countEl) {
    const flat = flatFor(ui.mode);
    const contrast = store.contrast();
    const needle = ui.search.trim().toLowerCase();
    const paths = Object.keys(flat).filter(editable).filter((tokenPath) => {
      if (ui.changedOnly && !store.isChanged(tokenPath)) return false;
      if (!needle) return true;
      return cssNameFor(tokenPath).includes(needle) || tokenPath.includes(needle) || String(valueOf(tokenPath)).includes(needle);
    });
    const groups = new Map();
    paths.forEach((tokenPath) => {
      const group = componentOf(tokenPath) ?? 'palette';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(tokenPath);
    });
    const order = [...groups.keys()].sort((a, b) => (a === 'palette' ? -1 : b === 'palette' ? 1 : a.localeCompare(b)));
    listEl.replaceChildren(...order.flatMap((group) => [
      h('li', { class: 'group' }, group),
      ...groups.get(group).map((tokenPath) => tokenRow(tokenPath, flat, contrast)),
    ]));
    countEl.textContent = `${paths.length} of ${Object.keys(flat).filter(editable).length}`;
  }

  function buildEditor(tokenPath) {
    const flat = flatFor(ui.mode);
    const token = flat[tokenPath];
    if (!token) return h('div', { class: 'editor' }, h('p', { class: 'empty' }, 'This token no longer exists.'));
    const raw = token.$value;
    const value = valueOf(tokenPath);
    const name = cssNameFor(tokenPath);
    const dependents = dependentsOf(flat, tokenPath);
    const row = store.contrast().get(`${ui.mode}:${tokenPath}`);
    const allPaths = Object.keys(flat).filter((path) => editable(path) && path !== tokenPath);

    const picker = h('hex-color-picker', { 'data-role': 'picker' });
    picker.color = value === 'transparent' ? '#000000' : value;
    const arm = () => { ui.recordNext = true; };
    picker.addEventListener('pointerdown', arm);
    picker.addEventListener('keydown', arm);
    picker.addEventListener('color-changed', (event) => {
      const next = event.detail.value.toLowerCase();
      if (next === valueOf(tokenPath)) return;
      store.setLiteral(tokenPath, ui.mode, next, { record: ui.recordNext });
      ui.recordNext = false;
    });

    const hexInput = h('input', { class: 'dt-input dt-mono dt-grow', 'data-role': 'hex', value, spellcheck: false, 'aria-label': 'Colour value' });
    const commitHex = () => {
      const literal = toLiteral(hexInput.value.trim());
      if (!literal) {
        hexInput.value = valueOf(tokenPath);
        return;
      }
      if (literal !== valueOf(tokenPath)) store.setLiteral(tokenPath, ui.mode, literal);
    };
    hexInput.addEventListener('change', commitHex);

    const aliasInput = h('input', { class: 'dt-input dt-mono dt-grow', list: 'alias-options', placeholder: 'color.palette.…', value: isAlias(raw) ? aliasTarget(raw) : '', spellcheck: false, 'aria-label': 'Alias target' });
    const applyAlias = () => {
      const target = aliasInput.value.trim();
      if (target) store.setAlias(tokenPath, target);
    };

    return h(
      'div',
      { class: 'editor' },
      h('div', {}, h('h3', { class: 'dt-mono' }, name), h('div', { class: 'dt-muted dt-mono' }, tokenPath)),
      h('div', { class: 'dt-row', role: 'group', 'aria-label': 'Theme' }, MODES.map((mode) => h(
        'button',
        { class: `dt-button${mode === ui.mode ? ' dt-button--primary' : ''}`, type: 'button', 'aria-pressed': String(mode === ui.mode), onclick: () => selectToken(tokenPath, mode) },
        mode === 'light' ? 'Light' : 'Dark',
      ))),
      h('div', { class: 'dt-muted', 'data-role': 'chain' }, isAlias(raw) ? `Aliases ${cssNameFor(aliasTarget(raw))} = ${value}` : `Literal ${value}`),
      picker,
      h(
        'div',
        { class: 'dt-row' },
        h('span', { 'data-role': 'swatch' }, swatch(value)),
        hexInput,
        'EyeDropper' in window && h('button', { class: 'dt-button', type: 'button', title: 'Pick any pixel on screen', onclick: () => eyedrop(tokenPath) }, 'Eyedropper'),
      ),
      h('button', { class: 'dt-button', type: 'button', onclick: () => pickColourFor(tokenPath) }, 'Take colour from an element'),
      ui.pickChoices && h(
        'div',
        { class: 'dt-row dt-row--wrap' },
        ui.pickChoices.length ? 'Use:' : 'That element has no solid colour.',
        ui.pickChoices.map((choice) => h(
          'button',
          { class: 'dt-button', type: 'button', onclick: () => { ui.pickChoices = null; store.setLiteral(tokenPath, ui.mode, choice.hex); editorKey = null; render(); } },
          swatch(choice.hex),
          ` ${choice.label}`,
        )),
      ),
      row && h('div', { 'data-role': 'contrast' }),
      h(
        'div',
        { class: 'field' },
        h('label', { class: 'dt-label' }, 'Alias to another token (both themes)'),
        h('div', { class: 'dt-row' }, aliasInput, h('button', { class: 'dt-button', type: 'button', onclick: applyAlias }, 'Set')),
        h('datalist', { id: 'alias-options' }, allPaths.map((path) => h('option', { value: path }))),
      ),
      dependents.length > 0 && h('div', { class: 'dt-muted' }, `${dependents.length} token${dependents.length === 1 ? '' : 's'} alias this one and change with it.`),
      h(
        'div',
        { class: 'dt-row dt-row--wrap' },
        h('button', { class: 'dt-button', type: 'button', onclick: () => navigator.clipboard?.writeText(`var(${name})`) }, 'Copy var()'),
        store.isChanged(tokenPath) && h(
          'button',
          { class: 'dt-button', type: 'button', onclick: () => { if (store.isAddition(tokenPath)) ui.selected = null; store.clear(tokenPath); editorKey = null; render(); } },
          store.isAddition(tokenPath) ? 'Remove token' : 'Reset token',
        ),
      ),
      store.isAddition(tokenPath) && h('div', { class: 'dt-notice' }, `New token. Nothing on the page uses it until your CSS references var(${name}).`),
    );
  }

  /** Updates the open editor in place so a colour drag is not interrupted. */
  function syncEditor(editor, tokenPath) {
    const value = valueOf(tokenPath);
    if (value === undefined) return;
    const hexInput = editor.querySelector('[data-role="hex"]');
    if (hexInput && canvas.activeElement !== hexInput) hexInput.value = value;
    const picker = editor.querySelector('[data-role="picker"]');
    if (picker && value !== 'transparent' && picker.color !== value) picker.color = value;
    editor.querySelector('[data-role="swatch"]')?.replaceChildren(swatch(value));
    const contrastEl = editor.querySelector('[data-role="contrast"]');
    const row = store.contrast().get(`${ui.mode}:${tokenPath}`);
    if (contrastEl && row) {
      contrastEl.replaceChildren(
        h('span', { class: `dt-chip ${row.pass ? 'dt-chip--pass' : 'dt-chip--warn'}` }, row.ratio === null ? 'n/a' : `${row.ratio}:1`),
        h('span', { class: 'dt-muted' }, ` target ${row.target}:1 against ${cssNameFor(row.against)}`),
      );
    }
  }

  let tokensDom = null;
  function renderTokens() {
    if (!tokensDom) {
      const listEl = h('ul', { class: 'list' });
      const countEl = h('span', { class: 'dt-muted' });
      const editorSlot = h('div', { style: 'display:contents' });
      const search = h('input', { class: 'dt-input dt-grow', type: 'search', placeholder: 'Search tokens or values', 'aria-label': 'Search tokens', oninput: (event) => { ui.search = event.target.value; renderList(listEl, countEl); } });
      const changed = h('input', { type: 'checkbox', id: 'changed-only', onchange: (event) => { ui.changedOnly = event.target.checked; renderList(listEl, countEl); } });
      const modeSelect = h('select', { class: 'dt-input', 'aria-label': 'Theme', onchange: (event) => { ui.mode = event.target.value; app.storage.set('mode', ui.mode); editorKey = null; render(); } }, MODES.map((mode) => h('option', { value: mode }, mode === 'light' ? 'Light' : 'Dark')));
      const pane = h(
        'div',
        { class: 'list-pane' },
        h('div', { class: 'filters dt-row dt-row--wrap' }, search, modeSelect, changed, h('label', { for: 'changed-only' }, 'Changed only'), countEl),
        listEl,
      );
      tokensDom = { pane, listEl, countEl, editorSlot, modeSelect, editor: null };
    }
    const { pane, listEl, countEl, editorSlot, modeSelect } = tokensDom;
    modeSelect.value = ui.mode;
    viewBox.className = 'view view--split';
    if (pane.parentNode !== viewBox) viewBox.replaceChildren(pane, editorSlot);
    renderList(listEl, countEl);

    const key = ui.selected ? `${ui.selected}|${ui.mode}|${store.isChanged(ui.selected)}|${flatFor(ui.mode)[ui.selected]?.$value && isAlias(flatFor(ui.mode)[ui.selected].$value)}` : 'none';
    if (key !== editorKey) {
      editorKey = key;
      tokensDom.editor = ui.selected
        ? buildEditor(ui.selected)
        : h('div', { class: 'editor' }, h('p', { class: 'empty' }, 'Select a token, or use “Pick element” to find the tokens behind something on the page.'));
      editorSlot.replaceChildren(tokensDom.editor);
      listEl.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
    }
    if (ui.selected) syncEditor(tokensDom.editor, ui.selected);
  }

  // ---- Element view ------------------------------------------------------

  function renderElement() {
    viewBox.className = 'view';
    if (!ui.picked) {
      viewBox.replaceChildren(h('p', { class: 'empty' }, 'Nothing picked yet. Use “Pick element”, then click something on the page.'));
      return;
    }
    const { description, mode, hints, colours } = ui.picked;
    // Everything that was under the pointer, topmost first, so a parent
    // the same size as its child can be chosen without picking again.
    const layers = ui.pickStack.filter((element) => element.isConnected);
    const used = ui.pickedUsage;
    const usedPaths = new Set(used.map((entry) => entry.tokenPath));
    const paintedNow = new Set(colours.map((colour) => colour.value).filter(Boolean));
    viewBox.replaceChildren(
      layers.length > 1 && h(
        'div',
        { class: 'layers', role: 'group', 'aria-label': 'Elements under the pointer, topmost first' },
        h('span', { class: 'dt-label' }, 'Under the pointer, topmost first'),
        h('div', { class: 'dt-row dt-row--wrap' }, layers.map((element, index) => h(
          'button',
          { class: `dt-button dt-mono${element === ui.pickedElement ? ' dt-button--primary' : ''}`, type: 'button', 'aria-pressed': String(element === ui.pickedElement), onclick: () => showPicked(element) },
          `${index + 1} ${describeElement(element)}`,
        ))),
      ),
      h('p', {}, h('span', { class: 'dt-mono' }, description), h('span', { class: 'dt-muted' }, ` in the ${mode} theme${hints.length ? `, inside ${hints.join(' › ')}` : ''}`)),
      h('p', { class: 'dt-muted' }, 'Colours are read with the pointer over the element, so links and buttons show their hover colours.'),
      h(
        'div',
        { class: 'used' },
        h('h4', {}, 'Tokens this element’s CSS uses'),
        !used.length && h('p', { class: 'dt-muted' }, 'No stylesheet rule matching this element references a colour token.'),
        used.map((entry) => {
          const value = store.state.resolved[mode][entry.tokenPath];
          return h(
            'button',
            { class: 'token', type: 'button', onclick: () => selectToken(entry.tokenPath, mode) },
            swatch(value),
            h('span', { class: 'token__name dt-mono' }, entry.name),
            h('span', { class: 'token__alias' }, `${usageLabel(entry)}${entry.from ? ` · from ${entry.from}` : ''}`),
            !entry.state && !entry.pseudo && paintedNow.has(value) && h('span', { class: 'dt-chip dt-chip--pass', title: 'Its value is one of the colours painted on this element now' }, 'painting now'),
            store.isChanged(entry.tokenPath) && h('span', { class: 'token__dot' }),
          );
        }),
      ),
      h('h4', {}, 'Colours painted now, and every token with the same value'),
      ...colours.map((colour) => {
        const matches = matchTokens(store.state.resolved, mode, colour.value, hints)
          .map((match) => ({ ...match, used: usedPaths.has(match.tokenPath) }))
          .sort((a, b) => Number(b.used) - Number(a.used));
        const all = ui.showAllMatches.has(colour.label);
        const shown = all ? matches : matches.slice(0, MATCH_PREVIEW);
        const display = colour.alpha === 1 ? colour.hex : colour.alpha === 0 ? 'transparent' : `${colour.hex} at ${Math.round(colour.alpha * 100)}%`;
        return h(
          'div',
          { class: 'picked' },
          h('div', { class: 'picked__head' }, swatch(colour.alpha === 0 ? 'transparent' : colour.hex), h('strong', {}, colour.label), h('span', { class: 'dt-mono dt-muted' }, display)),
          h(
            'div',
            { class: 'matches' },
            shown.map((match) => h('button', { class: 'token', type: 'button', onclick: () => selectToken(match.tokenPath, mode) }, h('span', { class: 'token__name dt-mono' }, cssNameFor(match.tokenPath)), match.used && h('span', { class: 'dt-chip dt-chip--pass' }, 'used here'), store.isChanged(match.tokenPath) && h('span', { class: 'token__dot' }))),
            matches.length > shown.length && h('button', { class: 'dt-button dt-button--ghost', type: 'button', onclick: () => { ui.showAllMatches.add(colour.label); render(); } }, `Show all ${matches.length}`),
            !matches.length && h('span', { class: 'dt-muted' }, colour.value ? `No token has this value in the ${mode} theme. ` : 'Semi-transparent colours are not matched to tokens. '),
            !matches.length && colour.alpha === 1 && h('button', { class: 'dt-button', type: 'button', onclick: () => { ui.prefill = { [mode]: colour.hex, component: hints[0] }; setView('add'); } }, 'Add a token with this colour'),
          ),
        );
      }),
    );
  }

  // ---- Add view ----------------------------------------------------------

  function renderAdd() {
    viewBox.className = 'view';
    const prefill = ui.prefill ?? {};
    ui.prefill = null;
    const components = [...new Set(Object.keys(flatFor('light')).map(componentOf).filter(Boolean))].sort();
    const field = (label, control, wide) => h('div', { class: `field${wide ? ' wide' : ''}` }, h('label', { class: 'dt-label' }, label), control);
    const input = (props) => h('input', { class: 'dt-input dt-mono', spellcheck: false, ...props });

    const kind = h('select', { class: 'dt-input' }, h('option', { value: 'component' }, 'Component token'), h('option', { value: 'palette' }, 'Palette slot'));
    const component = input({ list: 'component-options', placeholder: 'my-hero', value: prefill.component ?? '' });
    const property = input({ placeholder: 'background-color' });
    const slug = input({ placeholder: 'brand-accent' });
    const light = input({ placeholder: '#rrggbb', value: prefill.light ?? '' });
    const dark = input({ placeholder: '#rrggbb (defaults to light)', value: prefill.dark ?? '' });
    const alias = input({ list: 'add-alias-options', placeholder: 'color.palette.…' });
    const target = input({ type: 'number', min: '1.1', max: '21', step: '0.1', placeholder: 'e.g. 4.5' });
    const preview = h('div', { class: 'dt-mono wide' });
    const message = h('div', { class: 'dt-notice wide', hidden: true, role: 'alert' });
    const componentField = field('Component', component);
    const propertyField = field('Property', property);
    const slugField = field('Slot name', slug, true);

    const pathOf = () => (kind.value === 'palette' ? `color.palette.${slug.value.trim()}` : `color.component.${component.value.trim()}.${property.value.trim()}`);
    const update = () => {
      const palette = kind.value === 'palette';
      componentField.hidden = palette;
      propertyField.hidden = palette;
      slugField.hidden = !palette;
      const parts = palette ? [slug.value.trim()] : [component.value.trim(), property.value.trim()];
      preview.textContent = parts.every((part) => SLUG.test(part)) ? `var(${cssNameFor(pathOf())})` : 'Names are lowercase words joined by hyphens.';
    };
    [kind, component, property, slug].forEach((control) => control.addEventListener('input', update));

    const submit = () => {
      const spec = {};
      const lightLiteral = light.value.trim() && toLiteral(light.value.trim());
      const darkLiteral = dark.value.trim() && toLiteral(dark.value.trim());
      if (alias.value.trim()) spec.$value = `{${alias.value.trim()}}`;
      if (lightLiteral) spec.light = lightLiteral;
      if (darkLiteral) spec.dark = darkLiteral;
      if (target.value) spec.target = Number(target.value);
      const problems = [];
      if (light.value.trim() && !lightLiteral) problems.push('Light value is not a hex colour.');
      if (dark.value.trim() && !darkLiteral) problems.push('Dark value is not a hex colour.');
      const tokenPath = pathOf();
      if (!problems.length && store.addToken(tokenPath, spec)) {
        selectToken(tokenPath);
        return;
      }
      message.hidden = false;
      message.textContent = problems.join(' ') || store.state.error;
    };

    viewBox.replaceChildren(h(
      'div',
      { class: 'form' },
      field('Kind', kind, true),
      componentField,
      propertyField,
      slugField,
      field('Light value', light),
      field('Dark value', dark),
      field('Or alias an existing token', alias),
      field('Contrast target (optional)', target),
      preview,
      h('datalist', { id: 'component-options' }, components.map((name) => h('option', { value: name }))),
      h('datalist', { id: 'add-alias-options' }, Object.keys(flatFor('light')).filter(editable).map((path) => h('option', { value: path }))),
      message,
      h('div', { class: 'wide' }, h('button', { class: 'dt-button dt-button--primary', type: 'button', onclick: submit }, 'Add token')),
      h('p', { class: 'dt-muted wide' }, 'New tokens are written to the recipe’s additions and declared in both themes. They have no visible effect until CSS uses the variable.'),
    ));
    update();
  }

  // ---- Export view -------------------------------------------------------

  function renderExport() {
    viewBox.className = 'view';
    const recipe = h('textarea', { class: 'dt-input', spellcheck: false, 'aria-label': 'Recipe JSON', value: store.recipeJson() });
    const css = h('textarea', { class: 'dt-input', readOnly: true, 'aria-label': 'Overrides CSS', value: store.overridesCss() || '/* No changes yet. */' });
    const note = h('div', { class: 'dt-notice', hidden: true, role: 'alert' });
    const apply = () => {
      let parsed;
      try {
        parsed = JSON.parse(recipe.value);
      } catch (error) {
        note.hidden = false;
        note.textContent = `Not valid JSON: ${error.message}`;
        return;
      }
      if (!store.setRecipe(parsed)) {
        note.hidden = false;
        note.textContent = store.state.error;
      }
    };
    const copy = (text) => navigator.clipboard?.writeText(text);
    const button = (label, onclick) => h('button', { class: 'dt-button', type: 'button', onclick }, label);
    viewBox.replaceChildren(h(
      'div',
      { class: 'export' },
      h(
        'div',
        {},
        h('label', { class: 'dt-label' }, 'Recipe (paste one in and apply, or copy it out)'),
        recipe,
        note,
        h('div', { class: 'dt-row dt-row--wrap' }, button('Apply edits', apply), button('Copy', () => copy(recipe.value)), button('Download recipe.json', () => download('recipe.json', store.recipeJson(), 'application/json'))),
      ),
      h(
        'div',
        {},
        h('label', { class: 'dt-label' }, 'Overrides CSS (changed properties only)'),
        css,
        h('div', { class: 'dt-row dt-row--wrap' }, button('Copy', () => copy(css.value)), button('Download overrides.css', () => download('overrides.css', store.overridesCss(), 'text/css')), button('Download variables.css', () => download('variables.css', store.variablesCss(), 'text/css'))),
      ),
    ));
  }

  // ---- Frame -------------------------------------------------------------

  let renderedView = null;
  render = () => {
    [...tabs.children].forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.view === ui.view)));
    undoButton.disabled = !store.canUndo();
    redoButton.disabled = !store.canRedo();
    errorBox.hidden = !store.state.error || ui.view === 'add' || ui.view === 'export';
    errorBox.textContent = store.state.error ?? '';
    if (ui.view === 'tokens') renderTokens();
    else if (ui.view === 'element') renderElement();
    else if (ui.view === 'add' && renderedView !== 'add') renderAdd();
    else if (ui.view === 'export') renderExport();
    renderedView = ui.view;
  };

  VIEWS.forEach(([view, label]) => tabs.append(h('button', { class: 'dt-tab', type: 'button', role: 'tab', 'data-view': view, onclick: () => setView(view) }, label)));
  root.append(
    h(
      'div',
      { class: 'head' },
      tabs,
      h('button', { class: 'dt-button dt-button--primary', type: 'button', onclick: pickElement }, 'Pick element'),
      undoButton,
      redoButton,
      h('button', { class: 'dt-button dt-button--ghost', type: 'button', title: 'Remove every override and added token', onclick: () => { ui.selected = store.isAddition(ui.selected ?? '') ? null : ui.selected; store.reset(); } }, 'Reset'),
    ),
    errorBox,
    viewBox,
  );
  canvas.append(root);

  store.subscribe(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(render);
  });
  render();

  return { pickElement, selectToken };
}
