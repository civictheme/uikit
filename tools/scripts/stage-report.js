/**
 * Builds the report for one stage of a token change.
 *
 *   node tools/scripts/stage-report.js --stage <id> --out <dir> [options]
 *
 * It rebuilds the packages, then compares the working tree with a base
 * commit and records the result of every colour gate in <dir>/stage-<id>.md.
 * The contrast result is also saved as <dir>/stage-<id>.contrast.json, so
 * the next stage can compare against it.
 *
 * Options:
 *   --changes <file>          token change file: maps renamed tokens back to
 *                             their old names and supplies the colours the
 *                             stage is expected to move
 *   --base <ref>              commit to compare with (default: where this
 *                             branch left origin/2.x)
 *   --contrast-before <file>  contrast result of the previous stage
 *   --unstable <file>         JSON { sdc: [...], twig: [...] } of screenshots
 *                             that differ between two captures of one commit
 *   --baseline <prefix>       screenshot set prefix (default: baseline--2x-p1)
 *   --no-screenshots          leave the screenshot comparison out
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { checkFor } from '../../packages/tokens/build/commands.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODES = ['light', 'dark'];
const PACKAGES = ['sdc', 'twig'];
const LIST_LIMIT = 40;
// Screenshot captures per package, at most.
const CAPTURES = 3;

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const stage = option('--stage');
const outDir = option('--out');
if (!stage || !outDir) {
  console.error('Usage: node tools/scripts/stage-report.js --stage <id> --out <dir> [--changes <file>] [--base <ref>] [--contrast-before <file>] [--unstable <file>] [--baseline <prefix>] [--no-screenshots]');
  process.exit(1);
}
const baselinePrefix = option('--baseline') ?? 'baseline--2x-p1';
const withScreenshots = !args.includes('--no-screenshots');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { cwd: ROOT, encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024 });
  return { ok: result.status === 0, stdout: result.stdout ?? '', output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
}
const git = (...gitArgs) => run('git', gitArgs);
const step = (title) => console.log(`${title}...`);

const base = option('--base') ?? git('merge-base', 'HEAD', 'origin/2.x').stdout.trim();
if (!base) {
  console.error('No base commit: pass --base <ref>.');
  process.exit(1);
}
const baseCommit = git('rev-parse', '--short=8', base).stdout.trim();
const baseLabel = option('--base') ? `${option('--base')} (${baseCommit})` : baseCommit;
const baseFile = (file) => {
  const shown = git('show', `${base}:${file}`);
  return shown.ok ? shown.stdout : null;
};

// Renames from the change file: every comparison reads new names as old ones.
const changes = option('--changes') ? JSON.parse(fs.readFileSync(path.resolve(option('--changes')), 'utf-8')) : { operations: [], stages: [] };
const renames = Object.fromEntries(changes.operations.filter((op) => op.op === 'rename' || op.op === 'move').map((op) => [op.from, op.to]));
const oldPath = Object.fromEntries(Object.entries(renames).map(([from, to]) => [to, from]));
const cssName = (tokenPath) => {
  const [, tier, ...rest] = tokenPath.split('.');
  return tier === 'palette' ? `--ct-color-${rest.join('-')}` : `--ct-${rest.join('-')}`;
};
const oldCssName = Object.fromEntries(Object.entries(renames).map(([from, to]) => [cssName(to), cssName(from)]));
const expected = changes.stages.find((entry) => entry.stage === stage)?.colourChanges ?? [];

const sections = [];
const summary = [];
const list = (items) => {
  const lines = items.slice(0, LIST_LIMIT).map((item) => `- ${item}`);
  if (items.length > LIST_LIMIT) lines.push(`- … and ${items.length - LIST_LIMIT} more`);
  return lines.join('\n');
};
function section(title, result, body) {
  summary.push(`| ${title} | ${result} |`);
  sections.push(`## ${title}\n\n**${result}**\n\n${body}`.trim());
}

// 1. Build and gates.
step('Building and running the colour gates');
const colours = run(process.execPath, [path.join(ROOT, 'tools', 'scripts', 'colours.js')]);
const gateLines = colours.output.split('\n').slice(colours.output.split('\n').lastIndexOf('Summary') + 1)
  .filter((line) => /^ {2}\S/.test(line))
  .map((line) => line.trim().split(/\s{2,}/));
step('Running the token tests');
const tokenTests = run(npm, ['test', '-w', 'packages/tokens']);
gateLines.push(['Token tests', tokenTests.ok ? 'ok' : 'FAIL']);
const gatesFailed = gateLines.filter(([, status]) => status === 'FAIL').length + (gateLines.length > 1 ? 0 : 1);
section(
  'Builds, validation and tests',
  gatesFailed ? `${gatesFailed} failed` : 'Pass',
  `From \`npm run colours\` and \`npm test -w packages/tokens\`. "Theme variables and enums" is \`npm run validate\`: undefined references, component enums and unused tokens.\n\n| Step | Result |\n|---|---|\n${gateLines.map(([name, status]) => `| ${name} | ${status} |`).join('\n')}`
    + `${gatesFailed ? `\n\n\`\`\`\n${colours.output.slice(-3000)}\n${tokenTests.ok ? '' : tokenTests.output.slice(-3000)}\n\`\`\`` : ''}`,
);

// 2. Resolved colours.
step('Comparing resolved colours');
const moved = [];
const added = new Set();
const removed = new Set();
let tokenCount = 0;
MODES.forEach((mode) => {
  const file = `packages/tokens/dist/resolved.${mode}.json`;
  const before = JSON.parse(baseFile(file) ?? '{}');
  const after = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf-8'));
  tokenCount = Object.keys(after).length;
  Object.entries(before).forEach(([tokenPath, value]) => {
    // A token due for renaming is found under its new name once the stage
    // that renames it is applied, and under its old name before that.
    const name = renames[tokenPath] in after ? renames[tokenPath] : tokenPath;
    const now = after[name];
    if (now === undefined) removed.add(tokenPath);
    else if (now !== value) moved.push({ path: renames[tokenPath] ?? tokenPath, mode, from: value, to: now });
  });
  Object.keys(after).forEach((tokenPath) => {
    if (!(tokenPath in before) && !((oldPath[tokenPath] ?? tokenPath) in before)) added.add(tokenPath);
  });
});
const key = (change) => `${change.path} ${change.mode}: ${change.from} -> ${change.to}`;
const movedKeys = moved.map(key).sort();
const expectedKeys = expected.map(key).sort();
const movedAsExpected = movedKeys.length === expectedKeys.length && movedKeys.every((entry, i) => entry === expectedKeys[i]);
let resolvedResult = 'Differs from the expected list';
if (movedAsExpected && !removed.size) resolvedResult = moved.length ? `Pass: the ${moved.length} expected change(s)` : 'Pass: every existing token resolves to the same value';
section(
  'Resolved colours',
  resolvedResult,
  [
    `${tokenCount} tokens. Compared by token path, with renamed tokens read under their old name.`,
    `Values that moved: ${moved.length}. Expected by the change file for this stage: ${expected.length}.`,
    moved.length ? list(movedKeys) : '',
    `Tokens added: ${added.size}.`,
    added.size ? list([...added].sort()) : '',
    `Tokens removed: ${removed.size}.`,
    removed.size ? list([...removed].sort()) : '',
  ].filter(Boolean).join('\n\n'),
);

// 3. Compiled CSS.
step('Comparing compiled CSS');
const cssFiles = git('ls-files', '--', 'packages/*.css').stdout.split('\n').filter(Boolean);
const baseCssFiles = git('ls-tree', '-r', '--name-only', base, '--', 'packages').stdout.split('\n').filter((file) => file.endsWith('.css'));
const lineCounts = (text) => {
  const counts = new Map();
  text.split('\n').map((line) => line.trim()).filter(Boolean).forEach((line) => counts.set(line, (counts.get(line) ?? 0) + 1));
  return counts;
};
const isDeclaration = (line) => /^--ct-[a-z0-9-]+\s*:/.test(line);
const cssDiff = [];
[...new Set([...cssFiles, ...baseCssFiles])].sort().forEach((file) => {
  // Both sides are read under old names: the base holds new names once an
  // earlier stage renamed them.
  const underOldNames = (text) => text.replace(/--ct-[a-z0-9]+(?:-[a-z0-9]+)*/g, (name) => oldCssName[name] ?? name);
  const before = lineCounts(underOldNames(baseFile(file) ?? ''));
  const working = fs.existsSync(path.join(ROOT, file)) ? fs.readFileSync(path.join(ROOT, file), 'utf-8') : '';
  const after = lineCounts(underOldNames(working));
  const minus = [];
  const plus = [];
  before.forEach((count, line) => { for (let i = after.get(line) ?? 0; i < count; i += 1) minus.push(line); });
  after.forEach((count, line) => { for (let i = before.get(line) ?? 0; i < count; i += 1) plus.push(line); });
  if (minus.length || plus.length) cssDiff.push({ file, minus, plus });
});
const ruleLines = cssDiff.reduce((sum, { minus, plus }) => sum + [...minus, ...plus].filter((line) => !isDeclaration(line)).length, 0);
const declarationLines = cssDiff.reduce((sum, { minus, plus }) => sum + [...minus, ...plus].filter(isDeclaration).length, 0);
let cssResult = 'Pass: empty diff';
if (cssDiff.length) cssResult = ruleLines ? `Differs: ${ruleLines} line(s) outside custom property declarations` : `Custom property declarations only: ${declarationLines} line(s)`;
section(
  'Compiled CSS',
  cssResult,
  [
    `${new Set([...cssFiles, ...baseCssFiles]).size} tracked CSS files under \`packages/\`: the compiled component CSS and the shipped bundles of sdc, twig and tokens. Renamed custom properties are read under their old name. Lines are compared without their order.`,
    cssDiff.length ? `| File | Removed | Added |\n|---|---|---|\n${cssDiff.map(({ file, minus, plus }) => `| \`${file}\` | ${minus.length} | ${plus.length} |`).join('\n')}` : '',
    ...cssDiff.slice(0, 6).map(({ file, minus, plus }) => `\`${file}\`\n\n\`\`\`diff\n${[...minus.slice(0, 12).map((line) => `- ${line}`), ...plus.slice(0, 12).map((line) => `+ ${line}`)].join('\n')}\n\`\`\``),
  ].filter(Boolean).join('\n\n'),
);

