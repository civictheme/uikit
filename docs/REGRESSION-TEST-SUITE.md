# Colour token regression test suite

A manual suite for colour changes in the UI Kit: changing values, changing
aliases, adding tokens, removing tokens and feeding the build bad input. Each
test lists the command, the expected output and the Storybook page to look at.

All commands run from the repository root unless a test says otherwise.

## Automated runs

The `Test` workflow runs the scripted form of this suite on every pull
request:

- `packages/tokens/tests/validate-workflow.mjs`, part of `npm run test:ci`,
  covers T2 to T14 on a temp copy of the token files: value and alias changes,
  contrast, adding and removing tokens, and broken files.
- `npm run test:tokens-watch` starts the watch build and Storybook for SDC and
  Twig, changes the heading colour and checks that Storybook serves the new
  value. It sets the colour back and rebuilds the generated files when it
  ends.

Both run locally with the same commands. The manual tests below add the
browser checks.

## Setup

Terminal 1, SDC Storybook on port 6007:

```
cd packages/sdc
npm run dev
```

Terminal 2 (optional), Twig Storybook on port 6006:

```
cd packages/twig
npm run dev
```

Terminal 3, the repository root, for the test commands.

`npm run dev` watches `packages/tokens/tokens/`. A change to `color.json` or
`color.meta.json` rebuilds the tokens package, then the package's styles, and
Storybook reloads the stylesheet. Terminal 1 prints
`Built 502 tokens × 2 modes -> dist` followed by the `Saved:` lines each time.

Start from a clean tree so the results are comparable:

```
git status --short packages/tokens packages/sdc/dist packages/twig/dist
```

Expected: no output.

### Two ways to confirm a change

1. **Command**: `npm run tokens:served` reads the stylesheet Storybook is
   serving and prints `PASS` or `FAIL` for each custom property.

   ```
   npm run -s tokens:served -- "ct-color-heading=#002a39,#f7fdff"
   ```

   ```
   PASS  --ct-color-heading: #002a39, #f7fdff

   1 of 1 passed (http://127.0.0.1:6007/dist/civictheme.variables.css)
   ```

   Each argument is `<property>=<value>`. Two values separated by a comma
   check the light theme, then the dark theme. One value checks the light
   theme. `absent` expects the property to be undeclared. Add `--twig` to
   check the Twig Storybook on port 6006. A failure prints the expected and
   the served values, and the exit code is 1.

2. **Browser**: open the story link in the test and compare against the
   expected colour. To read a colour, right-click the element, choose Inspect
   and read the `color`, `background-color` or `border-color` row in the
   Computed tab.

Story links use the SDC port. The Twig Storybook runs on 6006; its story ids
are assumed to match and were not checked.

Add `&args=theme:dark` to a story link to view the dark theme, for example
<http://127.0.0.1:6007/?path=/story/atoms-heading--heading&args=theme:dark>.

## Proposed colours

A warm neutral scheme with navy headings and a blue focus state. These values
were run through `civictheme-tokens check` on a copy of the token files: the
result is the same three dark failures the committed values produce, with no
new failures.

| Area | Token | Mode | Current | Proposed |
| --- | --- | --- | --- | --- |
| Headings | `color.palette.heading` | light | `#002a39` | `#1b2a4a` |
| Headings | `color.palette.heading` | dark | `#f7fdff` | `#f4f7fb` |
| Backgrounds | `color.palette.background-light` | light | `#fcfdfd` | `#fbfaf7` |
| Backgrounds | `color.palette.background` | light | `#e6e9eb` | `#ece8df` |
| Backgrounds | `color.palette.background-dark` | light | `#b8babc` | `#cfc9bb` |
| Form controls | `color.component.form-control.background-color` | light | alias of `background-light` | `#ffffff` |
| Form controls | `color.component.form-control.border-color` | light | alias of `border` (`#5c5d5e`) | `#5a6470` |
| Form controls | `color.component.form-control.hover-border-color` | light | alias of `interaction-hover-background` (`#003f56`) | `#1b2a4a` |
| Form controls | `color.component.form-control.focus-border-color` | light | alias of `interaction-background` (`#00698f`) | `#0b5cad` |
| Form controls | `color.component.form-control.invalid-border-color` | light | alias of `error` (`#ce3836`) | `#b3261e` |
| Form controls | `color.component.label.color` | both | alias of `heading` | alias of `body` |

