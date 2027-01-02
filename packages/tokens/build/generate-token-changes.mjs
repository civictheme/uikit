/**
 * Generates the token change file from the decided mapping CSV.
 *
 *   node packages/tokens/build/generate-token-changes.mjs \
 *     --csv <mapping.csv> --out <token-changes.json>
 *
 * The CSV lists one row per decided token with its current and decided name
 * and alias. This script turns the rows into staged operations, then proves
 * the result on a copy of the token sources held in memory:
 *  - the CSV's "current" columns match the committed sources;
 *  - applying every stage in order produces exactly the decided set;
 *  - the resolved colours that move at each stage are recorded in the file;
 *  - a second run of every stage applies nothing.
 * The token sources on disk are left as they are.
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { mergeTrees, resolveTree } from './model.mjs';
import { isDtcgSourceFile } from './lib.mjs';
import { TOKENS_DIR, sourceFileNames, walkTokens } from './token-write.mjs';
import { STAGES, TokenSources, applyStage, renameMapOf } from './token-changes.mjs';

const STAGE_TITLES = {
  1: 'Status surface palette slots and the transparent constant',
  2: 'Family bases and re-points',
  3: 'Renames and moves',
  '4a': 'New tokens that resolve to the values in use today',
  '4b': 'Page and paragraph text colour',
  '4c': 'Card text colour',
  '4d': 'Text colour on banner, campaign, promo, slider, next step and header',
  5: 'Select invalid background in dark mode',
  '5b': 'Mobile navigation pressed item colour, from the designer review',
};

// Row counts by change, as decided.
const EXPECTED_ROWS = {
  unchanged: 209,
  're-point': 141,
  rename: 49,
  'rename + re-point': 5,
  move: 2,
  'move + re-point': 3,
  new: 45,
  'new (virtual base)': 22,
  'new (palette)': 4,
  'new (constant)': 1,
  'composition-only': 8,
};

const EXPECTED_TOKENS = { brand: 3, palette: 22, special: 1, component: 476 };

// New tokens that add a CSS rule, by the stage that adds it. Every other new
// token is stage 4a.
const NEW_TOKEN_STAGES = {
  'color.component.page.color': '4b',
  'color.component.paragraph.color': '4b',
  'color.component.event-card.color': '4c',
  'color.component.promo-card.color': '4c',
  'color.component.navigation-card.color': '4c',
  'color.component.publication-card.color': '4c',
  'color.component.subject-card.color': '4c',
  'color.component.fast-fact-card.color': '4c',
  'color.component.service-card.color': '4c',
  'color.component.service-card.title-color': '4c',
  'color.component.banner.color': '4d',
  'color.component.campaign.color': '4d',
  'color.component.promo.color': '4d',
  'color.component.slider.color': '4d',
  'color.component.next-step.color': '4d',
  'color.component.header.color': '4d',
  'color.component.mobile-navigation.menu-item-active-color': '5b',
};

// The one re-point that moves a colour; it waits for its own stage.
const STAGE_5_PATH = 'color.component.select.invalid-background-color';

function option(name) {
  const index = process.argv.indexOf(name);
  if (index === -1 || !process.argv[index + 1]) throw new Error(`Missing ${name} <path>`);
  return path.resolve(process.argv[index + 1]);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; } else if (char === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (char !== '\r') cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((cells) => cells.length > 1).map((cells) => Object.fromEntries(head.map((name, i) => [name, cells[i] ?? ''])));
}

/** A change-file value for one side of a CSV mapping cell. */
function valueOf(text) {
  if (text === 'transparent' || /^#[0-9a-f]{6}$/.test(text)) return text;
  const tier = text.split('.')[0];
  if (tier === 'palette' || tier === 'special') return `{color.${text}}`;
  return `{color.component.${text}}`;
}

/** `a` or `a · dark: b` as light and dark values. */
function mappingOf(cell) {
  const [light, dark] = cell.split(' · dark: ');
  return { light: valueOf(light.trim()), dark: valueOf((dark ?? light).trim()) };
}

const SOURCES_PATH = 'packages/tokens/tokens';
const git = (...args) => execFileSync('git', args, { cwd: path.resolve(TOKENS_DIR, '..', '..', '..'), encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });

// The commit the token sources are read from: the last one before any stage
// was applied. --ref <git ref> sets it and the change file records it, so a
// later run finds it there. With neither, the working tree is read.
function pinnedRef() {
  const index = process.argv.indexOf('--ref');
  if (index !== -1) return git('rev-parse', '--verify', `${process.argv[index + 1]}^{commit}`).trim();
  const out = process.argv[process.argv.indexOf('--out') + 1];
  if (process.argv.includes('--out') && fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, 'utf-8')).sourcesRef ?? null;
  return null;
}
const sourcesRef = pinnedRef();

