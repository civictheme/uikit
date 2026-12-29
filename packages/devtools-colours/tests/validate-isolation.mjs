/**
 * UIKit packages never grow an edge to the dev toolbar. The one allowed
 * reference is the opt-in mounting in the sdc Storybook preview config,
 * which loads the packages lazily behind a toolbar toggle.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const PACKAGES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GUARDED = ['tokens', 'sdc', 'twig', 'colour-picker'];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'storybook-static', 'vendor', '.git']);
const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.json', '.scss', '.css', '.twig', '.yml', '.yaml', '.html']);
const PATTERN = /@civictheme\/devtools/;
const ALLOWED = new Set(['sdc/.storybook/preview.js']);

const hits = [];
const walk = (dir) => {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(full);
      return;
    }
    if (!TEXT_EXTENSIONS.has(path.extname(entry.name))) return;
    if (ALLOWED.has(path.relative(PACKAGES_DIR, full))) return;
    fs.readFileSync(full, 'utf-8').split('\n').forEach((line, index) => {
      if (PATTERN.test(line)) hits.push(`${path.relative(PACKAGES_DIR, full)}:${index + 1}: ${line.trim().slice(0, 120)}`);
    });
  });
};
GUARDED.forEach((pkg) => walk(path.join(PACKAGES_DIR, pkg)));

if (hits.length) {
  console.error(`Isolation guard FAILED: UIKit packages reference the dev toolbar (${hits.length} hits):`);
  hits.forEach((hit) => console.error(`  - ${hit}`));
  process.exit(1);
}
console.log(`Isolation guard passed: no dev toolbar reference in packages/{${GUARDED.join(',')}} beyond the sdc Storybook preview config.`);
