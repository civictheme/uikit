/**
 * The shell knows nothing about CivicTheme packages: no file under src/
 * may import anything but its own relative modules.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const IMPORT = /(?:import|export)\s[^'"]*from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

const hits = [];
fs.readdirSync(SRC_DIR).filter((file) => file.endsWith('.mjs')).forEach((file) => {
  const source = fs.readFileSync(path.join(SRC_DIR, file), 'utf-8');
  [...source.matchAll(IMPORT)].forEach((match) => {
    const specifier = match[1] ?? match[2];
    if (!specifier.startsWith('./')) hits.push(`${file}: ${specifier}`);
  });
});

if (hits.length) {
  console.error(`Shell isolation FAILED: non-relative imports in packages/devtools/src (${hits.length}):`);
  hits.forEach((hit) => console.error(`  - ${hit}`));
  process.exit(1);
}
console.log('Shell isolation passed: packages/devtools/src imports only its own modules.');