function loadSources(renames) {
  const names = sourcesRef
    ? git('ls-tree', '--name-only', `${sourcesRef}:${SOURCES_PATH}`).split('\n').filter(isDtcgSourceFile).sort()
    : sourceFileNames();
  const read = (file) => (sourcesRef ? git('show', `${sourcesRef}:${SOURCES_PATH}/${file}`) : fs.readFileSync(path.join(TOKENS_DIR, file), 'utf-8'));
  return new TokenSources(Object.fromEntries(names.map((file) => [file, JSON.parse(read(file))])), renames);
}

function fail(title, lines) {
  throw new Error(`${title}:\n  ${lines.slice(0, 20).join('\n  ')}${lines.length > 20 ? `\n  … and ${lines.length - 20} more` : ''}`);
}

const csvPath = option('--csv');
const outPath = option('--out');
const rows = parseCsv(fs.readFileSync(csvPath, 'utf-8'));

// 1. Row counts.
const rowCounts = {};
rows.forEach((row) => { rowCounts[row.Change] = (rowCounts[row.Change] ?? 0) + 1; });
const countErrors = [...new Set([...Object.keys(EXPECTED_ROWS), ...Object.keys(rowCounts)])]
  .filter((change) => rowCounts[change] !== EXPECTED_ROWS[change])
  .map((change) => `${change}: ${rowCounts[change] ?? 0} rows, expected ${EXPECTED_ROWS[change] ?? 0}`);
if (countErrors.length) fail('Row counts differ from the decided counts', countErrors);

// 2. Operations.
const operations = [];
const push = (stage, op, fields) => operations.push({ stage, op, ...fields });
const tokenRows = rows.filter((row) => row.Change !== 'composition-only');

tokenRows.filter((row) => row.Change === 'new (palette)').forEach((row) => push('1', 'add-palette', { path: row['DTCG Name'], value: mappingOf(row['Palette Mapping']) }));
tokenRows.filter((row) => row.Change === 'new (constant)').forEach((row) => push('1', 'add-constant', { path: row['DTCG Name'], value: mappingOf(row['Palette Mapping']) }));

tokenRows.filter((row) => row.Change === 'new (virtual base)').forEach((row) => push('2', 'add', { path: row['DTCG Name'], value: mappingOf(row['Palette Mapping']) }));
// A status background moves to its new palette slot in the stage that adds
// the slot, so no stage ships a custom property that nothing reads.
const repointStage = (row) => {
  if (row['DTCG Name'] === STAGE_5_PATH) return '5';
  return /^palette\.[a-z]+-surface$/.test(row['Palette Mapping']) ? '1' : '2';
};
tokenRows.filter((row) => row.Change === 're-point').forEach((row) => push(repointStage(row), 'repoint', {
  path: row['DTCG Name'], from: mappingOf(row['Current Mapping']), to: mappingOf(row['Palette Mapping']),
}));

const renamed = tokenRows.filter((row) => /^(rename|move)/.test(row.Change));
renamed.forEach((row) => push('3', row.Change.startsWith('move') ? 'move' : 'rename', { from: row['Current DTCG Name'], to: row['DTCG Name'] }));
renamed.filter((row) => row.Change.endsWith('+ re-point')).forEach((row) => push('3', 'repoint', {
  path: row['DTCG Name'], from: mappingOf(row['Current Mapping']), to: mappingOf(row['Palette Mapping']),
}));

tokenRows.filter((row) => row.Change === 'new').forEach((row) => push(NEW_TOKEN_STAGES[row['DTCG Name']] ?? '4a', 'add', { path: row['DTCG Name'], value: mappingOf(row['Palette Mapping']) }));

// A family base slot is added in the first stage where a token aliases it,
// so no stage ships a custom property that nothing reads.
const aliasesOf = (op) => [op.value, op.to].filter((value) => value && typeof value === 'object').flatMap((value) => [value.light, value.dark]);
operations.filter((op) => op.op === 'add' && op.stage === '2').forEach((base) => {
  const readers = operations.filter((op) => op !== base && aliasesOf(op).includes(`{${base.path}}`)).map((op) => STAGES.indexOf(op.stage));
  if (!readers.length) throw new Error(`Nothing aliases the family base slot "${base.path}"`);
  base.stage = STAGES[Math.max(STAGES.indexOf('2'), Math.min(...readers))];
});

operations.sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));
const renames = renameMapOf(operations);

