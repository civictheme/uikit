# @civictheme/tokens

DTCG-format design tokens — the single source of truth for colour in CivicTheme 2.x. SCSS/CSS custom properties and Figma variables are both generated from the JSON here; neither side derives colours itself.

## Layout

```
tokens/
  color.brand.json      # brand1/2/3 primitives — the only hand-edited colour inputs
  color.palette.json    # 18 semantic colours — resolved values (generated, Phase 4 regenerates via Leonardo)
  color.components.json # 409 component tokens — aliases into the palette (captured from the 1.x SCSS; maintained by hand until the Phase 4 generator)
build/                  # token build, the token<->Figma name/scope contract, the Figma->code ingest
dist/
  css/variables.css     # 2.x theme-scoped custom properties (:root/.ct-theme-light + .ct-theme-dark)
  figma/light.tokens.json   # Figma native DTCG mode import files (right-click mode -> Import mode),
  figma/dark.tokens.json    #   all 502 variables incl. the component tier, aliases as references
  figma/name-map.json   # token path <-> Figma variable name contract (all 502)
  resolved.{light,dark}.json  # flat token-path -> hex maps for tooling/CI
tests/
  validate-resolved-values.mjs  # source-resolution sanity + embeds gate vs compiled UIKit CSS
  validate-figma-ingest.mjs     # ingest acceptance gate (fixture round-trip must be byte-identical)
  validate-figma-emit.mjs       # emit acceptance gate (dist == export fixtures, emit->ingest round-trip)
  fixtures/figma-export/        # the Colour collection in Export-mode shape (502 variables), refreshed from the token source
```

## Token format (DTCG 2025.10)

