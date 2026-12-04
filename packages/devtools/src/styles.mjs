/**
 * Toolbar styles. `baseStyles` is the shared UI kit: every app canvas
 * adopts it, so apps get consistent buttons, inputs, tabs and chips from
 * class names without shipping their own reset. All of it lives in shadow
 * roots, so nothing here reaches the page and the page cannot reach it.
 */
export const baseStyles = `
:host {
  --dt-bg: #13151a;
  --dt-bg-raised: #1d2027;
  --dt-bg-hover: #2a2e38;
  --dt-border: #343a46;
  --dt-text: #e6e8ec;
  --dt-text-muted: #9aa3b2;
  --dt-accent: #7cc4ff;
  --dt-pass: #6fd08c;
  --dt-warn: #f2b84b;
  --dt-radius: 6px;
  color: var(--dt-text);
  font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
  color-scheme: dark;
}
*, *::before, *::after { box-sizing: border-box; }
.dt-button {
  appearance: none;
  background: var(--dt-bg-raised);
  border: 1px solid var(--dt-border);
  border-radius: var(--dt-radius);
  color: var(--dt-text);
  cursor: pointer;
  font: inherit;
  padding: 4px 10px;
}
.dt-button:hover { background: var(--dt-bg-hover); }
.dt-button:focus-visible, .dt-input:focus-visible, .dt-tab:focus-visible {
  outline: 2px solid var(--dt-accent);
  outline-offset: 1px;
}
.dt-button[disabled] { cursor: default; opacity: 0.45; }
.dt-button--primary { background: var(--dt-accent); border-color: var(--dt-accent); color: #0b1620; font-weight: 600; }
.dt-button--primary:hover { background: #a3d6ff; }
.dt-button--ghost { background: transparent; border-color: transparent; }
.dt-input {
  background: var(--dt-bg);
  border: 1px solid var(--dt-border);
  border-radius: var(--dt-radius);
  color: var(--dt-text);
  font: inherit;
  min-width: 0;
  padding: 4px 8px;
}
select.dt-input { padding-right: 4px; }
textarea.dt-input { font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 12px; resize: vertical; width: 100%; }
.dt-label { color: var(--dt-text-muted); display: block; font-size: 11px; letter-spacing: 0.04em; margin-bottom: 3px; text-transform: uppercase; }
.dt-tabs { border-bottom: 1px solid var(--dt-border); display: flex; gap: 2px; }
.dt-tab {
  appearance: none;
  background: transparent;
  border: 0;
  border-bottom: 2px solid transparent;
  color: var(--dt-text-muted);
  cursor: pointer;
  font: inherit;
  padding: 6px 10px;
}
.dt-tab[aria-selected="true"] { border-bottom-color: var(--dt-accent); color: var(--dt-text); }
.dt-chip { border: 1px solid var(--dt-border); border-radius: 999px; display: inline-block; font-size: 11px; padding: 0 7px; white-space: nowrap; }
.dt-chip--pass { border-color: var(--dt-pass); color: var(--dt-pass); }
.dt-chip--warn { border-color: var(--dt-warn); color: var(--dt-warn); }
.dt-mono { font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 12px; }
.dt-muted { color: var(--dt-text-muted); }
.dt-row { align-items: center; display: flex; gap: 8px; }
.dt-row--wrap { flex-wrap: wrap; }
.dt-grow { flex: 1 1 auto; min-width: 0; }
.dt-notice { background: var(--dt-bg-raised); border-left: 3px solid var(--dt-warn); border-radius: 3px; margin: 8px 0; padding: 6px 8px; }
.dt-swatch {
  background-image: linear-gradient(45deg, #666 25%, transparent 25%, transparent 75%, #666 75%), linear-gradient(45deg, #666 25%, #999 25%, #999 75%, #666 75%);
  background-position: 0 0, 4px 4px;
  background-size: 8px 8px;
  border: 1px solid var(--dt-border);
  border-radius: 4px;
  display: inline-block;
  flex: none;
  height: 18px;
  overflow: hidden;
  width: 18px;
}
.dt-swatch > span { display: block; height: 100%; width: 100%; }
[hidden] { display: none !important; }
`;

