/**
 * @civictheme/tokens build.
 *
 * Reads tokens/color.json and tokens/color.meta.json and generates, per mode:
 *   dist/figma/<mode>.tokens.json  Figma native "Import mode" file
 *   dist/resolved.<mode>.json      flat token-path -> hex map
 * and combined:
 *   dist/css/variables.css         theme-scoped custom properties
 *   dist/figma/name-map.json       token path -> Figma name
 *   dist/color.tokens.json         Design Tokens Format Module 2025.10 file
 *   dist/color.resolver.json       Resolver Module 2025.10 document
 *
 * The Figma files carry every token, in the shape of Figma's Export mode.
 * Figma's import matches variables by name and updates their values; it does
 * not create a variable that is absent from the file.
 */
import fs from 'fs';
import path from 'path';
import { PACKAGE_DIR, TOKENS_DIR } from './lib.mjs';
import { resolveTree } from './model.mjs';
import { loadSource } from './source.mjs';
import { figmaDoc, cssDocument, nameMapFor } from './emit.mjs';
import { dtcgTokens, dtcgResolver } from './dtcg.mjs';

/**
 * Every generated file for a token directory, as `{ relativePath: text }`.
 */
export function buildOutputs(tokensDir) {
  const { tree, lookups } = loadSource(tokensDir);
  const resolved = resolveTree(tree);
  const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
  const outputs = {};
  Object.keys(resolved).forEach((mode) => {
    outputs[`figma/${mode}.tokens.json`] = json(figmaDoc(tree, mode, lookups));
    outputs[`resolved.${mode}.json`] = json(resolved[mode]);
  });
  outputs['css/variables.css'] = cssDocument(tree, resolved, lookups);
  outputs['figma/name-map.json'] = json(nameMapFor(tree, lookups));
  outputs['color.tokens.json'] = json(dtcgTokens(tree));
  outputs['color.resolver.json'] = json(dtcgResolver(tree, { tokensFile: 'color.tokens.json' }));
  return { outputs, resolved };
}

/** Writes every generated file under `outDir`. */
export function build({ tokensDir = TOKENS_DIR, outDir = path.join(PACKAGE_DIR, 'dist') } = {}) {
  const { outputs, resolved } = buildOutputs(tokensDir);
  Object.entries(outputs).forEach(([file, text]) => {
    const target = path.join(outDir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  });
  const modes = Object.keys(resolved);
  return { tokenCount: Object.keys(resolved[modes[0]]).length, modes, outDir };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(PACKAGE_DIR, 'build', 'build.mjs');
if (isCli) {
  const result = build();
  console.log(`Built ${result.tokenCount} tokens × ${result.modes.length} modes -> ${path.relative(process.cwd(), result.outDir)}`);
}
