# @civictheme/devtools-colours

The Colours app for the CivicTheme dev toolbar. Browse a page, click an
element, change the colour tokens behind it, add new tokens, and export
the result as a [colour-picker recipe](../colour-picker/README.md).

It edits colour tokens only: the `--ct-color-*` palette properties and the
`--ct-<component>-*` component properties. Changes are a live preview in
your browser. Nothing is written to the repo until you export a recipe and
run it through the CLI.

**Status:** private and unpublished, like `@civictheme/colour-picker` and
`@civictheme/tokens`. Today it runs in the sdc Storybook. The Drupal host
is not built yet.

## Quick start

```bash
npm install                          # once, at the repo root
npm run storybook -w packages/sdc    # http://localhost:6007
```

1. Open any story.
2. In the Storybook toolbar, click the wrench (**Dev toolbar off**) and
   choose **Dev toolbar on**. A bar appears at the bottom of the preview.
3. Click **Colours** on the bar to open the panel.

The toggle is off by default and the toolbar code only loads when it is
on. Your edits are kept in this browser's localStorage, so they survive
reloads and follow you from story to story.

Moving the panel: drag its title strip, resize from the bottom-right
corner, double-click the strip to put it back. `Esc` closes it while
focus is inside the panel.

## Select an element

1. Click **Pick element**. The panel hides while you pick.
2. Hover the page; the element under the pointer is outlined and named.
3. Click it, or press Enter. `Esc` cancels.

When the outlined element is not the one you want (a link that fills its
wrapper, an overlay on top of a card), step through what is behind it:

- **Mouse wheel**, or the **Up** and **Down** arrow keys, move the
  outline to the next element under the pointer. The label shows where
  you are, for example `2 of 6 · div.ct-navigation-card__title · 1130×31`.
- Moving the pointer more than a few pixels starts again from the top.
- Plain `<div>` elements with no class are skipped.
- After the click, the **Element** tab lists the same elements as a row
  of buttons, topmost first, so you can switch to another one without
  picking again.

While you hover, the label beside the outline also lists the colour
tokens the element uses, for example
`color: --ct-navigation-card-title-color`. "(inherited)" marks a token
that comes from an ancestor.

The **Element** tab then has two lists:

- **Tokens this element's CSS uses.** Read from the page's stylesheets:
  every rule that matches the element and references a `--ct-` colour
  token. It includes hover, focus and `::before` / `::after` rules, each
  labelled with its state. When the element sets no text colour or
  background itself, the ancestor it takes them from is included and
  named. "painting now" marks a token whose value is one of the
  element's current colours.
- **Colours painted now, and every token with the same value.** Each
  colour the element is painted with (text, background, border, and fill
  or stroke for SVG) with all tokens that currently have that value in
  the element's theme. Tokens from the first list are tagged "used here"
  and come first, then the element's own component, other components,
  and the palette.

Start with the first list. The second is for finding which other tokens
share a colour.

Click a token to open it in the editor.

Things to know:

- Colours are read with the pointer over the element, so links and
  buttons report their hover colours.
- A background is taken from the nearest ancestor that paints one, and
  the label says which.
- Several tokens often share a value (white, the brand colour). All of
  them are listed; pick the one named for the component you clicked.
- Images, gradients and semi-transparent colours are not matched.
- The "uses" list does not work out which rule wins. If two matching
  rules set the same property, both tokens are listed; "painting now"
  shows which one applies at the moment.
- Stylesheets served from another domain without CORS headers cannot be
  read, so their rules are missing from the "uses" list.
- If no token has the colour, **Add a token with this colour** opens the
  add form with the value filled in.

You can also skip picking: the **Tokens** tab lists every token, with
search (by name, path or hex value) and a **Changed only** filter.

## Change a colour

Select a token, then in the editor on the right:

1. Choose the theme, **Light** or **Dark**. Each is edited separately.
2. Set the colour one of four ways:
   - drag in the colour picker;
   - type a hex value (`#rrggbb`, or `transparent`) and press Enter;
   - **Take colour from an element**, then click something on the page;
   - **Eyedropper**, to pick any pixel on screen. This button only
     appears in browsers that support it (Chrome and Edge; not Firefox,
     Safari or Linux Wayland).
3. The page updates as you go.

Other controls:

- **Alias to another token**: type a token path such as
  `color.palette.interaction-background` and click **Set**. The token
  then follows that one in both themes.
- **Reset token** returns one token to its default. **Reset** in the
  header clears everything. **Undo** and **Redo** step through changes.
- **Copy var()** copies `var(--ct-…)` for use in your own CSS.

Reading the editor:

- "Aliases --ct-color-… = #…" means the token points at another token.
  Editing it here breaks that link for the theme you are in. To change
  every token that shares the colour, edit the palette token instead.
- "N tokens alias this one and change with it" tells you how far an edit
  to a palette token reaches.
- The contrast chip shows the measured ratio against the token's target.
  Green meets the target, amber does not. It never blocks a change.
- A blue dot in the token list marks a changed token. The number on the
  **Colours** bar button counts overrides and added tokens.

## Add a new colour token

Open the **Add token** tab.

