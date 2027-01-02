/**
 * Token workflow acceptance gate: the automated form of
 * docs/REGRESSION-TEST-SUITE.md.
 *
 * Every case runs the civictheme-tokens command on a temp copy of the token
 * files, so the repository's own files stay as they are.
 *
 * 1. Values: new heading, background and form-control colours and a new label
 *    alias reach the stylesheet, and the contrast check reports no failure
 *    the starting values did not have.
 * 2. Contrast: a low-contrast heading is reported, and --strict exits 1.
 * 3. Add: a new token reaches the stylesheet and the Figma file, and validate
 *    reports it as unused until component CSS references it.
 * 4. Remove: the token leaves the stylesheet and validate passes again.
 * 5. Remove an aliased token: the build fails and names the alias.
 * 6. Remove a token component CSS uses: the build fails while the meta file
 *    still lists it; with the meta entry gone, validate reports the
 *    undeclared reference.
 * 7. Broken file: a malformed value and malformed JSON each fail the build.
 *
 * Exits non-zero on any failure.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const PACKAGE = path.resolve(import.meta.dirname, '..');
const SDC = path.resolve(PACKAGE, '..', 'sdc');
const CLI = path.join(PACKAGE, 'bin', 'civictheme-tokens.mjs');

const failures = [];
const expect = (label, condition, detail = '') => {
  if (!condition) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-tokens-workflow-'));
const sourceFile = path.join(work, 'tokens', 'color.json');
const metaFile = path.join(work, 'tokens', 'color.meta.json');
const cssFile = path.join(work, 'dist', 'css', 'variables.css');
const combinedFile = path.join(work, 'combined.css');
fs.cpSync(path.join(PACKAGE, 'tokens'), path.join(work, 'tokens'), { recursive: true });

const cli = (...args) => {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd: work, encoding: 'utf-8' });
  return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
};
const build = () => cli('build', '--out', 'dist');
const set = (...args) => cli('set', ...args);
const first = (output) => output.trim().split('\n').slice(0, 3).join(' ');

/** The values a custom property is declared with: light, then dark. */
const declared = (property) => {
  const pattern = new RegExp(`(?<![\\w-])${property}:\\s*([^;}]+)`, 'g');
  return [...fs.readFileSync(cssFile, 'utf-8').matchAll(pattern)].map((match) => match[1].trim());
};
const failing = () => JSON.parse(cli('check', '--json').output).rows
  .filter((row) => !row.pass)
  .map((row) => `${row.mode} ${row.tokenPath}`);

const edit = (file, change) => fs.writeFileSync(file, change(fs.readFileSync(file, 'utf-8')), 'utf-8');
const removeLine = (file, tokenPath) => edit(file, (text) => {
  const lines = text.split('\n');
  const kept = lines.filter((line) => !line.includes(`"${tokenPath}":`));
  expect(`precondition: ${tokenPath} is one line of ${path.basename(file)}`, kept.length === lines.length - 1);
  return kept.join('\n');
});

// The sdc variables stylesheet is the tokens stylesheet followed by the Sass
// properties. Pairing the Sass part with a temp tokens stylesheet gives
// validate the file the sdc build would write for the temp token files.
const tokensCss = fs.readFileSync(path.join(PACKAGE, 'dist', 'css', 'variables.css'), 'utf-8');
const sdcCss = fs.readFileSync(path.join(SDC, 'dist', 'civictheme.variables.css'), 'utf-8');
expect('precondition: the sdc variables stylesheet starts with the tokens stylesheet', sdcCss.startsWith(tokensCss));
const sassCss = sdcCss.slice(tokensCss.length);
// The brand properties ship for themes; no UI Kit component reads them.
const BRAND_PROPERTIES = ['--ct-color-brand1', '--ct-color-brand2', '--ct-color-brand3'];
const validate = () => {
  fs.writeFileSync(combinedFile, fs.readFileSync(cssFile, 'utf-8') + sassCss, 'utf-8');
  return cli('validate', '--variables', combinedFile, '--css', path.join(SDC, 'components'), '--css', path.join(SDC, 'dist', 'civictheme.base.css'), '--unused', ...BRAND_PROPERTIES.flatMap((name) => ['--allow-unused', name]));
};

// --- Baseline.
expect('baseline: build', build().status === 0);
expect('baseline: validate passes', validate().status === 0, first(validate().output));
const baselineFailing = failing();
const saved = { source: fs.readFileSync(sourceFile, 'utf-8'), meta: fs.readFileSync(metaFile, 'utf-8') };
const restore = () => {
  fs.writeFileSync(sourceFile, saved.source, 'utf-8');
  fs.writeFileSync(metaFile, saved.meta, 'utf-8');
};

