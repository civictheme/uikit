# @civictheme/colour-picker

The colour picker user interface. **It does not run in this release.**

The picker edited version 1 recipes: a file of brand colours and overrides
applied on top of the shipped tokens. Recipes are removed. A theme now
carries its own `tokens/color.json` and builds it with `civictheme-tokens`
(see [`packages/tokens`](../tokens/README.md)), and the picker has yet to be
rebuilt to edit that file.

## What is here

- `ui/`: the source of the picker interface, kept for the rebuild. It is
  mounted nowhere: the Storybook stories and the `serve` command that loaded
  it are removed.
- `skills/colour-picker/SKILL.md`: the workflow skill for AI agents, updated
  for the token file workflow.
- `tests/validate-isolation.mjs`: checks that no other package imports this
  one.

## Where the commands went

| Before | Now |
|---|---|
| `colour-picker check` | `civictheme-tokens check` |
| `colour-picker generate` | `civictheme-tokens generate` |
| `colour-picker emit` | `civictheme-tokens build` |
| `colour-picker apply`, recipes | Removed: edit `tokens/color.json`, or `civictheme-tokens set` |
| `targets.json`, `generation.json` | The `contrast` and `generate` entries of `tokens/color.meta.json` |
| `vendor/leonardo.mjs` | `packages/tokens/vendor/` |
