/** What the light commands of the CLI and its tool commands share (./cli.ts, ./tool-commands.ts). */
import { resolve } from 'node:path';
import type { parseArgs } from 'node:util';

import {
  EDITIONS_DIR,
  EditionFolderError,
  openEditionWithoutRecords,
  type EditionFolder,
} from '@slovo/language-pack/edition';

import { RECORD_KINDS } from './api';
import type { Io } from './writes';

const KINDS = RECORD_KINDS.join('|');

export const USAGE = [
  `Usage: pnpm content add ${KINDS} <array.json | drafts folder> --edition <id> [--description <text>]`,
  `       pnpm content edit ${KINDS} <id> <file.json> --edition <id> [--description <text>]`,
  `       pnpm content retire ${KINDS} <id> --edition <id> [--description <text>]`,
  `       pnpm content retire word <id> --replaced-by <id> --edition <id>`,
  `       pnpm content flag ${KINDS} <id> --reason <text> --edition <id>`,
  `       pnpm content have --edition <id> [--kind ${KINDS}]`,
  '       pnpm content counts --edition <id>',
  `       pnpm content check ${KINDS} <array.json | drafts folder> --edition <id>`,
  '       pnpm content forms <drafts folder | draft> --edition <id> [--cache <dir>]',
  '       pnpm content games <drafts folder | draft> --edition <id> [--snapshot <file>]',
  '       pnpm content gate <drafts folder> --edition <id> [--sourced] [--snapshot <file>] [--cache <dir>] [--out <file>]',
  '       pnpm content rewrite <drafts folder> --edition <id> [--gate <gate.json>] [--writer <model>]',
  '       pnpm content verify <ids, drafts or drafts folder> | --changed <earlier snapshot file> --edition <id> [--snapshot <file>] [--book <text file>] [--cache <dir>]',
  '       pnpm content import --edition <id> --snapshot <file> [--override]',
  '       pnpm content blind-check [ids] | --drafts <file | folder> --edition <id> [--snapshot <file>] [--solver <model>] [--writer <model>] [--seed <n>] [--via api|subscription] [--out <dir>]',
  '       pnpm content write-distractors [ids] | --all --edition <id> [--snapshot <file>] [--batch <n>] [--rounds <n>] [--via api|subscription] [--solver <model>] [--writer <model>] [--seed <n>] [--out <dir>]',
  '       pnpm content write-pools [ids] | --all --kind word|idiom --edition <id> [--snapshot <file>] [--batch <n>] [--via api|subscription] [--solver <model>] [--writer <model>] [--seed <n>] [--out <dir>]',
  '       pnpm content conveyor words --edition <id> --target <n> [--chunk 25] [--pos noun:55,adj:20,verb:20,adv:5] [--rarity 2:1,3:1,4:1,5:1] [--rounds 2] [--letters <letters>] [--exclude <list file>]...',
  '       pnpm content dedupe words --edition <id> [--apply]',
  '       pnpm content subcategories <file.json> --edition <id> [--apply] [--description <text>]',
  '       pnpm content word-depth <review.json> --edition <id> [--apply] [--description <text>]',
].join('\n');

export const terminal: Io = {
  print: (line) => {
    console.log(line);
  },
  problem: (line) => {
    console.error(line);
  },
};

/** The options every command of the CLI reads. */
export const CLI_ARGS = {
  allowPositionals: true,
  options: {
    edition: { type: 'string' },
    kind: { type: 'string' },
    reason: { type: 'string' },
    'replaced-by': { type: 'string' },
    description: { type: 'string' },
    changed: { type: 'string' },
    book: { type: 'string' },
    cache: { type: 'string' },
    override: { type: 'boolean' },
    snapshot: { type: 'string' },
    solver: { type: 'string' },
    writer: { type: 'string' },
    seed: { type: 'string' },
    out: { type: 'string' },
    drafts: { type: 'string' },
    via: { type: 'string' },
    all: { type: 'boolean' },
    batch: { type: 'string' },
    rounds: { type: 'string' },
    sourced: { type: 'boolean' },
    gate: { type: 'string' },
    target: { type: 'string' },
    chunk: { type: 'string' },
    pos: { type: 'string' },
    rarity: { type: 'string' },
    letters: { type: 'string' },
    exclude: { type: 'string', multiple: true },
    apply: { type: 'boolean' },
  },
} as const;

/** The parsed options, as each command reads them. */
export type CliValues = ReturnType<typeof parseArgs<typeof CLI_ARGS>>['values'];

/** A path the command names, from where it was run. */
export function here(path: string): string {
  return resolve(process.env['INIT_CWD'] ?? process.cwd(), path);
}

export function usage(): number {
  console.error(USAGE);
  return 2;
}

/** The Edition folder, for its config alone; the exit code when it does not open. */
export function openedEdition(editionId: string): EditionFolder | number {
  return opened(() =>
    openEditionWithoutRecords(process.env['SLOVO_EDITIONS_DIR'] ?? EDITIONS_DIR, editionId),
  );
}

/** The Edition `open` opens; the exit code, said why, when it does not open. */
export function opened(open: () => EditionFolder): EditionFolder | number {
  try {
    return open();
  } catch (error) {
    if (!(error instanceof EditionFolderError)) throw error;
    console.error(error.message);
    return error.reason === 'unknown' ? 2 : 1;
  }
}
