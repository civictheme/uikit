# Developer colour workflow — implementation plan

> **Superseded 2027-01-02.** The token source is now `tokens/color.json` with `tokens/color.meta.json`, and the commands are `civictheme-tokens` and the root `tokens:*` scripts. Recipes and `apply` are removed. The current workflow is in [`packages/tokens/README.md`](../packages/tokens/README.md). This plan stays as a record.

Plan 2026-11-30. Workstream P7 of the 2.x plan (`civictheme/planning`, `uikit/02-uikit-2x-planned-changes.md` §8). Committed with the implementation.

## Goal

A UIKit developer changes a shipped colour without writing a DTCG colour object by hand and without a Figma round trip to get the tests passing:

```
npm run colours:set -- color.palette.heading --light "#1a2b3c" --dark "#f0f4f8"
npm run colours:set -- color.component.label.color --alias color.palette.body
npm run colours
```

The token JSON stays canonical and DTCG-format. Client sub-themes are out of scope: they already use recipes with plain hex.

## Pieces

### 1. `colours:set` — `packages/tokens/build/colours-set.mjs`

```
node build/colours-set.mjs <token.path> [--light <value>] [--dark <value>] [--both <value>] [--alias <token.path>] [--dry-run]
```

- `<value>` is a hex (`#rgb`, `#rrggbb`, `#rrggbbaa`), `transparent`, or an alias (`color.palette.body` or `{color.palette.body}`).
- `--alias X` is shorthand for `--both {X}`.
- Mode semantics match the ingest merge rules:
  - `--light` only: light changes, dark retains its current effective value (an explicit dark entry is added if dark was implicit).
  - `--dark` only: creates the explicit dark entry.
  - `--both`: both modes; an existing explicit dark entry stays explicit, none is added.
- Preserves `$description` and every non-modes `$extensions` entry; the modes extension stays first.
- Fails, writing nothing, on: unknown token path, malformed value, unknown alias target, alias cycle.
- Prints each change as `path mode: old -> new`.

Shared write logic moves out of `figma-ingest.mjs` into `build/token-write.mjs` (`colourFromBytes`, `applyModeValues`, `sameValue`, `describeValue`) so ingest and set cannot diverge. Ingest behaviour must stay byte-identical — its automated tests must pass unchanged.

### 2. `apply` — `packages/colour-picker/cli.mjs`

```
node packages/colour-picker/cli.mjs apply --recipe recipe.json [--dry-run]
```

Saves a recipe's `overrides` and `generated` values into `packages/tokens/tokens/*.json` through the same writer. Lives in the plugin because the dependency direction is plugin → tokens (the isolation guard forbids the reverse).

- Refuses when `@civictheme/tokens` resolves inside `node_modules` (an agency install): shipped defaults are only writable in the UIKit repo.
- Refuses recipes with `additions`: new tokens need a source file, Figma names and SCSS — not a value write.
- **Reverses the recorded "no apply/write-back" decision** (`docs/colour-picker-plan.md`, CLI spec). The write lands as a PR diff, so review and designer sign-off are unchanged.

### 3. Fixture refresh — `packages/tokens/tests/refresh-figma-fixtures.mjs`

```
npm run colours:fixtures -w packages/tokens
```

Updates `$value` in the committed Figma export fixtures from the current token source, keeping everything else the export carried (`com.figma.variableId`, scopes, codeSyntax, float32 formatting of untouched values, file formatting).

- Values only. If the variable set, scopes or codeSyntax differ, it fails and asks for a new Figma export — structure must come from Figma.
- **Weakens the Figma tests on code-only PRs**: fixtures still prove the dist files match an export's structure, but no longer that Figma accepted the new values. A true re-export becomes an occasional check.

### 4. `colours` — `tools/scripts/colours.js`

```
npm run colours
```

Runs, in order, never stopping at the first failure: tokens dist → fixture refresh → sdc + twig dist → the three tokens tests individually → `npm run validate` → contrast check (warn-only) → colour-picker tests. Prints a pass/fail table and the changed token lines; exits non-zero if any automated test failed.

## Order

1 → 4 → 3 → 2. Pieces 1 and 4 need no decision.

## Automated tests

- `packages/tokens/tests/validate-colours-set.mjs`: hex/alias/transparent/alpha values, the three mode semantics, extension preservation, byte-identical no-op, every failure case changes nothing.
- `validate-figma-ingest` and `validate-figma-emit` unchanged and passing (they cover the refactor).
- Fixture refresh: no-op on a clean tree (byte-identical fixtures); after a `set`, both Figma tests pass.
- `apply`: covered in `packages/colour-picker/tests/validate-cli.mjs` against a temp copy of the token sources.

## Status

Implemented 2026-11-30 on `feature/2x-colour-developer-workflow`. All four pieces built; `npm run colours` passes on the clean tree and passed end to end on a trial change (`color.palette.heading` light), which was reverted. Root scripts: `colours`, `colours:set`, `colours:apply`. `apply` also takes `--out <dir>` to write the token files elsewhere (used by its test).

## Known follow-up

The colour-picker tests pin stock values (the three known dark contrast failures, the stock generation round-trip). A deliberate default change will fail them until those expectations are updated — correct, but `colours` should name it clearly.