export const toolbarStyles = `
:host { all: initial; }
${baseStyles}
.bar {
  align-items: center;
  background: var(--dt-bg);
  border: 1px solid var(--dt-border);
  border-radius: 999px;
  bottom: 12px;
  box-shadow: 0 6px 24px rgb(0 0 0 / 35%);
  display: flex;
  gap: 2px;
  left: 50%;
  padding: 4px 8px;
  position: fixed;
  transform: translateX(-50%);
  z-index: 2147483646;
}
.bar__title { color: var(--dt-text-muted); font-size: 11px; letter-spacing: 0.06em; padding: 0 6px; text-transform: uppercase; user-select: none; }
.bar__button {
  align-items: center;
  appearance: none;
  background: transparent;
  border: 0;
  border-radius: 999px;
  color: var(--dt-text);
  cursor: pointer;
  display: inline-flex;
  font: inherit;
  gap: 6px;
  padding: 5px 10px;
  position: relative;
}
.bar__button:hover { background: var(--dt-bg-hover); }
.bar__button:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: 1px; }
.bar__button[aria-pressed="true"], .bar__button[aria-expanded="true"] { background: var(--dt-bg-hover); color: var(--dt-accent); }
.bar__button svg { height: 16px; width: 16px; }
.bar__badge { background: var(--dt-accent); border-radius: 999px; color: #0b1620; font-size: 10px; font-weight: 700; line-height: 1; padding: 2px 5px; }
.window {
  background: var(--dt-bg);
  border: 1px solid var(--dt-border);
  border-radius: 10px;
  box-shadow: 0 10px 40px rgb(0 0 0 / 45%);
  display: flex;
  flex-direction: column;
  height: min(520px, calc(100vh - 84px));
  left: 0;
  max-height: calc(100vh - 8px);
  max-width: calc(100vw - 8px);
  min-height: 200px;
  min-width: 420px;
  overflow: hidden;
  position: fixed;
  resize: both;
  top: 0;
  width: min(760px, calc(100vw - 24px));
  z-index: 2147483645;
}
.window__bar {
  align-items: center;
  background: var(--dt-bg-raised);
  border-bottom: 1px solid var(--dt-border);
  cursor: grab;
  display: flex;
  flex: none;
  padding: 2px 4px 2px 10px;
  touch-action: none;
  user-select: none;
}
.window__bar:active { cursor: grabbing; }
.window__bar:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: -2px; }
.window__title { color: var(--dt-text-muted); flex: 1 1 auto; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; }
.window__close { cursor: pointer; padding: 2px 8px; }
.window--picking { visibility: hidden; }
.window__canvas { display: block; flex: 1 1 auto; min-height: 0; }
.highlight {
  background: rgb(124 196 255 / 18%);
  border: 2px solid var(--dt-accent);
  border-radius: 2px;
  pointer-events: none;
  position: fixed;
  z-index: 2147483644;
}
.highlight__label {
  background: var(--dt-accent);
  border-radius: 3px;
  bottom: calc(100% + 2px);
  color: #0b1620;
  display: flex;
  flex-direction: column;
  font-size: 11px;
  left: -2px;
  padding: 1px 6px;
  position: absolute;
  white-space: nowrap;
}
.highlight__label--inside { bottom: auto; top: 2px; }
.highlight__label span { font-family: ui-monospace, 'SF Mono', Menlo, monospace; }
.pick-hint {
  background: var(--dt-bg);
  border: 1px solid var(--dt-accent);
  border-radius: 999px;
  bottom: 60px;
  left: 50%;
  padding: 4px 12px;
  pointer-events: none;
  position: fixed;
  transform: translateX(-50%);
  z-index: 2147483646;
}
`;
