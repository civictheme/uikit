# @civictheme/devtools-colours

The Colours app of the CivicTheme dev toolbar: select an element on a page,
see the colour tokens behind it, and try new values in the browser.
**It does not run in this release.**

The app stored its edits as a version 1 recipe and exported that recipe for
the colour picker commands. Recipes are removed: a theme now carries its own
`tokens/color.json` and builds it with `civictheme-tokens` (see
[`packages/tokens`](../tokens/README.md)). The app has yet to be rebuilt to
read and save that file.

## What is here

- `src/`: the source of the app, kept for the rebuild. Storybook no longer
  loads it. `src/state.mjs`, `src/data.mjs` and `src/panel.mjs` still refer
  to the removed recipe engine.
- `tests/validate-match.mjs` and `tests/validate-usage.mjs`: tests of the
  element-to-token matching and the token usage index, which have no
  dependency on recipes and still pass.
- `tests/validate-isolation.mjs`: checks that no other package imports this
  one.

## Changing a colour until the rebuild

```
npm run tokens:set -- color.palette.heading --light "#1a2b3c"
npm run tokens
```

**Status:** private and unpublished.
