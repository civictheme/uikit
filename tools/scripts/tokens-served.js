/**
 * npm run tokens:served — checks the custom property values a running
 * Storybook serves and prints PASS or FAIL for each.
 *
 *   npm run tokens:served -- "ct-color-heading=#1b2a4a,#f4f7fb"
 *   npm run tokens:served -- "ct-label-color=var(--ct-color-body)"
 *   npm run tokens:served -- "ct-heading-subtitle-color=absent"
 *
 * Each argument is `<property>=<value>[,<value>]`. The values are compared, in
 * order, with the property's declarations in the stylesheet: the light theme
 * first, then the dark theme. One value checks the light theme only. `absent`
 * expects the property to be undeclared.
 *
 * Options:
 *   --twig         check the Twig Storybook (port 6006)
 *   --port <n>     check a Storybook on another port
 *
 * The exit code is 1 when a check fails or Storybook cannot be reached.
 */
const TARGETS = {
  sdc: { port: 6007, file: 'dist/civictheme.variables.css' },
  twig: { port: 6006, file: 'dist/civictheme.storybook.css' },
};

const args = process.argv.slice(2);
const target = args.includes('--twig') ? TARGETS.twig : TARGETS.sdc;
const portIndex = args.indexOf('--port');
const port = portIndex === -1 ? target.port : args[portIndex + 1];
const checks = args.filter((arg, index) => arg.includes('=') && (portIndex === -1 || index !== portIndex + 1));

if (!checks.length) {
  console.error('Usage: npm run tokens:served -- "<property>=<value>[,<value>]" [--twig] [--port <n>]');
  process.exit(2);
}

const url = `http://127.0.0.1:${port}/${target.file}`;

/** The values a custom property is declared with, in stylesheet order. */
function declared(css, property) {
  const pattern = new RegExp(`(?<![\\w-])${property}:\\s*([^;}]+)`, 'g');
  return [...css.matchAll(pattern)].map((match) => match[1].trim().toLowerCase());
}

let css;
try {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  css = await response.text();
} catch (error) {
  console.error(`FAIL  cannot read ${url} (${error.cause?.code ?? error.message}). Is Storybook running?`);
  process.exit(1);
}

let failed = 0;
checks.forEach((check) => {
  const separator = check.indexOf('=');
  const property = `--${check.slice(0, separator).replace(/^--/, '')}`;
  const expected = check.slice(separator + 1).split(',').map((value) => value.trim().toLowerCase());
  const served = declared(css, property);
  const pass = expected[0] === 'absent'
    ? served.length === 0
    : expected.every((value, index) => served[index] === value);
  if (pass) {
    console.log(`PASS  ${property}: ${expected.join(', ')}`);
    return;
  }
  failed += 1;
  console.log(`FAIL  ${property}: expected ${expected.join(', ')}; served ${served.length ? served.join(', ') : 'no declaration'}`);
});

console.log(`\n${checks.length - failed} of ${checks.length} passed (${url})`);
process.exit(failed ? 1 : 0);
