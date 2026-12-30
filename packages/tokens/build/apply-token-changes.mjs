/**
 * Applies one stage of a token change file to this repository.
 *
 *   node packages/tokens/build/apply-token-changes.mjs \
 *     --changes <token-changes.json> --stage <id> [--dry-run]
 *
 * It changes two things:
 *  - the token sources in packages/tokens/tokens;
 *  - for each rename or move, the custom property name in the hand-written
 *    sources (SCSS, JavaScript, Twig, YAML).
 * Generated files (dist, compiled component CSS, test fixtures) are left for
 * the build to regenerate: run `npm run dist` afterwards. Markdown is left as
 * written and the files that mention an old name are listed.
 *
 * A second run of the same stage changes nothing. See token-changes.mjs for
 * the guards.
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { PACKAGE_DIR } from './lib.mjs';
import { cssNameFor } from './emit.mjs';
import { TOKENS_DIR, serialiseTree, sourceFileNames } from './token-write.mjs';
import { TokenSources, applyStage, renameMapOf } from './token-changes.mjs';

const REPO_DIR = path.resolve(PACKAGE_DIR, '..', '..');
const SOURCE_EXTENSIONS = ['.scss', '.js', '.mjs', '.cjs', '.twig', '.yml', '.yaml'];
const GENERATED = [/(^|\/)dist\//, /(^|\/)storybook-static\//, /(^|\/)tests\/fixtures\//, /^packages\/tokens\/tokens\//];

function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const changesPath = option('--changes');
const stage = option('--stage');
const dryRun = process.argv.includes('--dry-run');
if (!changesPath || !stage) {
  console.error('Usage: node packages/tokens/build/apply-token-changes.mjs --changes <token-changes.json> --stage <id> [--dry-run]');
  process.exit(1);
}

const { operations } = JSON.parse(fs.readFileSync(path.resolve(changesPath), 'utf-8'));
const original = Object.fromEntries(sourceFileNames().map((file) => [file, fs.readFileSync(path.join(TOKENS_DIR, file), 'utf-8')]));
const sources = new TokenSources(Object.fromEntries(Object.entries(original).map(([file, text]) => [file, JSON.parse(text)])), renameMapOf(operations));

let result;
try {
  result = applyStage(sources, operations, stage);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const { applied, skipped } = result;

// Token sources.
const tokenFiles = Object.entries(sources.files)
  .map(([file, tree]) => ({ file, text: serialiseTree(tree) }))
  .filter(({ file, text }) => text !== original[file]);

// Custom property names in the hand-written sources.
const propertyNames = new Map(applied.filter((op) => op.op === 'rename' || op.op === 'move').map((op) => [cssNameFor(op.from), cssNameFor(op.to)]));
const tracked = propertyNames.size ? execFileSync('git', ['ls-files'], { cwd: REPO_DIR, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean) : [];
const sourceFiles = [];
const markdownMentions = [];
tracked.filter((file) => !GENERATED.some((pattern) => pattern.test(file)) && fs.existsSync(path.join(REPO_DIR, file))).forEach((file) => {
  const extension = path.extname(file);
  const isMarkdown = extension === '.md';
  if (!isMarkdown && !SOURCE_EXTENSIONS.includes(extension)) return;
  const text = fs.readFileSync(path.join(REPO_DIR, file), 'utf-8');
  let count = 0;
  // One pass over whole property names: `--ct-a` is left alone inside
  // `--ct-a-b`.
  const replaced = text.replace(/--ct-[a-z0-9]+(?:-[a-z0-9]+)*/g, (name) => {
    if (!propertyNames.has(name)) return name;
    count += 1;
    return propertyNames.get(name);
  });
  if (!count) return;
  if (isMarkdown) markdownMentions.push({ file, count });
  else sourceFiles.push({ file, count, text: replaced });
});

if (!dryRun) {
  tokenFiles.forEach(({ file, text }) => fs.writeFileSync(path.join(TOKENS_DIR, file), text));
  sourceFiles.forEach(({ file, text }) => fs.writeFileSync(path.join(REPO_DIR, file), text));
}

const verb = dryRun ? 'would change' : 'changed';
console.log(`Stage ${stage}${dryRun ? ' (dry run)' : ''}: ${applied.length} operation(s) applied, ${skipped.length} already applied`);
const byKind = {};
applied.forEach((op) => { byKind[op.op] = (byKind[op.op] ?? 0) + 1; });
Object.entries(byKind).forEach(([kind, count]) => console.log(`  ${kind}: ${count}`));
console.log(`Token sources ${verb}: ${tokenFiles.length ? tokenFiles.map(({ file }) => file).join(', ') : 'none'}`);
console.log(`Source files ${verb}: ${sourceFiles.length}`);
sourceFiles.forEach(({ file, count }) => console.log(`  ${file} (${count})`));
if (markdownMentions.length) {
  console.log('Markdown that mentions an old property name, left as written:');
  markdownMentions.forEach(({ file, count }) => console.log(`  ${file} (${count})`));
}
if (!dryRun && (tokenFiles.length || sourceFiles.length)) console.log('Next: npm run dist');