// 3. The CSV's "current" columns against the committed sources.
const before = loadSources(renames);
const currentErrors = [];
const currentPaths = new Set();
tokenRows.filter((row) => row['Current DTCG Name']).forEach((row) => {
  const tokenPath = row['Current DTCG Name'];
  currentPaths.add(tokenPath);
  const found = before.find(tokenPath);
  if (!found) { currentErrors.push(`${tokenPath}: not in the token sources`); return; }
  if (!before.same(found.node, mappingOf(row['Current Mapping']))) {
    const have = before.values(found.node);
    currentErrors.push(`${tokenPath}: sources say ${have.light} · dark: ${have.dark}; the CSV says ${row['Current Mapping']}`);
  }
});
Object.values(before.files).forEach((tree) => walkTokens(tree, (node, tokenPath) => {
  if (tokenPath.startsWith('color.component.') && !currentPaths.has(tokenPath)) currentErrors.push(`${tokenPath}: in the token sources, missing from the CSV`);
}));
if (currentErrors.length) fail('The CSV does not describe the committed token sources', currentErrors);

// 4. Apply every stage to a copy and record the resolved colours that move.
const sources = loadSources(renames);
const resolve = () => resolveTree(mergeTrees(...Object.values(sources.files).map((tree) => structuredClone(tree))));
let resolved = resolve();
const stages = STAGES.map((stage) => {
  applyStage(sources, operations, stage);
  const next = resolve();
  const colourChanges = [];
  Object.entries(resolved).forEach(([mode, values]) => Object.entries(values).forEach(([tokenPath, value]) => {
    const now = next[mode][sources.current(tokenPath)] ?? next[mode][tokenPath];
    if (now === undefined) throw new Error(`Stage ${stage} removed "${tokenPath}"`);
    if (now !== value) colourChanges.push({ path: sources.current(tokenPath), mode, from: value, to: now });
  }));
  resolved = next;
  return { stage, title: STAGE_TITLES[stage], operations: operations.filter((op) => op.stage === stage).length, colourChanges };
});

// 5. The result against the decided set.
const decidedErrors = [];
const decidedPaths = new Set();
tokenRows.forEach((row) => {
  const tokenPath = row['DTCG Name'];
  decidedPaths.add(tokenPath);
  const found = sources.find(tokenPath);
  if (!found) { decidedErrors.push(`${tokenPath}: missing after every stage`); return; }
  if (!sources.same(found.node, mappingOf(row['Palette Mapping']))) {
    const have = sources.values(found.node);
    decidedErrors.push(`${tokenPath}: ${have.light} · dark: ${have.dark} after every stage; decided ${row['Palette Mapping']}`);
  }
});
const tokenCounts = { brand: 0, palette: 0, special: 0, component: 0 };
Object.values(sources.files).forEach((tree) => walkTokens(tree, (node, tokenPath) => {
  const tier = tokenPath.split('.')[1];
  tokenCounts[tier] = (tokenCounts[tier] ?? 0) + 1;
  if ((tier === 'component' || tier === 'special') && !decidedPaths.has(tokenPath)) decidedErrors.push(`${tokenPath}: present after every stage, missing from the decided set`);
}));
Object.keys(EXPECTED_TOKENS).forEach((tier) => {
  if (tokenCounts[tier] !== EXPECTED_TOKENS[tier]) decidedErrors.push(`${tier}: ${tokenCounts[tier]} tokens after every stage, expected ${EXPECTED_TOKENS[tier]}`);
});
if (decidedErrors.length) fail('Applying every stage does not produce the decided set', decidedErrors);

// 6. A second run applies nothing.
STAGES.forEach((stage) => {
  const { applied } = applyStage(sources, operations, stage);
  if (applied.length) throw new Error(`Stage ${stage} applied ${applied.length} operation(s) on a second run`);
});

const document = {
  $description: 'Component colour token changes, in stages. Generated by packages/tokens/build/generate-token-changes.mjs in civictheme/uikit from component-colour-token-mapping.csv; edit the CSV and regenerate. sourcesRef is the commit whose token sources the stages start from. Values are DTCG aliases, #rrggbb or transparent. colourChanges lists the resolved colours a stage moves.',
  ...(sourcesRef ? { sourcesRef } : {}),
  tokens: { ...tokenCounts, total: Object.values(tokenCounts).reduce((sum, count) => sum + count, 0) },
  stages,
  operations,
};
fs.writeFileSync(outPath, `${JSON.stringify(document, null, 2)}\n`);

console.log(`Wrote ${operations.length} operations to ${outPath}`);
stages.forEach((entry) => console.log(`  Stage ${entry.stage}: ${entry.operations} operations, ${entry.colourChanges.length} resolved colour(s) move`));
console.log(`  Result: ${document.tokens.total} tokens (${tokenCounts.brand} brand, ${tokenCounts.palette} palette, ${tokenCounts.special} constant, ${tokenCounts.component} component)`);
