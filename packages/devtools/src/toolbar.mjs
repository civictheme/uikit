/**
 * <civictheme-devtools>: the bar, one button per app, one window + canvas
 * per panel app, and the element picker overlay. Everything renders inside
 * an open shadow root so page CSS and toolbar CSS never meet.
 */
import { baseStyles, toolbarStyles } from './styles.mjs';
import { createStorage } from './storage.mjs';

export const ELEMENT_NAME = 'civictheme-devtools';

const DEFAULT_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
const PICK_MOVE_TOLERANCE = 4;
const PICK_WHEEL_INTERVAL = 70;
// Not passive: the picker cancels page scrolling while it steps layers.
const WHEEL_OPTIONS = { capture: true, passive: false };
const PICK_BLOCKED_EVENTS =['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu', 'submit'];

function sheetFor(css) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return sheet;
}

function describe(element) {
  const classes = [...element.classList].slice(0, 2).map((name) => `.${name}`).join('');
  return `${element.localName}${classes}`;
}

export class CivicThemeDevtools extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.adoptedStyleSheets = [sheetFor(toolbarStyles)];
    this.canvasSheet = sheetFor(baseStyles);
    this.entries = new Map();
    this.openId = null;
    this.host = null;
    this.picking = null;
    this.storage = createStorage('shell');

    this.bar = document.createElement('div');
    this.bar.className = 'bar';
    this.bar.setAttribute('role', 'toolbar');
    this.bar.setAttribute('aria-label', 'CivicTheme dev tools');
    const title = document.createElement('span');
    title.className = 'bar__title';
    title.textContent = 'CivicTheme';
    this.bar.append(title);
    this.shadowRoot.append(this.bar);

    this.onKeydown = this.onKeydown.bind(this);
    this.onResize = this.onResize.bind(this);
    this.bar.addEventListener('keydown', (event) => this.onBarKeydown(event));
  }

  connectedCallback() {
    document.addEventListener('keydown', this.onKeydown, true);
    window.addEventListener('resize', this.onResize);
    // A window restored as open during mount had no layout to measure yet.
    if (this.openId) this.placeWindow(this.entries.get(this.openId));
  }

  disconnectedCallback() {
    document.removeEventListener('keydown', this.onKeydown, true);
    window.removeEventListener('resize', this.onResize);
    this.cancelPick();
    this.entries.forEach((entry) => {
      try {
        entry.definition.teardown?.(entry.context, this.host);
      } catch (error) {
        globalThis.reportError?.(error);
      }
    });
  }

  /** True when the event or node belongs to the toolbar, not the page. */
  owns(target) {
    return target === this || (target instanceof Node && this.shadowRoot.contains(target));
  }

  addApp(definition) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bar__button';
    button.dataset.app = definition.id;
    button.title = definition.name;
    button.innerHTML = definition.icon ?? DEFAULT_ICON;
    const label = document.createElement('span');
    label.textContent = definition.name;
    const badge = document.createElement('span');
    badge.className = 'bar__badge';
    badge.hidden = true;
    button.append(label, badge);
    if (definition.kind === 'panel') button.setAttribute('aria-expanded', 'false');
    button.tabIndex = this.entries.size ? -1 : 0;
    this.bar.append(button);

    const entry = { definition, button, badge, window: null, canvas: null, initialised: false, target: new EventTarget() };
    entry.context = this.contextFor(entry);
    this.entries.set(definition.id, entry);
    button.addEventListener('click', () => this.activate(definition.id));
    // Optional setup runs at mount, before the app is ever opened, so an
    // app can restore page state (stored overrides, say) straight away.
    try {
      definition.setup?.(entry.context, this.host);
    } catch (error) {
      entry.failed = error;
      globalThis.reportError?.(error);
    }

    if (definition.kind === 'panel' && this.storage.get('open') === definition.id) this.toggle(definition.id, true);
  }

  contextFor(entry) {
    const { definition } = entry;
    return {
      id: definition.id,
      storage: createStorage(`app.${definition.id}`),
      onToggled: (callback) => {
        const listener = (event) => callback(event.detail);
        entry.target.addEventListener('toggled', listener);
        return () => entry.target.removeEventListener('toggled', listener);
      },
      toggle: (state) => this.toggle(definition.id, state),
      setBadge: (text) => {
        entry.badge.hidden = text === null || text === undefined || text === '';
        entry.badge.textContent = entry.badge.hidden ? '' : String(text);
      },
      setActive: (active) => entry.button.setAttribute('aria-pressed', String(Boolean(active))),
      pickElement: (options) => this.pickElement(options),
      owns: (target) => this.owns(target),
    };
  }

  activate(id) {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.definition.kind === 'action') {
      Promise.resolve().then(() => entry.definition.run(entry.context, this.host)).catch((error) => globalThis.reportError?.(error));
      return;
    }
    this.toggle(id);
  }

  toggle(id, state) {
    const entry = this.entries.get(id);
    if (!entry || entry.definition.kind !== 'panel') return;
    const next = state ?? this.openId !== id;
    if (next === (this.openId === id)) return;

    if (!next) {
      if (entry.definition.beforeToggleOff?.() === false) return;
      entry.window.hidden = true;
      entry.button.setAttribute('aria-expanded', 'false');
      this.openId = null;
      this.storage.remove('open');
      entry.target.dispatchEvent(new CustomEvent('toggled', { detail: false }));
      return;
    }

    if (this.openId) this.toggle(this.openId, false);
    if (this.openId) return;
    if (!entry.window) {
      entry.window = document.createElement('div');
      entry.window.className = 'window';
      entry.window.setAttribute('role', 'dialog');
      entry.window.setAttribute('aria-label', entry.definition.name);
      const canvasHost = document.createElement('div');
      canvasHost.className = 'window__canvas';
      entry.canvas = canvasHost.attachShadow({ mode: 'open' });
      entry.canvas.adoptedStyleSheets = [this.canvasSheet];
      entry.window.append(this.titleBarFor(entry), canvasHost);
      this.shadowRoot.append(entry.window);
    }
    entry.window.hidden = false;
    this.placeWindow(entry);
    entry.button.setAttribute('aria-expanded', 'true');
    this.openId = id;
    this.storage.set('open', id);
    if (!entry.initialised) {
      entry.initialised = true;
      try {
        if (entry.failed) throw entry.failed;
        entry.definition.init(entry.canvas, entry.context, this.host);
      } catch (error) {
        globalThis.reportError?.(error);
        const notice = document.createElement('p');
        notice.className = 'dt-notice';
        notice.textContent = `This app failed to start: ${error.message}`;
        entry.canvas.append(notice);
      }
    }
    entry.target.dispatchEvent(new CustomEvent('toggled', { detail: true }));
  }

  /** The window's drag handle: app name, reset-position and close. */
  titleBarFor(entry) {
    const { id, name } = entry.definition;
    const bar = document.createElement('div');
    bar.className = 'window__bar';
    bar.title = 'Drag to move. Double-click to put it back.';
    const title = document.createElement('span');
    title.className = 'window__title';
    title.textContent = name;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'dt-button dt-button--ghost window__close';
    close.setAttribute('aria-label', `Close ${name}`);
    close.textContent = '✕';
    close.addEventListener('click', () => {
      this.toggle(id, false);
      entry.button.focus();
    });
    bar.append(title, close);

    let drag = null;
    bar.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.target === close) return;
      const rect = entry.window.getBoundingClientRect();
      drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
      bar.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    bar.addEventListener('pointermove', (event) => {
      if (!drag) return;
      this.moveWindow(entry, event.clientX - drag.dx, event.clientY - drag.dy);
    });
    const end = () => {
      if (!drag) return;
      drag = null;
      const rect = entry.window.getBoundingClientRect();
      this.storage.set(`window.${id}`, { left: rect.left, top: rect.top });
    };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
    bar.addEventListener('dblclick', (event) => {
      if (event.target === close) return;
      this.storage.remove(`window.${id}`);
      this.placeWindow(entry);
    });
    // Arrow keys move the window for keyboard users.
    bar.tabIndex = 0;
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', `Move ${name} window with the arrow keys`);
    bar.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 40 : 10;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const move = moves[event.key];
      if (!move || event.target !== bar) return;
      const rect = entry.window.getBoundingClientRect();
      this.moveWindow(entry, rect.left + move[0], rect.top + move[1]);
      const moved = entry.window.getBoundingClientRect();
      this.storage.set(`window.${id}`, { left: moved.left, top: moved.top });
      event.preventDefault();
    });
    return bar;
  }

  /** Positions a window, keeping its title bar reachable in the viewport. */
  moveWindow(entry, left, top) {
    const rect = entry.window.getBoundingClientRect();
    const maxLeft = window.innerWidth - Math.min(rect.width, 120);
    const maxTop = window.innerHeight - 36;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    entry.window.style.left = `${clamp(left, 120 - rect.width, maxLeft)}px`;
    entry.window.style.top = `${clamp(top, 0, maxTop)}px`;
  }

  /** Stored position if there is one, else centred above the bar. */
  placeWindow(entry) {
    const rect = entry.window.getBoundingClientRect();
    const stored = this.storage.get(`window.${entry.definition.id}`);
    const left = stored?.left ?? (window.innerWidth - rect.width) / 2;
    const top = stored?.top ?? window.innerHeight - rect.height - 60;
    this.moveWindow(entry, left, top);
  }

  onResize() {
    if (this.openId) {
      const entry = this.entries.get(this.openId);
      const rect = entry.window.getBoundingClientRect();
      this.moveWindow(entry, rect.left, rect.top);
    }
  }

  onBarKeydown(event) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const buttons = [...this.bar.querySelectorAll('.bar__button')];
    const index = buttons.indexOf(this.shadowRoot.activeElement);
    if (index < 0) return;
    const next = buttons[(index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length];
    buttons.forEach((button) => { button.tabIndex = button === next ? 0 : -1; });
    next.focus();
    event.preventDefault();
  }

  onKeydown(event) {
    if (event.key !== 'Escape') return;
    if (this.picking) {
      event.preventDefault();
      event.stopPropagation();
      this.cancelPick();
      return;
    }
    if (this.openId && event.composedPath().includes(this)) {
      const entry = this.entries.get(this.openId);
      this.toggle(this.openId, false);
      entry.button.focus();
    }
  }

  /**
   * Every pickable element under a point, topmost first: the deepest
   * element, the ancestors painted behind it and any overlapping elements.
   * Descends into open shadow roots, which elementsFromPoint stops at.
   * Divs without a class are left out.
   */
  stackAt(x, y) {
    const seen = new Set();
    const stack = [];
    const collect = (root) => {
      root.elementsFromPoint(x, y).forEach((element) => {
        if (seen.has(element) || this.owns(element) || element === document.documentElement) return;
        seen.add(element);
        if (element.shadowRoot) collect(element.shadowRoot);
        // A div with no class is layout scaffolding: nothing to tell it
        // apart by and no component styles of its own, so it is skipped.
        if (element.localName === 'div' && !element.classList.length) return;
        if (!stack.includes(element)) stack.push(element);
      });
    };
    collect(document);
    return stack;
  }

  /**
   * Element picker. Hover outlines the topmost element; the mouse wheel or
   * the Up/Down arrows step through the elements behind it, so a parent
   * the same size as its child can still be reached. Click or Enter
   * resolves with `{ element, stack, index }`, Escape with null. Page
   * handlers do not see the interaction. `info(element)` may return
   * extra lines of text to show beside the outlined element.
   */
  pickElement({ hint = 'Click an element. Scroll or ↑ ↓ for the elements behind it. Esc to cancel.', info } = {}) {
    this.cancelPick();
    return new Promise((resolve) => {
      const state = { stack: [], index: 0, x: null, y: null, wheelAt: 0 };
      const highlight = document.createElement('div');
      highlight.className = 'highlight';
      highlight.hidden = true;
      const label = document.createElement('span');
      label.className = 'highlight__label';
      highlight.append(label);
      const hintEl = document.createElement('div');
      hintEl.className = 'pick-hint';
      hintEl.textContent = hint;
      this.shadowRoot.append(highlight, hintEl);
      const openWindow = this.openId ? this.entries.get(this.openId).window : null;
      openWindow?.classList.add('window--picking');

      const targetOf = (event) => {
        const target = event.composedPath()[0];
        return target instanceof Element && !this.owns(target) && !event.composedPath().includes(this) ? target : null;
      };
      const draw = () => {
        const target = state.stack[state.index];
        highlight.hidden = !target;
        if (!target) return;
        const rect = target.getBoundingClientRect();
        Object.assign(highlight.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
        const position = state.stack.length > 1 ? `${state.index + 1} of ${state.stack.length} · ` : '';
        const title = document.createElement('strong');
        title.textContent = `${position}${describe(target)} · ${Math.round(rect.width)}×${Math.round(rect.height)}`;
        // Optional extra lines from the app, such as what it found there.
        let lines = [];
        try {
          lines = info?.(target) ?? [];
        } catch (error) {
          globalThis.reportError?.(error);
        }
        label.replaceChildren(title, ...lines.map((text) => {
          const line = document.createElement('span');
          line.textContent = text;
          return line;
        }));
        // The label sits above the element; when there is no room there
        // it moves inside the top edge instead.
        label.classList.toggle('highlight__label--inside', rect.top < label.offsetHeight + 4);
      };
      const step = (delta) => {
        if (state.stack.length < 2) return;
        state.index = Math.max(0, Math.min(state.stack.length - 1, state.index + delta));
        draw();
      };
      const onMove = (event) => {
        if (!targetOf(event)) {
          state.stack = [];
          draw();
          return;
        }
        // Small movements keep the chosen layer; a real move starts again
        // from the topmost element under the new position.
        const moved = state.x === null || Math.hypot(event.clientX - state.x, event.clientY - state.y) > PICK_MOVE_TOLERANCE;
        if (!moved && state.index > 0) return;
        state.x = event.clientX;
        state.y = event.clientY;
        state.stack = this.stackAt(event.clientX, event.clientY);
        state.index = 0;
        draw();
      };
      const onWheel = (event) => {
        if (!targetOf(event) || state.stack.length < 2) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.timeStamp - state.wheelAt < PICK_WHEEL_INTERVAL) return;
        state.wheelAt = event.timeStamp;
        step(event.deltaY > 0 ? 1 : -1);
      };
      const onPickKey = (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown' && event.key !== 'Enter') return;
        if (event.composedPath().includes(this)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.key === 'Enter') {
          if (state.stack[state.index]) this.picking.finish({ element: state.stack[state.index], stack: state.stack, index: state.index });
          return;
        }
        step(event.key === 'ArrowUp' ? 1 : -1);
      };
      const block = (event) => {
        if (!targetOf(event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      const onClick = (event) => {
        const target = targetOf(event);
        if (!target) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        // A click with no hover first (touch, synthetic) has no stack yet.
        if (!state.stack.length) {
          state.stack = this.stackAt(event.clientX, event.clientY);
          state.index = 0;
        }
        const element = state.stack[state.index] ?? target;
        const stack = state.stack.length ? state.stack : [target];
        this.picking.finish({ element, stack, index: Math.max(0, stack.indexOf(element)) });
      };
      const finish = (result) => {
        document.removeEventListener('mousemove', onMove, true);
        document.removeEventListener('click', onClick, true);
        document.removeEventListener('wheel', onWheel, WHEEL_OPTIONS);
        document.removeEventListener('keydown', onPickKey, true);
        PICK_BLOCKED_EVENTS.forEach((type) => document.removeEventListener(type, block, true));
        highlight.remove();
        hintEl.remove();
        openWindow?.classList.remove('window--picking');
        this.picking = null;
        resolve(result);
      };

      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('click', onClick, true);
      document.addEventListener('wheel', onWheel, WHEEL_OPTIONS);
      document.addEventListener('keydown', onPickKey, true);
      PICK_BLOCKED_EVENTS.forEach((type) => document.addEventListener(type, block, true));
      this.picking = { finish, cancel: () => finish(null) };
    });
  }

  cancelPick() {
    this.picking?.cancel();
  }
}