- **Component token**: a component name and a property, for example
  `my-hero` and `background-color`, which becomes
  `--ct-my-hero-background-color`.
- **Palette slot**: a slot name, for example `brand-accent`, which
  becomes `--ct-color-brand-accent`.

Give a light value, and optionally a dark value (it defaults to light),
or alias an existing token instead. A contrast target is optional.

A new token is declared in both themes straight away, but nothing on the
page changes until some CSS uses the variable. Added tokens go in the
recipe's `additions`; they never modify the core token set.

## Export a recipe

Open the **Export** tab.

- **Recipe** (left): the full recipe as JSON. **Copy** it or
  **Download recipe.json**. This is the file to keep.
- **Overrides CSS** (right): only the changed custom properties, for a
  quick look or a paste into a stylesheet. **Download variables.css**
  gives the complete variables stylesheet with your changes applied.

To load an existing recipe, paste it into the recipe box and click
**Apply edits**. Invalid JSON or an invalid recipe is rejected with the
reason, and the current colours stay as they were.

A recipe looks like this:

```json
{
  "version": 1,
  "overrides": {
    "color.component.navigation-card.background-color": { "light": "#ffe08a" }
  },
  "additions": {
    "color.component.my-hero.background-color": { "light": "#6a3bb5", "dark": "#c9a1e8" }
  }
}
```

The format, and how values resolve, is documented in the
[colour-picker README](../colour-picker/README.md#the-model).

## End to end: from the toolbar to updated tokens

The toolbar produces a recipe. What you do with it depends on whose
colours you are changing.

### A sub-theme or site (the usual case)

You never edit CivicTheme's own files. The recipe is your colour source
and everything else is generated from it.

1. Make your changes in the toolbar and download `recipe.json`.
2. Save it in your project and check contrast:

   ```bash
   node packages/colour-picker/cli.mjs check --recipe recipe.json
   ```

   Failures are warnings. Stock CivicTheme reports three known dark-theme
   failures (border, interaction-focus, error); anything beyond those
   comes from your recipe.
3. Build the outputs:

   ```bash
   node packages/colour-picker/cli.mjs emit --recipe recipe.json --out build/colours
   ```

4. Load `build/colours/overrides.scss` after the stock CivicTheme
   variables stylesheet. It holds only your changed and added properties.
5. Commit `recipe.json` and the emitted files your build uses.
6. After a CivicTheme upgrade, run `emit` again. Tokens you did not touch
   pick up the new defaults; your overrides stay.

`emit` also writes `figma/light.tokens.json` and `figma/dark.tokens.json`
for importing the same colours into Figma.

Once the packages are published, the commands become
`npx @civictheme/colour-picker check …` and `… emit …`.

### CivicTheme's own defaults (maintainers)

Changing the shipped tokens is an edit to `packages/tokens/tokens/*.json`,
not a recipe. Use the toolbar to find the token and settle on a value,
then:

1. In the editor, note the token path (for example
   `color.palette.interaction-background`) and the new light and dark
   values.
2. Edit that token in `packages/tokens/tokens/color.palette.json` or
   `color.components.json`. `$value` holds the light value; dark lives
   under `$extensions["io.civictheme.modes"].dark`. Literals are colour
   objects, not hex strings. The conventions are in
   [the colour-picker skill](../colour-picker/skills/colour-picker/SKILL.md).
3. Rebuild and run the gates:

   ```bash
   node packages/colour-picker/cli.mjs check
   npm run dist
   npm test -w packages/tokens
   ```

   A value change is expected to fail the Figma fixture tests until the
   Figma round-trip refreshes them, and it moves rendering, so it needs a
   visual regression review. Both are described in the skill.
4. Click **Reset** in the toolbar so your local preview no longer covers
   up the new defaults.

## Clearing your local edits

**Reset** in the panel header removes every override and added token.
Switching the Storybook toggle to **Dev toolbar off** removes the toolbar
and its colours from the page but keeps your edits for next time. To
remove them from the browser entirely, delete the localStorage key
`civictheme.devtools.app.colours.recipe`.

## How it works

- State is a recipe. Every change is validated and resolved by the same
  engine as the CLI (`@civictheme/colour-picker/engine`), so a recipe
  exported here behaves the same there.
- Changes are applied through one constructed stylesheet in
  `document.adoptedStyleSheets`, scoped to `.ct-theme-light` and
  `.ct-theme-dark`. CivicTheme declares colour properties on those theme
  classes, which sit on the components themselves, so setting variables
  on `:root` would have no effect.
- Picking is a reverse lookup: the clicked element's computed colours are
  matched against every token's resolved value for that theme.

## Dependencies

One third-party runtime dependency: `vanilla-colorful` 0.7.2 (MIT, no
dependencies of its own), approved 2026-12-04. Everything else is this
repo: `@civictheme/devtools`, `@civictheme/colour-picker` (engine only)
and `@civictheme/tokens`.

## Development

```bash
npm test -w packages/devtools-colours
npm run lint -w packages/devtools-colours
```

The package ships source. Hosts bundle it: Storybook through Vite, wired
in `packages/sdc/.storybook/preview.js`.
