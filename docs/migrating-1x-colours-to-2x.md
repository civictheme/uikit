# Migrating sub-theme colours from 1.x to 2.x

CivicTheme 2.x removes the Sass colour system. If your sub-theme customises
colour through `$ct-colors-brands`, `$ct-colors`, `$ct-*-light-*`/`$ct-*-dark-*`
variables or the `ct-color-*()` functions, **it will not compile against
2.x** until those customisations are migrated. Everything else (spacing,
typography, grid, custom components) is unaffected by this change.

The architecture itself is explained in
[`2x-colour-variables.md`](2x-colour-variables.md); the token files and the
command are documented in [`packages/tokens`](../packages/tokens/README.md).
An AI-agent version of this procedure (suitable for Claude Code or similar)
is [`migrate-1x-colours-to-2x.prompt.md`](migrate-1x-colours-to-2x.prompt.md).

## What replaced what

| 1.x | 2.x |
|---|---|
| `$ct-colors-brands`, `$ct-colors` maps | `tokens/color.json`; the palette ships as `--ct-color-[slot]` custom properties |
| `$ct-chip-light-background-color` / `…-dark-…` pairs | One property per role: `--ct-chip-background-color` |
| Per-theme rules and variable names | Theme scopes: `:root`/`.ct-theme-light` and `.ct-theme-dark`; one definition, resolved per scope |
| `ct-color-light/dark/tint/shade/tone/blend/constant-*()` | Removed — no compile-time colour processing exists |
| Sub-theme SCSS variable overrides | The theme's own `tokens/color.json`, built by `civictheme-tokens` (quick start below), or a hand-written stylesheet of scoped custom properties (the five-step procedure) |

## Quick start: the theme's own token file

A 2.x theme generated from the starter kit carries its own
`tokens/color.json` and `tokens/color.meta.json`. Your colours are values in
that file, and `civictheme-tokens` builds the stylesheet, the resolved
values and the Figma import files from it. The five-step procedure below is
still how you *extract* your 1.x customisations; the token file is where
they *live* afterwards.

1. **Set your brand colours** from your 1.x `$ct-colors-brands`:

   ```sh
   npx civictheme-tokens set color.brand.brand1 --light "#00698f" --dark "#61daff"
   ```

2. **Optionally generate the palette from your brands**:

   ```sh
   npx civictheme-tokens generate --write
   ```

   This derives the palette from the brand tokens using the rules in
   `tokens/color.meta.json` — contrast-targeted (text ≥ 7:1, UI and status
   ≥ 3:1, text on a fill ≥ 4.5:1) where 1.x used fixed tint and shade
   percentages. Skip this step to keep the palette values as they are.

3. **Set each remaining customisation** from the step-2 diff of the
   procedure below, palette or per-component:

   ```sh
   npx civictheme-tokens set color.palette.highlight --light "#ffcc00" --dark "#cc9900"
   npx civictheme-tokens set color.component.button.primary-background-color --alias color.palette.background-dark
   ```

   A new colour is a new entry in `tokens/color.json`, including tokens for
   your own components.

4. **Check contrast**: `npx civictheme-tokens check`. Failures are listed
   and the command exits 0; add `--strict` in CI for a hard stop.

5. **Build**: `npx civictheme-tokens build`, then the theme's own build.
   The output includes `css/variables.css`, `resolved.{light,dark}.json`
   and `figma/{light,dark}.tokens.json`, which your designers import into
   Figma variables.

Using an AI agent? The workflow skill is
`packages/colour-picker/skills/colour-picker/SKILL.md` in the UI Kit.

## The migration in five steps

1. **Inventory** every colour customisation in the sub-theme: the two Sass
   maps, `$ct-*-light/dark-*` overrides, `ct-color-*()` calls, and raw hexes
   that duplicate palette values.

2. **Capture resolved values from your compiled 1.x CSS.** Your 1.x
   `civictheme.variables.css` has every palette and component variable fully
   resolved. Diff it against a stock CivicTheme 1.x build: the changed
   properties are exactly your customisations, including knock-on values you
   never wrote explicitly (palette slots derived from your brand colours, and
   component values 1.x derived from the palette, such as the
   status-background tints).

3. **Write the overrides stylesheet**, loaded after CivicTheme's
   `civictheme.variables.css`:

   ```css
   :root,
   .ct-theme-light {
     --ct-color-highlight: #ffcc00;
   }

   .ct-theme-dark {
     --ct-color-highlight: #cc9900;
   }
   ```

   Palette names map 1:1 (`'highlight'` → `--ct-color-highlight`). For
   component variables, the 2.x name drops the theme segment:
   `$ct-chip-light-background-color` and `$ct-chip-dark-background-color`
   are both `--ct-chip-background-color`. Confirm the name exists in
   `packages/tokens/dist/css/variables.css`; properties renamed during the
   2.x pre-releases are listed in
   [2x-component-token-renames.md](2x-component-token-renames.md).
   Overriding a palette property restyles everything that aliases it.

4. **Convert your own SCSS**: `ct-color-light('x')` → `var(--ct-color-x)`
   (and drop the dark twin rule — the scope handles it); resolved hexes from
   the compiled CSS replace `ct-color-tint/shade(...)` expressions; for
   translucent palette colours use
   `color-mix(in srgb, var(--ct-color-x) NN%, transparent)`.

5. **Validate**: zero remaining `$ct-*-light/dark-*` or `ct-color-` hits;
   render pages in both themes (toggle `.ct-theme-dark`) and compare with
   your 1.x rendering — the values came from it, so any difference is a
   migration bug.

## Notes

- **Brand colours** are generator inputs with no custom property. Their
  palette effects are captured by the step-2 diff. Set them as
  `color.brand.brand1..3` in the token file: `generate` derives the palette
  from them (quick start, step 2). An existing overrides stylesheet
  converts to token values mechanically, since every `--ct-color-x: #hex`
  line is a `set color.palette.x` call.
- **Dark values must be re-declared** in the `.ct-theme-dark` block even when
  equal to light, or dark scopes fall back to CivicTheme's dark defaults.
- **Status-background tints** (information/warning/error/success component
  backgrounds) alias four palette slots in 2.x, `--ct-color-<status>-surface`.
  If your theme changes a status palette colour, run `generate`, which
  mixes each surface from its status colour, or set the surface slot
  yourself (step 2's diff catches this automatically).
- **Code written against an earlier 2.x pre-release**: 59 component custom
  properties were renamed before 2.0.0. The old and new names are listed in
  [2x-component-token-renames.md](2x-component-token-renames.md).