- Colour `$value`s are structured objects (`colorSpace`/`components`/`alpha`/`hex`). `hex` is always carried and is the canonical comparison key — Figma stores float32 components.
- **Theme is a mode, never part of the token path.** A token's `$value` is the light (default) mode value; the dark value lives under `$extensions["io.civictheme.modes"].dark`. The build emits one single-mode file per mode for Figma, and both scopes into one CSS file.
- Token path ↔ CSS custom property ↔ Figma variable differ only by separators/case: `color.palette.interaction-background` ↔ `--ct-color-interaction-background` ↔ `Interaction/Background`. The explicit map lives in `build/figma-names.mjs` (group assignment, e.g. `heading` → `Typography/`, is a lookup, not string mechanics).
- Brand tokens are generator inputs only — they ship in Figma for designers, but never in CSS.
- **Component tokens** (`color.component.chip.background-color` ↔ `--ct-chip-background-color`) are aliases into the palette — `"$value": "{color.palette.interaction-text}"` — or into other component tokens, mirroring the 1.x SCSS alias graph. Where 1.x derived values (`ct-color-tint`/`ct-color-shade` on status colours), the component tokens alias the four status surface palette slots (`color.palette.<status>-surface`); where it hardcoded `transparent`, they alias the constant `color.special.transparent`, which ships as a Figma variable and has no CSS custom property. Two family bases, `form-control.*` and `card.*`, carry the defaults that their member components alias. Where a token has a 1.x origin, its source variables sit under `$extensions["io.civictheme.scss"]` — the bridge used by the validation test, the Phase 2b component refactor, and sub-theme migration tooling. The component tier exists as Figma variables since Phase 3b (`Component/<Comp>/<Prop>` in the same `Colour` collection, names via the mechanical rule in `build/figma-names.mjs`), and the dist *import* files carry all 502 variables — see "Code → Figma" below.
- In the generated CSS, component properties are emitted as `var()` references so the alias graph survives into devtools, and they are re-declared in **both** theme scope blocks (a deliberate deviation from plan §3.4's ":root once"): `var()` substitution inside a custom property happens where that property is *declared*, and the substituted result is what inherits — declared only on `:root`, every component property would freeze at its light value for descendants of a `.ct-theme-dark` scope.

## Commands

```
npm run dist -w packages/tokens     # build dist/ from tokens/
npm run test -w packages/tokens     # source-resolution sanity + embeds gate + set + ingest + emit acceptance
npm run ingest -w packages/tokens -- <Light.tokens.json> <Dark.tokens.json> [--out <dir>] [--dry-run]
npm run colours:set -- <token.path> [--light <value>] [--dark <value>] [--both <value>] [--alias <token.path>] [--dry-run]
npm run colours:fixtures -w packages/tokens [-- --check]
npm run colours                     # repo root: rebuild, refresh fixtures, run every colour gate
```

## Changing a colour in code

Do not hand-write colour objects. From the repo root:

```
npm run colours:set -- color.palette.heading --light "#1a2b3c" --dark "#f0f4f8"
npm run colours:set -- color.component.label.color --alias color.palette.body
npm run colours
```

`colours:set` takes a hex (`#rgb`, `#rrggbb`, `#rrggbbaa`), `transparent`, or a token path as an alias, and saves the committed-file form through the same write path as the Figma ingest (`build/token-write.mjs`): `$description` and every other extension are kept. `--light` alone leaves dark at its current value; `--dark` alone leaves light; `--both` and `--alias` set both modes. An unknown token, a malformed value, an unknown alias target or an alias cycle fails with nothing written.

`npm run colours` then rebuilds tokens, sdc and twig, refreshes the Figma fixture values, and runs every colour gate without stopping at the first failure. It ends with the list of token values changed since the last commit. Contrast failures are listed but do not fail the run.

**Fixture refresh.** `colours:fixtures` updates only the *values* in `tests/fixtures/figma-export/` from the token source; variable ids, scopes, codeSyntax and the formatting of untouched values stay as Figma exported them. If the variable set, a scope or a codeSyntax differs it fails, and a new export from Figma is needed. After a refresh the fixtures still prove the dist files match an export's structure, but not that Figma accepted the new values — replace them with a true export from time to time, and always after adding, renaming or removing a variable.

After the PR merges, import `dist/figma/{light,dark}.tokens.json` into Figma (see below). A changed default still moves rendering, so it needs designer sign-off.

## Code → Figma (the dist import files)

`dist/figma/{light,dark}.tokens.json` mirror the proven Export-mode shape for **all 502 variables**: 3 brand, 22 palette, 1 constant and 476 component, grouped by Figma name, aliases emitted as DTCG reference strings (`"{Interaction.Interaction Text}"`, dot-separated Figma paths), literals as DTCG 2025.10 colour objects, per-variable `com.figma.scopes` and `WEB` `codeSyntax` (brand carries no codeSyntax — it ships nowhere in CSS), and doc-level `com.figma.modeName`. `com.figma.variableId` is deliberately absent: Figma's Import mode matches by **name**.

That makes native import the whole code→Figma push (rehearsed on the 430-variable collection in Figma, 2026-10-06): importing both files into an empty collection *creates* the full alias graph with correct scopes and codeSyntax; importing into an existing collection updates only changed values, preserves variable ids (so node bindings survive), and is an idempotent no-op when values are equal. The scripted `use_figma` creation path remains as fallback only. Palette/brand scopes live in `FIGMA_SCOPES` (`build/figma-names.mjs`); the component tier is uniformly `SHAPE_FILL`+`TEXT_FILL` until designers decide narrowed scopes — changing the table rolls out via the next import.

### Figma variable scopes

Scopes control **which colour pickers in Figma's UI offer the variable** — they are suggestion filters, not binding restrictions. A designer only sees `Border/Border` when editing a stroke, so a 502-variable collection stays usable from the pickers; existing bindings and the Plugin API are unaffected by scopes. The values (from Figma's [`VariableScope`](https://www.figma.com/plugin-docs/api/VariableScope/) enum, carried in the import/export files as `com.figma.scopes`):

| Scope | The variable is offered when setting… |
|---|---|
| `FRAME_FILL` | the fill of a frame, section or group — page and container backgrounds |
| `SHAPE_FILL` | the fill of a shape (rectangle, ellipse, vector, …) — component surfaces, icons |
| `TEXT_FILL` | the colour of a text layer |
| `STROKE` | a stroke colour — borders, dividers, outlines |
| `EFFECT_COLOR` | an effect colour — drop/inner shadow colours |

How the tiers use them: `Typography/*` are `TEXT_FILL`-only; `Background/*` and `Brand/*` are `FRAME_FILL`+`SHAPE_FILL`; `Border/*` are `STROKE`-only; `Interaction/Interaction Focus` is `STROKE`+`EFFECT_COLOR` because focus rings render as strokes or shadows; `Highlight` and the `Status/*` colours span fills and text (status also strokes). The `Component/*` tier mirrors the palette default `SHAPE_FILL`+`TEXT_FILL` from Phase 3b — per-component narrowing (e.g. `*-border-color` → `STROKE`-only) is a parked designer decision.

The emit acceptance test (`validate-figma-emit.mjs`) checks that the dist files are semantically identical to the committed export fixtures (the only tolerated differences being `variableId` and float formatting) and requires ingesting them to reproduce `tokens/*.json` byte-for-byte with zero changes — the code → Figma → code loop closes on the dist artifacts themselves.

## Figma → code ingest (Phase 2c)

`npm run ingest` consumes the two files of a Figma native **Export mode** dump of the `Colour` collection (the UI downloads both modes together as `Colour.zip`) and merges the values back into `tokens/*.json`, so designer edits in Figma flow to code. It is a **merge, never a regeneration**: only `$value` and the `io.civictheme.modes` dark override are rewritten (an explicit dark entry stays explicit even when equal to light); `$description` and every `io.civictheme.*` extension are preserved — the export does not carry them. Export aliases (`"{Interaction.Interaction Text}"`, dot-separated Figma paths) become token references (`{color.palette.interaction-text}`); colour objects are byte-rounded and normalised to the file convention (6-decimal components, lowercase hex); `com.figma.*` extensions are dropped.

The drift guard fails the whole run loudly — writing nothing — on any unknown, missing or renamed variable (a `Component/` name must round-trip the mechanical name rule exactly), swapped mode files (checked via `com.figma.modeName`), or non-`srgb` colour. After a successful run it prints every value change; rebuild dist and run the normal gates before committing the result.

The acceptance test ingests the committed fixture dump (502 variables whose values are exactly the committed token values; the round trip was proven on the 430-variable export in the 2026-10-06 rehearsal) and requires the output to be **byte-identical** to `tokens/*.json` with zero reported changes, plus change-application and drift-guard cases.

The test resolves every token through its alias graph for both modes (cycles, unknown aliases and malformed values fail), checks the component tier retains its `io.civictheme.scss` source-variable bridge (used by sub-theme migration tooling), and asserts the compiled UIKit stylesheets (`sdc/civictheme.variables.css`, `twig/civictheme.{variables,storybook,}.css`) embed the current `dist/css/variables.css` byte-for-byte. Since 2.x components consume only the token-generated custom properties, byte-equal embedding is the whole colour contract between the packages.

`color.components.json` was captured from the 1.x SCSS by a deterministic extractor (removed with the 1.x colour variables in the Phase 2b cleanup — see git history for `build/extract-components.mjs`); it is maintained by hand until the Phase 4 generator takes over. 1.x variables set to `false` (focus slots meaning "emit no rule") or `inherit` produced no token; they are recorded with reasons under the component group's `io.civictheme.skipped` extension. The four unthemed `back-to-top` variables (light values serving both themes in 1.x) keep their light alias and pin dark mode to the light literal so rendering is unchanged inside dark scopes.

## Current status / provisional bits

- Theme scope selectors are `.ct-theme-light` / `.ct-theme-dark` (with light also on `:root`) — matches the existing class convention; `[data-theme]` was the alternative (plan §3.4 open item).
- Figma names were reconciled against the file's actual paint-style taxonomy (2026-10-04): variable leaves are the exact style leaf names (`Background/Background Light`, `Highlight/Highlight`, …), so every palette leaf slugifies 1:1 to its token name; groups drop the `" Colours"` suffix.
- Figma import files emit DTCG 2025.10 colour objects (`colorSpace`/`components`/`alpha`/`hex`) — Figma's native *Import mode* rejects legacy hex-string `$value`s. Palette round-trip proven byte-exact 2026-10-05; the full 430-variable export/import round-trip (aliases as references, ids preserved on in-place import) proven 2026-10-06; the dist files cover every variable since the Figma-emit extension (same day).
- Component-tier derived literals (the 24 status tint/shade backgrounds) stop tracking palette changes until the Phase 4 generator re-derives them — a sub-theme that changes `error`/`warning`/`information`/`success` must override them too until then.
