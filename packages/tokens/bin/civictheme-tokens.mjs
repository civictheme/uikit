#!/usr/bin/env node
/**
 * civictheme-tokens: one command for the token files of the project it runs
 * in. The UI Kit runs it on its own files; a theme runs the same command on
 * the files it has.
 *
 *   civictheme-tokens <command> [options]
 *
 *   build      generate the stylesheet, the Figma mode files and the
 *              resolved maps
 *   check      report the contrast targets
 *   generate   generate palette values from the brand colours
 *   set        change a token's value
 *   ingest     merge a Figma export into color.json
 *   validate   check compiled CSS against its custom properties
 *
 * Run it with no command for each command's options.
 *
 * --tokens is the directory with color.json and color.meta.json (default:
 * ./tokens). --out is where build writes (default: ./dist/tokens). Both are
 * resolved from the current directory.
 *
 * Every import is relative, so the command runs from a copy of this package
 * with no node_modules.
 */
import path from 'path';
import { build } from '../build/build.mjs';
import { runCheck, runGenerate } from '../build/commands.mjs';
import { runIngest } from '../build/figma-ingest.mjs';
import { runSet } from '../build/set.mjs';
import { runValidate } from '../build/validate.mjs';

const USAGE = `Usage: civictheme-tokens <command> [options]

Commands:
  build      Generate the stylesheet, the Figma mode files and the resolved maps
  check      Report the contrast targets (--strict exits 1 on a miss, --json)
  generate   Generate palette values from the brand colours (--write saves them, --json)
  set        Change a token's value: set <token.path> --light|--dark|--both|--alias <value>
  ingest     Merge a Figma export: ingest <Light.tokens.json> <Dark.tokens.json>
  validate   Check compiled CSS: validate --variables <file> --css <file or dir> [--unused]

Options:
  --tokens <dir>  The directory with color.json and color.meta.json (default: ./tokens)
  --out <dir>     Where build writes (default: ./dist/tokens)`;

const [command, ...rest] = process.argv.slice(2);
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
const tokensDir = path.resolve(option('--tokens') ?? 'tokens');
// Every command reads the same directory: state it when the caller did not.
const args = rest.includes('--tokens') ? rest : [...rest, '--tokens', tokensDir];

async function main() {
  switch (command) {
    case 'build': {
      const result = build({ tokensDir, outDir: path.resolve(option('--out') ?? path.join('dist', 'tokens')) });
      console.log(`Built ${result.tokenCount} tokens × ${result.modes.length} modes -> ${path.relative(process.cwd(), result.outDir) || '.'}`);
      return 0;
    }
    case 'check':
      return runCheck(args);
    case 'generate':
      return runGenerate(args);
    case 'set':
      return runSet(args);
    case 'ingest':
      return runIngest(args);
    case 'validate':
      return runValidate(rest);
    default:
      console.error(USAGE);
      return command === undefined || command === '--help' || command === 'help' ? 0 : 2;
  }
}

try {
  process.exit(await main());
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