The `form-control` tokens feed input, textfield, textarea and select. Checkbox
and radio take their hover and invalid borders from the same tokens.

## T1. Baseline

```
npm run tokens:check
```

Expected: three `FAIL` rows, all dark, and the summary line.

```
  FAIL  dark  color.palette.border                       #1a4e61 on #0d4458  1.16:1 (target 3:1)
  FAIL  dark  color.palette.interaction-focus            #8b5cd7 on #0d4458  2.32:1 (target 3:1)
  FAIL  dark  color.palette.error                        #e85653 on #0d4458  2.97:1 (target 3:1)
Contrast: 3 of 20 checks below target.
```

```
npm run tokens:validate
```

Expected: `Every var(--ct-*) reference in 68 stylesheets is declared, and
every declared custom property is used.` for SDC, then the Twig result.

Any other result on an unmodified tree means the checkout or install is
broken. Fix that before continuing.

## T2. Preview a change without writing it

```
npm run tokens:set -- color.palette.heading --light "#1b2a4a" --dry-run
```

Expected:

```
1 value change (dry run: nothing written):
  - color.palette.heading light: #002a39 -> #1b2a4a
```

```
git status --short packages/tokens/tokens
```

Expected: no output.

## T3. Change a palette value: headings

```
npm run tokens:set -- color.palette.heading --light "#1b2a4a" --dark "#f4f7fb"
```

Expected:

```
2 value changes -> tokens/color.json:
  - color.palette.heading light: #002a39 -> #1b2a4a
  - color.palette.heading dark: #f7fdff -> #f4f7fb
```

Terminal 1 rebuilds. Confirm what Storybook serves:

```
npm run -s tokens:served -- "ct-color-heading=#1b2a4a,#f4f7fb"
```

Expected: `1 of 1 passed`.

Browser, heading text is `#1b2a4a` (`rgb(27, 42, 74)`) with no manual reload:

- <http://127.0.0.1:6007/?path=/story/atoms-heading--heading>
- <http://127.0.0.1:6007/?path=/story/atoms-heading--heading&args=theme:dark>
  (`#f4f7fb`)

The heading colour is aliased by other components. These change too:

- <http://127.0.0.1:6007/?path=/story/molecules-basic-content--basic-content>
  (headings 1 to 6)
- <http://127.0.0.1:6007/?path=/story/atoms-table--table> (header and footer
  text)
- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-label--label>

## T4. Change palette values: backgrounds

```
npm run tokens:set -- color.palette.background-light --light "#fbfaf7"
npm run tokens:set -- color.palette.background --light "#ece8df"
npm run tokens:set -- color.palette.background-dark --light "#cfc9bb"
```

Expected for each: `1 value change -> tokens/color.json:` and the old and new
value.

```
npm run -s tokens:served -- "ct-color-background-light=#fbfaf7" "ct-color-background=#ece8df" "ct-color-background-dark=#cfc9bb"
```

Expected: `3 of 3 passed`.

Browser:

- <http://127.0.0.1:6007/?path=/story/templates-page--page> (page background
  `#fbfaf7`)
- <http://127.0.0.1:6007/?path=/story/organisms-banner--banner> (banner
  background `#ece8df`)
- <http://127.0.0.1:6007/?path=/story/organisms-webform--webform> (webform
  background `#ece8df`)
- <http://127.0.0.1:6007/?path=/story/base-colors--colors> (palette swatches)
- <http://127.0.0.1:6007/?path=/story/templates-page--page-dark> (unchanged:
  the dark values were left alone)

## T5. Change component values: form controls

```
npm run tokens:set -- color.component.form-control.background-color --light "#ffffff"
npm run tokens:set -- color.component.form-control.border-color --light "#5a6470"
npm run tokens:set -- color.component.form-control.hover-border-color --light "#1b2a4a"
npm run tokens:set -- color.component.form-control.focus-border-color --light "#0b5cad"
npm run tokens:set -- color.component.form-control.invalid-border-color --light "#b3261e"
```