// 4. Contrast.
step('Checking contrast');
const contrast = { ok: true, output: '' };
let report;
try {
  report = { rows: checkFor() };
} catch (error) {
  contrast.ok = false;
  contrast.output = error.message;
}
if (contrast.ok) {
  fs.mkdirSync(path.resolve(outDir), { recursive: true });
  fs.writeFileSync(path.join(path.resolve(outDir), `stage-${stage}.contrast.json`), `${JSON.stringify(report, null, 2)}\n`);
  const failing = report.rows.filter((row) => !row.pass);
  const ratio = (row) => (row.ratio === null ? 'n/a' : row.ratio.toFixed(2));
  const lines = [`${report.rows.length} pairs checked, ${failing.length} below target (warn only).`];
  let result = `${failing.length} of ${report.rows.length} below target`;
  const beforeFile = option('--contrast-before');
  if (beforeFile) {
    // Both results are keyed by the old name of a renamed token.
    const pairKey = (row) => `${row.mode} ${oldPath[row.tokenPath] ?? row.tokenPath}`;
    const before = new Map(JSON.parse(fs.readFileSync(path.resolve(beforeFile), 'utf-8')).rows.map((row) => [pairKey(row), row]));
    const differences = [];
    report.rows.forEach((row) => {
      const was = before.get(pairKey(row));
      if (!was) differences.push(`${row.mode} ${row.tokenPath}: new pair, ${ratio(row)}:1 (target ${row.target}:1)`);
      else if (ratio(was) !== ratio(row) || was.pass !== row.pass) differences.push(`${row.mode} ${row.tokenPath}: ${ratio(was)}:1 -> ${ratio(row)}:1 (target ${row.target}:1)`);
      before.delete(pairKey(row));
    });
    before.forEach((row, pair) => differences.push(`${pair}: no longer checked`));
    result = differences.length ? `${differences.length} pair(s) differ from the previous stage` : 'Pass: same result as the previous stage';
    lines.push(`Compared with \`${path.basename(beforeFile)}\`: ${differences.length} pair(s) differ.`);
    if (differences.length) lines.push(list(differences));
  } else {
    result = `Recorded: ${failing.length} of ${report.rows.length} below target`;
    lines.push('No earlier result to compare with; this one is the starting point.');
  }
  if (failing.length) lines.push(`Below target:\n\n${list(failing.map((row) => `${row.mode} ${row.tokenPath}: ${ratio(row)}:1 (target ${row.target}:1)`))}`);
  section('Contrast', result, lines.join('\n\n'));
} else {
  section('Contrast', 'Could not run', `\`\`\`\n${contrast.output.slice(-2000)}\n\`\`\``);
}

