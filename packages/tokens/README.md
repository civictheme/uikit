# @civictheme/tokens

The colour tokens of CivicTheme 2.x and the command that builds them. Two hand-edited files in `tokens/` are the source. The stylesheet of custom properties, the Figma import files and the standard token files are all generated from them.

## Layout

```
tokens/
  color.json            # every colour token and its value per mode (hand-edited)
  color.meta.json       # per-token mapping: Figma name and scopes, contrast target, generation rule, emit flag
bin/
  civictheme-tokens.mjs # the command: build, check, generate, set, ingest, validate
build/                  # the modules behind the command
lint/
  stylelint-colours.cjs # shared Stylelint rules: no colour literals in component Sass
schema/                 # JSON Schema for the two source files
vendor/                 # the bundled contrast solver used by `generate`
dist/
  css/variables.css             # custom properties (:root/.ct-theme-light and .ct-theme-dark)
  color.tokens.json             # Design Tokens Format Module 2025.10 token file
  color.resolver.json           # Resolver Module 2025.10 document (one `mode` modifier)
  figma/light.tokens.json       # Figma Import-mode files, all 502 variables,
  figma/dark.tokens.json        #   aliases as references
  figma/name-map.json           # token path to Figma variable name
  resolved.{light,dark}.json    # flat token path to hex, for tooling and CI
tests/                  # one script per check, run in order by `npm test`
```

## The source files

`tokens/color.json`, format version 2:

```json
{
  "version": 2,
  "modes": ["light", "dark"],
  "tokens": {
    "color.brand.brand1": { "light": "#00698f", "dark": "#61daff" },
    "color.palette.heading": { "light": "#003a4f", "dark": "#ffffff", "description": "Heading text." },
    "color.component.chip.background-color": { "$value": "{color.palette.interaction-text}" },
    "color.special.transparent": { "$value": "transparent" }
  }
}
```

- The file name is the token type, and every token path starts with it (`color.`).
- An entry is either `{ "$value": v }` (one value for every mode) or one key per mode. The first mode is required.
- A value is a six-digit lowercase hex, `transparent`, or an alias `{color.path.to.token}`. A mode can alias a different token from another mode.
- `description` is optional.
- One token per line, so a value change is a one-line diff.

`tokens/color.meta.json` is keyed by token path. Every key is optional:

| Key | Meaning | Default |
|---|---|---|
| `figma.name` | The Figma variable name | `Component/<Comp>/<Prop>` for component tokens, `Custom/<Name>` otherwise |
| `figma.scopes` | The Figma pickers that offer the variable | `SHAPE_FILL`, `TEXT_FILL` |
| `contrast.target`, `contrast.against` | The contrast floor and the token it is measured against | No check |
| `generate` | The rule `generate` uses to derive the value | Not generated |
| `emit` | `false` leaves the token out of the stylesheet | `true` |

The three brand tokens (`color.brand.brand1..3`) and `color.special.transparent` carry `emit: false`: they are inputs and a constant, with no custom property.

Token path, custom property and Figma variable map one to one: `color.palette.interaction-background` is `--ct-color-interaction-background` and `Interaction/Interaction Background`; `color.component.chip.background-color` is `--ct-chip-background-color` and `Component/Chip/Background Color`.

## The command

`civictheme-tokens` works on the token files of the directory it is run from (`./tokens`, output to `./dist/tokens`), so a theme runs the same command on its own files. `--tokens <dir>` and `--out <dir>` change the directories. It imports nothing outside this package.

```
civictheme-tokens build                       # create the output files
civictheme-tokens check [--strict] [--json]   # contrast report; --strict exits 1 on a failure
civictheme-tokens generate [--write] [--json] # derive the palette from the brand tokens
civictheme-tokens set <token.path> [--light <v>] [--dark <v>] [--both <v>] [--alias <token.path>] [--dry-run]
civictheme-tokens ingest <Light.tokens.json> <Dark.tokens.json> [--dry-run]
civictheme-tokens validate --variables <file> --css <file|dir> [--css …] [--unused]
```

In this repository, from the root:

```
npm run tokens            # rebuild every package, refresh the Figma fixtures, run every token check
npm run tokens:watch      # run `npm run tokens` now and after every change in packages/tokens/tokens
npm run tokens:served -- "ct-color-heading=#002a39"   # PASS or FAIL for the values a running Storybook serves
npm run tokens:build
npm run tokens:check
npm run tokens:generate
npm run tokens:set -- <token.path> --light "#1a2b3c"
npm run tokens:validate
```

`npm run colours` and `npm run colours:set` are aliases for one release.

## Changing a colour

```
npm run tokens:set -- color.palette.heading --light "#1a2b3c" --dark "#f0f4f8"
npm run tokens:set -- color.component.label.color --alias color.palette.body
npm run tokens
```

`set` takes a hex (`#rgb` is expanded; eight digits are rejected), `transparent`, or a token path as an alias. `--light` alone leaves dark at its current value, `--dark` alone leaves light, `--both` and `--alias` set every mode. An unknown token, a malformed value, an unknown alias target or an alias cycle fails with nothing changed. Editing `tokens/color.json` by hand is equally valid; the build rejects a file that breaks the format.

`npm run tokens` then rebuilds tokens, sdc and twig, refreshes the Figma fixture values, and runs every check without stopping at the first failure. It ends with the list of token values changed since the last commit. Contrast failures are listed and do not fail the run.

A changed value changes rendering, so it needs designer sign-off and a visual regression run.

## Contrast and generation

`check` measures every token with a `contrast` entry in the meta file against its stated background, per mode. The committed values report three known dark failures: `color.palette.border` 1.16:1, `color.palette.interaction-focus` 2.32:1 and `color.palette.error` 2.97:1.

`generate` derives the palette from the brand tokens using the `generate` rules in the meta file: mixes of a brand, contrast solves (Leonardo, bundled in `vendor/`), then mixes of a derived colour. Without `--write` it prints the values that would change.

## Standard outputs

`dist/color.tokens.json` carries every token at its light value as a 2025.10 colour object or an alias, with `$description`, and no vendor extensions. `dist/color.resolver.json` references it as one set and adds a `mode` modifier whose `dark` context states the tokens that differ. A tool that reads the Resolver Module resolves either mode from the two files. `tests/validate-dtcg.mjs` does that and compares the result with `dist/resolved.{light,dark}.json`.

## Code to Figma

`dist/figma/{light,dark}.tokens.json` mirror Figma's Export-mode shape for all 502 variables: aliases as reference strings, literals as 2025.10 colour objects, per-variable `com.figma.scopes` and `WEB` `codeSyntax`, and the mode name. Figma's Import mode matches by name, so variable ids are absent.

Importing both files into an existing collection updates changed values and preserves variable ids, so node bindings survive. Importing does not create variables: a new token needs its variable created in Figma first.

Scopes control which colour pickers in Figma offer a variable:

| Scope | The variable is offered when setting… |
|---|---|
| `FRAME_FILL` | the fill of a frame, section or group |
| `SHAPE_FILL` | the fill of a shape |
| `TEXT_FILL` | the colour of a text layer |
| `STROKE` | a stroke colour |
| `EFFECT_COLOR` | an effect colour |

## Figma to code

`ingest` reads the two files of a Figma Export-mode dump of the `Colour` collection and merges the values into `tokens/color.json`. Descriptions and the meta file are untouched. An unknown, missing or renamed variable, swapped mode files or a partly transparent colour fails the run with nothing changed. After a successful run it lists every value change.

`npm run fixtures -w packages/tokens` updates the values in `tests/fixtures/figma-export/` from the token source. Replace the fixtures with a true export after adding, renaming or removing a variable.

## The custom properties

Component properties are emitted as `var()` references so the alias graph is visible in browser developer tools. They are declared in both theme scopes, because `var()` inside a custom property is substituted where the property is declared: declared on `:root` alone, every component property would stay at its light value inside a `.ct-theme-dark` scope.

The compiled UI Kit stylesheets embed `dist/css/variables.css` byte for byte. `tests/validate-resolved-values.mjs` checks that.

## Lint

`lint/stylelint-colours.cjs` makes a hex, a named colour or a colour function in component Sass an error. Story Sass and the debug helpers are outside the rules. Extend it from a Stylelint config:

```json
{ "extends": ["stylelint-config-standard-scss", "@civictheme/tokens/lint/stylelint-colours.cjs"] }
```