Expected for the first: `color.component.form-control.background-color light:
{color.palette.background-light} -> #ffffff`. The others follow the same
shape: the alias on the left, the hex on the right.

```
npm run -s tokens:served -- "ct-form-control-background-color=#ffffff" "ct-form-control-border-color=#5a6470" "ct-form-control-hover-border-color=#1b2a4a" "ct-form-control-focus-border-color=#0b5cad" "ct-form-control-invalid-border-color=#b3261e"
```

Expected: `5 of 5 passed`.

Browser. Check the resting border (`#5a6470`), hover the control (`#1b2a4a`),
click into it (`#0b5cad`):

- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-textfield--textfield>
- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-textarea--textarea>
- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-select--select>
- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-input--input>

Invalid border (`#b3261e`):

- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-select--select-invalid>

Hover border on the boxes (`#1b2a4a`):

- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-checkbox--checkbox>
- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-radio--radio>

All controls together:

- <http://127.0.0.1:6007/?path=/story/organisms-webform--webform>
- <http://127.0.0.1:6007/?path=/story/molecules-field--field>

## T6. Change an alias

```
npm run tokens:set -- color.component.label.color --alias color.palette.body
```

Expected:

```
2 value changes -> tokens/color.json:
  - color.component.label.color light: {color.palette.heading} -> {color.palette.body}
  - color.component.label.color dark: {color.palette.heading} -> {color.palette.body}
```

```
npm run -s tokens:served -- "ct-label-color=var(--ct-color-body),var(--ct-color-body)"
```

Expected: `1 of 1 passed`.

Browser, label text is the body colour `#33444a`. Checkbox and radio text
alias the label colour and change with it:

- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-label--label>
- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-checkbox--checkbox>
- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-radio--radio>

## T7. Contrast after the changes

```
npm run tokens:check
```

Expected: the same three dark `FAIL` rows as T1 and
`Contrast: 3 of 20 checks below target.`

## T8. Contrast failure is reported

```
npm run tokens:set -- color.palette.heading --light "#9aa5b1"
npm run tokens:check
```

Expected: a fourth row, `FAIL  light  color.palette.heading`, with a ratio
below the 7:1 target, and `Contrast: 4 of 20 checks below target.`

```
npm run tokens:check -- --strict
```

Expected: the same report and a non-zero exit code.

Put the proposed value back:

```
npm run tokens:set -- color.palette.heading --light "#1b2a4a"
```

## T9. Rejected input

Each command must fail with `Colour write FAILED, nothing written` and leave
`color.json` unchanged.

```
npm run tokens:set -- color.palette.nope --light "#112233"
```

Expected: `color.palette.nope: no such token in color.json`

```
npm run tokens:set -- color.palette.heading --light "#12"
npm run tokens:set -- color.palette.heading --light "#11223344"
```

Expected for both: `is not a hex colour (#rgb or #rrggbb), "transparent" or a
token path`

```
npm run tokens:set -- color.palette.heading --alias color.palette.nope
```

Expected: `aliases unknown token "color.palette.nope"` for light and dark.

```
npm run tokens:set -- color.palette.heading --alias color.component.heading.color
```

Expected: `Alias cycle through "color.component.heading.color"`

Short hex is accepted and expanded:

```
npm run tokens:set -- color.palette.heading --light "#abc" --dry-run
```

Expected: `color.palette.heading light: #1b2a4a -> #aabbcc`

## T10. Add a token

Open `packages/tokens/tokens/color.json`. Below the line for
`color.component.heading.color`, add:

```
    "color.component.heading.subtitle-color": { "$value": "{color.palette.body}" },
```

Save. Terminal 1 prints `Built 503 tokens × 2 modes -> dist`.

```
npm run -s tokens:served -- "ct-heading-subtitle-color=var(--ct-color-body),var(--ct-color-body)"
```

Expected: `1 of 1 passed`. The property is declared for both themes.

```
grep -c "subtitle" packages/tokens/dist/figma/light.tokens.json
```

Expected: `1`. The token is in the Figma import file.

```
npm run tokens:validate
```

Expected failure, because no component Sass uses the new property yet:

```
  --ct-heading-subtitle-color: declared and never used
Validation failed: 0 undeclared var(--ct-*) reference(s), 1 unused custom property.
```