// 5. Screenshots.
if (withScreenshots) {
  const unstable = option('--unstable') ? JSON.parse(fs.readFileSync(path.resolve(option('--unstable')), 'utf-8')) : {};
  const rows = [];
  const details = [];
  let unexpected = 0;
  let problems = 0;
  PACKAGES.forEach((packageName) => {
    const set = `p1-stage-${stage}--${packageName}`;
    const baseline = `${baselinePrefix}--${packageName}`;
    step(`Capturing ${packageName} screenshots`);
    const capture = run(process.execPath, ['tools/visual-diff/index.mjs', 'capture', '--source', 'current_branch', '--package', packageName, '--name', set, '--force']);
    step(`Comparing ${packageName} screenshots with ${baseline}`);
    const compare = capture.ok ? run(process.execPath, ['tools/visual-diff/index.mjs', 'compare', '--source', baseline, '--target', set]) : capture;
    const regFile = path.join(ROOT, 'tools', 'visual-diff', 'screenshots', `diff-${baseline}--vs--${set}`, 'reg.json');
    if (!compare.ok || !fs.existsSync(regFile)) {
      problems += 1;
      rows.push(`| ${packageName} | could not run | | | | |`);
      details.push(`${packageName}:\n\n\`\`\`\n${compare.output.slice(-2000)}\n\`\`\``);
      return;
    }
    const reg = JSON.parse(fs.readFileSync(regFile, 'utf-8'));
    const known = new Set(unstable[packageName] ?? []);
    let changed = reg.failedItems.filter((item) => !known.has(item));
    const knownChanged = reg.failedItems.filter((item) => known.has(item));
    // Text rendering can differ by a pixel between two captures of the same
    // page. A frame counts as changed when it differs in two captures.
    // The frames are captured up to three times in all: a frame that matches
    // the baseline in any capture is a technical difference, because a frame
    // whose colours changed matches in none.
    const technical = new Set();
    for (let attempt = 2; attempt <= CAPTURES && changed.length; attempt += 1) {
      const confirmSet = `${set}--confirm-${attempt}`;
      step(`Capturing ${packageName} screenshots again (${attempt} of ${CAPTURES}) to confirm ${changed.length} changed frame(s)`);
      const again = run(process.execPath, ['tools/visual-diff/index.mjs', 'capture', '--source', 'current_branch', '--package', packageName, '--name', confirmSet, '--force']);
      const confirmFile = path.join(ROOT, 'tools', 'visual-diff', 'screenshots', `diff-${baseline}--vs--${confirmSet}`, 'reg.json');
      if (again.ok) run(process.execPath, ['tools/visual-diff/index.mjs', 'compare', '--source', baseline, '--target', confirmSet]);
      if (!again.ok || !fs.existsSync(confirmFile)) break;
      const failedAgain = new Set(JSON.parse(fs.readFileSync(confirmFile, 'utf-8')).failedItems);
      changed.filter((item) => !failedAgain.has(item)).forEach((item) => technical.add(item));
      failedAgain.forEach((item) => { if (!reg.failedItems.includes(item) && !known.has(item)) technical.add(item); });
      changed = changed.filter((item) => failedAgain.has(item));
    }
    const once = [...technical];
    unexpected += changed.length + reg.newItems.length + reg.deletedItems.length;
    const same = reg.failedItems.length - changed.length - knownChanged.length + reg.passedItems.length;
    rows.push(`| ${packageName} | ${same} | ${changed.length} | ${knownChanged.length} | ${reg.newItems.length} | ${reg.deletedItems.length} |`);
    if (changed.length) details.push(`${packageName}, changed in every capture:\n\n${list(changed)}`);
    if (once.length) details.push(`${packageName}, technical differences: ${once.length} frame(s) differed in some captures and matched the baseline in another. Text spacing varies by a pixel between captures.\n\n${list(once.sort())}`);
    if (reg.newItems.length) details.push(`${packageName}, new:\n\n${list(reg.newItems)}`);
    if (reg.deletedItems.length) details.push(`${packageName}, missing:\n\n${list(reg.deletedItems)}`);
    details.push(`${packageName} side-by-side report: \`tools/visual-diff/screenshots/diff-${baseline}--vs--${set}/index.html\``);
  });
  let result = unexpected ? `${unexpected} frame(s) changed, added or missing` : 'Pass: zero changed frames';
  if (problems) result = 'Could not run';
  section(
    'Screenshots',
    result,
    [
      `Every story at rest and with its first focusable element focused, in light and dark, against the \`${baselinePrefix}\` sets.`,
      `| Package | Same | Changed | Changed, known unstable | New | Missing |\n|---|---|---|---|---|---|\n${rows.join('\n')}`,
      ...details,
    ].join('\n\n'),
  );
}

const branch = git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim();
const commit = git('rev-parse', '--short', 'HEAD').stdout.trim();
const dirty = git('status', '--porcelain', '--untracked-files=no').stdout.trim() ? ', with uncommitted changes' : '';
const stageTitle = changes.stages.find((entry) => entry.stage === stage)?.title;
const report = [
  `# Stage ${stage} report${stageTitle ? `: ${stageTitle.toLowerCase()}` : ''}`,
  `| | |\n|---|---|\n| Branch | \`${branch}\` at \`${commit}\`${dirty} |\n| Compared with | \`${baseLabel}\` |\n| Generated | ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC by \`tools/scripts/stage-report.js\` |`,
  `## Summary\n\n| Check | Result |\n|---|---|\n${summary.join('\n')}`,
  ...sections,
].join('\n\n');
fs.mkdirSync(path.resolve(outDir), { recursive: true });
const reportFile = path.join(path.resolve(outDir), `stage-${stage}.md`);
fs.writeFileSync(reportFile, `${report}\n`);
console.log(`\n${summary.map((line) => line.replace(/^\| | \|$/g, '').replace(' | ', ': ')).join('\n')}`);
console.log(`\nReport: ${reportFile}`);
