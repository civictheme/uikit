/**
 * The validate command: checks compiled CSS against the custom properties
 * it may use.
 *
 *   validate --variables <file> --css <file or dir> [--css ...] [--unused]
 *     [--allow-unused <property> ...]
 *
 * Undeclared: every `var(--ct-*)` reference in the CSS is declared, either
 * in a variables file or as a custom property in any scanned stylesheet. A
 * component that reads a property nobody declares falls back to an initial
 * or inherited value without failing the build; this catches it.
 *
 * Unused (with --unused): every custom property a variables file declares is
 * referenced somewhere. `--allow-unused <property>` (repeatable) states a
 * property that ships for themes and that no component reads.
 */
import fs from 'fs';
import path from 'path';

const DECLARATION = /(--ct-[a-z0-9-]+)\s*:/g;
const ANY_DECLARATION = /(--[\w-]+)\s*:/g;
const REFERENCE = /var\(\s*(--ct-[a-z0-9-]+)\s*[),]/g;
const ANY_REFERENCE = /var\(\s*(--[\w-]+)/g;

function cssFilesIn(target) {
  if (!fs.existsSync(target)) throw new Error(`No such file or directory: ${target}`);
  if (fs.statSync(target).isFile()) return [target];
  return fs.readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(target, entry.name);
    if (entry.isDirectory()) return cssFilesIn(entryPath);
    return entry.name.endsWith('.css') ? [entryPath] : [];
  });
}

const matches = (text, pattern) => new Set([...text.matchAll(pattern)].map((match) => match[1]));

/**
 * Returns `{ undeclared, unused, fileCount }`: `undeclared` lists
 * `{ file, names }` per stylesheet, `unused` the declared and unreferenced
 * property names (empty unless `unused` is set).
 */
export function validateCss({
  variables, css, unused = false, allowUnused = [],
}) {
  const variableTexts = variables.map((file) => fs.readFileSync(file, 'utf-8'));
  const files = css.flatMap(cssFilesIn);
  const texts = files.map((file) => fs.readFileSync(file, 'utf-8'));

  const declared = new Set();
  [...variableTexts, ...texts].forEach((text) => matches(text, DECLARATION).forEach((name) => declared.add(name)));
  const undeclared = [];
  files.forEach((file, index) => {
    const names = [...matches(texts[index], REFERENCE)].filter((name) => !declared.has(name));
    if (names.length) undeclared.push({ file, names });
  });

  const unusedNames = [];
  if (unused) {
    const referenced = new Set();
    [...variableTexts, ...texts].forEach((text) => matches(text, ANY_REFERENCE).forEach((name) => referenced.add(name)));
    variableTexts.forEach((text) => matches(text, ANY_DECLARATION).forEach((name) => {
      if (!referenced.has(name) && !allowUnused.includes(name)) unusedNames.push(name);
    }));
  }
  return { undeclared, unused: [...new Set(unusedNames)].sort(), fileCount: files.length };
}

/** Runs the command with the given arguments; returns the exit code. */
export function runValidate(args) {
  const valuesOf = (flag) => args.flatMap((arg, index) => (arg === flag && args[index + 1] ? [path.resolve(args[index + 1])] : []));
  const variables = valuesOf('--variables');
  const css = valuesOf('--css');
  if (!variables.length || !css.length) {
    console.error('Usage: validate --variables <file> --css <file or dir> [--css ...] [--unused] [--allow-unused <property> ...]');
    return 2;
  }
  const allowUnused = args.flatMap((arg, index) => (arg === '--allow-unused' && args[index + 1] ? [args[index + 1]] : []));
  try {
    const result = validateCss({
      variables, css, unused: args.includes('--unused'), allowUnused,
    });
    result.undeclared.forEach(({ file, names }) => console.error(`  ${path.relative(process.cwd(), file)}: ${names.join(', ')}`));
    result.unused.forEach((name) => console.error(`  ${name}: declared and never used`));
    const undeclaredCount = result.undeclared.reduce((total, { names }) => total + names.length, 0);
    if (undeclaredCount || result.unused.length) {
      console.error(`Validation failed: ${undeclaredCount} undeclared var(--ct-*) reference(s), ${result.unused.length} unused custom propert${result.unused.length === 1 ? 'y' : 'ies'}.`);
      return 1;
    }
    console.log(`Every var(--ct-*) reference in ${result.fileCount} stylesheets is declared${args.includes('--unused') ? ', and every declared custom property is used' : ''}.`);
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}