A new token passes validation once component Sass references its custom
property. The variable must also be created in Figma by hand: the Figma import
updates existing variables only.

## T11. Remove a token

Delete the `color.component.heading.subtitle-color` line added in T10 and
save. Terminal 1 prints `Built 502 tokens × 2 modes -> dist`.

```
npm run -s tokens:served -- "ct-heading-subtitle-color=absent"
```

Expected: `1 of 1 passed`.

```
npm run tokens:validate
```

Expected: the passing message from T1.

## T12. Remove a token that other tokens alias

In `packages/tokens/tokens/color.json`, delete the line for
`color.component.focus.outline-color` and save.

Expected in terminal 1: the build stops with `The color token file is
invalid:` and one line for each of the 20 tokens that alias it, for example:

```
  - color.component.chip.focus-outline-color: "$value" aliases unknown token "color.component.focus.outline-color"
```

The stylesheets keep their previous content. Storybook is unchanged.

Undo the deletion and save. Terminal 1 rebuilds with 502 tokens.

## T13. Remove a token that component Sass uses

In `packages/tokens/tokens/color.json`, delete the line for
`color.component.label.required-color` and save.

Expected in terminal 1: `The color mapping file is invalid:` and
`color.component.label.required-color: no such token in the token file`.
The token still has an entry in `color.meta.json`.

In `packages/tokens/tokens/color.meta.json`, delete the
`color.component.label.required-color` line and save. Terminal 1 prints
`Built 501 tokens × 2 modes -> dist`.

```
npm run tokens:validate
```

Expected failure:

```
  ../../packages/sdc/components/01-atoms/label/label.css: --ct-label-required-color
Validation failed: 1 undeclared var(--ct-*) reference(s), 0 unused custom properties.
```

Browser, the required marker loses its red colour:

- <http://127.0.0.1:6007/?path=/story/atoms-form-controls-label--label>
  (turn on the `required` control)

Undo both deletions and save. Terminal 1 rebuilds with 502 tokens.

## T14. Broken file

In `packages/tokens/tokens/color.json`, on the `color.palette.body` line,
change `"#33444a"` to `"33444a"` and save.

Expected in terminal 1:

```
The color token file is invalid:
  - color.palette.body: "light" is "33444a"; expected a six-digit lowercase hex (#rrggbb), "transparent" or an alias
```

On the same line, change the opening `{` to `[` and save.

Expected in terminal 1: `Cannot read ... color.json: Expected ',' or ']'
after array element in JSON` with a line and column.

In both cases the dev build continues to run and Storybook retains the last
good colours. Undo the edits and save. Terminal 1 rebuilds with 502 tokens.

## T15. Full gate

```
npm run tokens
```

This rebuilds tokens, SDC and Twig, refreshes the Figma fixture values, runs
every token check and lists the values changed since the last commit.

Expected on an unmodified tree: every step `ok`, the three known contrast
failures listed as warn-only, and `All gates passed.`

With the proposed colours applied, the list of changed values must match the
table above: 2 heading values, 3 background values, 5 form-control values and
2 label values. Record any step that reports `FAILED` together with its
output. The `Contrast calibration` step pins the three known dark failures, and
the proposed colours leave those three tokens alone.

The full gate was not run against the proposed colours while this suite was
written.

```
git status --short
```

Expected: `packages/tokens/tokens/color.json`, the tokens, SDC and Twig `dist`
files and the Figma fixtures under
`packages/tokens/tests/fixtures/figma-export/`.

## T16. Visual regression

A value change alters rendering. Before it merges it needs designer sign-off
and a visual regression run. On a pull request, read the visual regression
comment for the diff count and report link: the check status alone can pass
with diffs present.

Locally:

```
npm run diff
```

## Reset

This discards every uncommitted change to the token files and the generated
files. Commit or stash anything you want to keep first.

```
git restore packages/tokens/tokens packages/tokens/dist packages/tokens/tests/fixtures packages/sdc/dist packages/twig/dist
git status --short packages/tokens packages/sdc/dist packages/twig/dist
```

Expected: no output from the second command. With `npm run dev` running,
terminal 1 rebuilds and Storybook returns to the committed colours.
