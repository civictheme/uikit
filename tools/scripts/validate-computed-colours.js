/**
 * @file
 * Checks that the browser resolves every colour custom property to the value
 * the token build resolved.
 *
 * The build follows each token's alias chain and saves the result in
 * packages/tokens/dist/resolved.{light,dark}.json. The browser follows the
 * same chain through var() references in the shipped stylesheet. This script
 * loads the stylesheet of each package in a browser, reads every palette and
 * component custom property inside .ct-theme-light and .ct-theme-dark, and
 * fails on any difference.
 *
 * Usage: node tools/scripts/validate-computed-colours.js
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';
import { cssNameFor } from '../../packages/tokens/build/emit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const STYLESHEETS = [
  'packages/tokens/dist/css/variables.css',
  'packages/sdc/dist/civictheme.variables.css',
  'packages/twig/dist/civictheme.variables.css',
];
const MODES = ['light', 'dark'];

const expected = {};
MODES.forEach((mode) => {
  const resolved = JSON.parse(fs.readFileSync(path.join(ROOT, `packages/tokens/dist/resolved.${mode}.json`), 'utf8'));
  expected[mode] = Object.entries(resolved)
    .filter(([tokenPath]) => /^color\.(palette|component)\./.test(tokenPath))
    .map(([tokenPath, value]) => ({ tokenPath, name: cssNameFor(tokenPath), value }));
});

const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
const failures = [];
let checked = 0;

for (const stylesheet of STYLESHEETS) {
  const css = fs.readFileSync(path.join(ROOT, stylesheet), 'utf8');
  await page.setContent(`<!DOCTYPE html><html><head><style>${css}</style></head><body>${MODES.map((mode) => `<div class="ct-theme-${mode}" id="${mode}"><span></span></div>`).join('')}</body></html>`, { waitUntil: 'load' });
  for (const mode of MODES) {
    // Both sides pass through the browser's colour serialiser, so "#fff",
    // "#ffffff" and "rgb(255, 255, 255)" compare equal.
    const results = await page.evaluate((id, tokens) => {
      const probe = document.querySelector(`#${id} span`);
      const read = (value) => {
        probe.style.color = '';
        probe.style.color = value;
        return probe.style.color ? getComputedStyle(probe).color : null;
      };
      const declared = (name) => getComputedStyle(probe).getPropertyValue(name).trim() !== '';
      return tokens.map((token) => ({ ...token, actual: declared(token.name) ? read(`var(${token.name})`) : null, wanted: read(token.value) }));
    }, mode, expected[mode]);
    results.forEach((result) => {
      checked += 1;
      const declared = result.actual !== null && result.wanted !== null;
      if (!declared || result.actual !== result.wanted) {
        failures.push(`${stylesheet}, ${mode}: ${result.name} is ${result.actual ?? 'not declared'}, expected ${result.value} (${result.tokenPath})`);
      }
    });
  }
}
await browser.close();

if (failures.length) {
  console.error(`${failures.length} custom properties differ from the resolved token values:`);
  failures.slice(0, 40).forEach((failure) => console.error(`  ${failure}`));
  if (failures.length > 40) console.error(`  and ${failures.length - 40} more.`);
  process.exit(1);
}
console.log(`Computed colours match the resolved token values: ${checked} checks across ${STYLESHEETS.length} stylesheets and ${MODES.length} modes.`);
