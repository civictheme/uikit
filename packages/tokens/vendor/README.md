# Vendored Leonardo bundle

`leonardo.mjs` is the committed, pinned bundle of
[`@adobe/leonardo-contrast-colors`](https://github.com/adobe/leonardo)
(Apache-2.0) and its dependencies, built by `vendor/build.mjs` (esbuild,
ESM, unminified so diffs stay reviewable). It is the only third-party code
in the tokens command, and `build/generate.mjs` loads it on the first
`generate` run.

The npm package itself is a devDependency, needed to rebuild the bundle. A
project that runs `civictheme-tokens generate` needs no install of it.

## Why vendored

- **Pinned**: the version comes from the exact devDependency pin. There is
  no version range, no CDN and no install-time resolution in consumers.
- **Committed**: the bundle is source-controlled, so any change to the
  third-party bytes is a visible diff in review, and consumers get exactly
  the reviewed bytes.
- **Standalone**: `tests/validate-standalone.mjs` runs the command from a
  copy with no `node_modules`, which the bundle makes possible.

## Refreshing

1. Bump the `@adobe/leonardo-contrast-colors` devDependency pin.
2. `npm install` at the repo root.
3. `npm run vendor-leonardo` in this package.
4. Review the `leonardo.mjs` diff and run `npm test`. Update the expected
   values in `tests/validate-generate.mjs` only if solves changed.