// --- 1. Values.
{
  const dryRun = set('color.palette.heading', '--light', '#1b2a4a', '--dry-run');
  expect('dry run: exits 0', dryRun.status === 0, first(dryRun.output));
  expect('dry run: writes nothing', fs.readFileSync(sourceFile, 'utf-8') === saved.source);

  const edits = [
    ['color.palette.heading', '--light', '#1b2a4a', '--dark', '#f4f7fb'],
    ['color.palette.background-light', '--light', '#fbfaf7'],
    ['color.palette.background', '--light', '#ece8df'],
    ['color.palette.background-dark', '--light', '#cfc9bb'],
    ['color.component.form-control.background-color', '--light', '#ffffff'],
    ['color.component.form-control.border-color', '--light', '#5a6470'],
    ['color.component.form-control.hover-border-color', '--light', '#1b2a4a'],
    ['color.component.form-control.focus-border-color', '--light', '#0b5cad'],
    ['color.component.form-control.invalid-border-color', '--light', '#b3261e'],
    ['color.component.label.color', '--alias', 'color.palette.body'],
  ];
  edits.forEach((args) => {
    const result = set(...args);
    expect(`set ${args[0]}`, result.status === 0, first(result.output));
  });
  expect('values: build', build().status === 0);

  const served = {
    '--ct-color-heading': ['#1b2a4a', '#f4f7fb'],
    '--ct-color-background-light': ['#fbfaf7'],
    '--ct-color-background': ['#ece8df'],
    '--ct-color-background-dark': ['#cfc9bb'],
    '--ct-form-control-background-color': ['#ffffff'],
    '--ct-form-control-border-color': ['#5a6470'],
    '--ct-form-control-hover-border-color': ['#1b2a4a'],
    '--ct-form-control-focus-border-color': ['#0b5cad'],
    '--ct-form-control-invalid-border-color': ['#b3261e'],
    '--ct-label-color': ['var(--ct-color-body)', 'var(--ct-color-body)'],
  };
  Object.entries(served).forEach(([property, values]) => {
    const found = declared(property);
    expect(`values: ${property}`, values.every((value, index) => found[index] === value), `wanted ${values.join(', ')}, got ${found.join(', ')}`);
  });

  const added = failing().filter((row) => !baselineFailing.includes(row));
  expect('values: no new contrast failure', added.length === 0, added.join(' | '));
  expect('values: validate passes', validate().status === 0, first(validate().output));
}

// --- 2. Contrast.
{
  expect('contrast: set a low-contrast heading', set('color.palette.heading', '--light', '#9aa5b1').status === 0);
  expect('contrast: the heading is reported', failing().includes('light color.palette.heading'), failing().join(' | '));
  expect('contrast: --strict exits 1', cli('check', '--strict').status === 1);
  expect('contrast: the default run exits 0', cli('check').status === 0);
}
restore();

// --- 3. Add a token.
{
  edit(sourceFile, (text) => text.replace(
    /^(\s*)"color\.component\.heading\.color": .*$/m,
    (line, indent) => `${line}\n${indent}"color.component.heading.subtitle-color": { "$value": "{color.palette.body}" },`,
  ));
  expect('precondition: the new token line was inserted', fs.readFileSync(sourceFile, 'utf-8').includes('heading.subtitle-color'));
  const result = build();
  expect('add: build', result.status === 0, first(result.output));
  expect('add: declared for both modes', declared('--ct-heading-subtitle-color').join() === 'var(--ct-color-body),var(--ct-color-body)', declared('--ct-heading-subtitle-color').join());
  expect('add: in the Figma light file', /subtitle/i.test(fs.readFileSync(path.join(work, 'dist', 'figma', 'light.tokens.json'), 'utf-8')));
  const validation = validate();
  expect('add: validate fails while nothing uses it', validation.status === 1);
  expect('add: validate names the unused property', validation.output.includes('--ct-heading-subtitle-color: declared and never used'), first(validation.output));
}

// --- 4. Remove it.
{
  removeLine(sourceFile, 'color.component.heading.subtitle-color');
  expect('remove: build', build().status === 0);
  expect('remove: gone from the stylesheet', declared('--ct-heading-subtitle-color').length === 0);
  expect('remove: validate passes', validate().status === 0, first(validate().output));
}
restore();

// --- 5. Remove a token other tokens alias.
{
  const before = fs.readFileSync(cssFile, 'utf-8');
  removeLine(sourceFile, 'color.component.focus.outline-color');
  const result = build();
  expect('remove aliased: build fails', result.status === 1);
  expect('remove aliased: names the alias', result.output.includes('aliases unknown token "color.component.focus.outline-color"'), first(result.output));
  expect('remove aliased: the stylesheet is unchanged', fs.readFileSync(cssFile, 'utf-8') === before);
}
restore();

// --- 6. Remove a token component CSS uses.
{
  removeLine(sourceFile, 'color.component.label.required-color');
  const withMeta = build();
  expect('remove used: build fails while the meta file lists it', withMeta.status === 1);
  expect('remove used: names the meta entry', withMeta.output.includes('color.component.label.required-color: no such token in the token file'), first(withMeta.output));

  removeLine(metaFile, 'color.component.label.required-color');
  const result = build();
  expect('remove used: build passes with the meta entry gone', result.status === 0, first(result.output));
  const validation = validate();
  expect('remove used: validate fails', validation.status === 1);
  expect('remove used: validate names the undeclared reference', /label\.css: .*--ct-label-required-color/.test(validation.output) && validation.output.includes('1 undeclared'), first(validation.output));
}
restore();

// --- 7. Broken file.
{
  const body = JSON.parse(saved.source).tokens['color.palette.body'].light;
  edit(sourceFile, (text) => text.replace(`"light": "${body}"`, `"light": "${body.slice(1)}"`));
  const badValue = build();
  expect('broken: a hex with no # fails', badValue.status === 1 && badValue.output.includes('expected a six-digit lowercase hex'), first(badValue.output));
  restore();

  edit(sourceFile, (text) => text.replace('"color.palette.body": {', '"color.palette.body": ['));
  const badJson = build();
  expect('broken: malformed JSON fails', badJson.status === 1 && badJson.output.includes('Cannot read'), first(badJson.output));
}

fs.rmSync(work, { recursive: true, force: true });

if (failures.length) {
  console.error(`Token workflow validation FAILED (${failures.length} problems):`);
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log('Token workflow validation passed: value and alias changes reach the stylesheet with no new contrast failure; a low-contrast value is reported; an added token is emitted and flagged as unused; a removed token leaves the stylesheet; removing an aliased or used token fails the build or validate; a broken token file fails the build.');
