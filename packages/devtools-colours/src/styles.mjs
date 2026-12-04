/** Panel layout. The shared controls come from the shell's base styles. */
export const panelStyles = `
:host { display: block; height: 100%; }
.app { display: flex; flex-direction: column; height: 100%; }
.head { align-items: center; display: flex; gap: 6px; padding: 6px 8px 0; }
.head .dt-tabs { border-bottom: 0; flex: 1 1 auto; }
.error { margin: 6px 8px 0; white-space: pre-wrap; }
.view { border-top: 1px solid var(--dt-border); flex: 1 1 auto; min-height: 0; overflow: auto; padding: 8px; }
.view--split { display: grid; gap: 0; grid-template-columns: minmax(0, 1fr) 300px; overflow: hidden; padding: 0; }
.list-pane { display: flex; flex-direction: column; min-height: 0; }
.filters { border-bottom: 1px solid var(--dt-border); padding: 6px 8px; }
.list { flex: 1 1 auto; list-style: none; margin: 0; min-height: 0; overflow: auto; padding: 0; }
.token {
  align-items: center;
  appearance: none;
  background: transparent;
  border: 0;
  border-bottom: 1px solid rgb(255 255 255 / 5%);
  color: inherit;
  cursor: pointer;
  display: flex;
  font: inherit;
  gap: 8px;
  padding: 4px 8px;
  text-align: left;
  width: 100%;
}
.token:hover { background: var(--dt-bg-raised); }
.token:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: -2px; }
.token[aria-current="true"] { background: var(--dt-bg-hover); }
.token__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.token__alias { color: var(--dt-text-muted); flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.token__dot { background: var(--dt-accent); border-radius: 50%; flex: none; height: 7px; width: 7px; }
.group { background: var(--dt-bg-raised); color: var(--dt-text-muted); font-size: 11px; letter-spacing: 0.05em; padding: 3px 8px; position: sticky; text-transform: uppercase; top: 0; }
.editor { border-left: 1px solid var(--dt-border); display: flex; flex-direction: column; gap: 10px; overflow: auto; padding: 10px; }
.editor h3 { font-size: 13px; margin: 0; overflow-wrap: anywhere; }
.editor hex-color-picker { height: 150px; width: 100%; }
.field { display: flex; flex-direction: column; }
.empty { color: var(--dt-text-muted); padding: 24px 12px; text-align: center; }
.layers { border-bottom: 1px solid var(--dt-border); margin-bottom: 10px; padding-bottom: 10px; }
.view h4 { color: var(--dt-text-muted); font-size: 11px; letter-spacing: 0.05em; margin: 12px 0 6px; text-transform: uppercase; }
.used { margin-bottom: 4px; }
.used .token__name { flex: none; max-width: 60%; }
.picked { margin-bottom: 14px; }
.picked__head { align-items: center; display: flex; gap: 8px; margin-bottom: 4px; }
.matches { display: flex; flex-direction: column; gap: 2px; margin-left: 26px; }
.form { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; max-width: 560px; }
.form .wide { grid-column: 1 / -1; }
.export { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; height: 100%; }
.export > div { display: flex; flex-direction: column; gap: 6px; min-height: 0; }
.export textarea { flex: 1 1 auto; min-height: 120px; }
`;
