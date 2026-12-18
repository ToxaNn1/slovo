/**
 * The Content CLI: a thin client of the content write API (ADR 0090), with
 * the Агент token of `$SLOVO_AGENT_TOKEN` and the backend at `$SLOVO_API_URL`:
 *
 *   pnpm content add <kind> <array.json | drafts folder> --edition <id> [--description <text>]
 *   pnpm content edit <kind> <id> <file.json> --edition <id> [--description <text>]
 *   pnpm content retire <kind> <id> --edition <id>
 *   pnpm content retire word <id> --replaced-by <id> --edition <id>
 *   pnpm content flag <kind> <id> --reason <text> --edition <id>
 *   pnpm content have --edition <id> [--kind <kind>]
 *   pnpm content counts --edition <id>
 *   pnpm content check <kind> <array.json | drafts folder> --edition <id>
 *   pnpm content forms <drafts folder | draft> --edition <id> [--cache <dir>]
 *   pnpm content games <drafts folder | draft> --edition <id> [--snapshot <file>]
 *   pnpm content gate <drafts folder> --edition <id> [--sourced] [--snapshot <file>] [--cache <dir>] [--out <file>]
 *   pnpm content rewrite <drafts folder> --edition <id> [--gate <gate.json>] [--writer <model>]
 *   pnpm content verify <ids or drafts> | --changed <earlier snapshot file> --edition <id> [--snapshot <file>] [--book <file>]
 *   pnpm content import --edition <id> [--snapshot <file>] [--override]   (the Edition folder, or a saved snapshot, into the backend's Postgres)
 *   pnpm content blind-check [ids] | --drafts <file | folder> --edition <id> [--snapshot <file>] [--solver <model>] [--writer <model>] [--seed <n>] [--via api|subscription] [--out <dir>]
 *   pnpm content write-distractors [ids] | --all --edition <id> [--snapshot <file>] [--batch <n>] [--rounds <n>] [--via api|subscription] [--solver <model>] [--writer <model>] [--seed <n>] [--out <dir>]
 *   pnpm content word-depth <review.json> --edition <id> [--apply] [--description <text>]
 *   pnpm content write-pools [ids] | --all --kind word|idiom --edition <id> [--snapshot <file>] [--batch <n>] [--via api|subscription] [--solver <model>] [--writer <model>] [--seed <n>] [--out <dir>]
 *   pnpm content conveyor words --edition <id> --target <n> [--chunk 25] [--pos <shares>] [--rarity <shares>] [--rounds 2] [--letters <letters>] [--exclude <list file>]...
 *   pnpm content dedupe words --edition <id> [--apply]
 *
 * `add`, `edit`, `retire` and `flag` open one batch per run, `--description`
 * saying what it is about on its card in the Content queue, and print the
 * API's answer for each record (./writes.ts). `have` and `counts` print the
 * content snapshot and the content report (./have.ts). `check` runs the
 * shared content rules on the input locally and sends nothing. `forms`
 * prints the verb aspect and plural-only mark the dictionary suggests for
 * each Word draft, for the agent to confirm (./forms.ts). `games` prints the
 * options the games would give each Word draft among the live Words
 * (./games.ts). `gate` gives each Word draft of a folder one verdict,
 * `pass`, `fix` or `drop`, from verify (`--sourced`) or from forms, check,
 * games and have, and writes them to `gate.json` (./gate.ts). `rewrite` is
 * the model step: on the Word drafts not yet in the Edition's own words (or
 * those a sourced `gate.json` passed) it assigns the Category and rewrites
 * the text, and on the `fix` drafts of a rewritten `gate.json` it changes
 * only what the gate flagged, through `claude -p` on the subscription, and
 * prints the tokens of every call (./rewrite.ts). `verify`
 * checks quotes against their source pages (./verify.ts): the records of the
 * content snapshot (`--snapshot <file>`, else the backend's), or drafts, so a
 * wave verifies them before `add`; drafts alone need no snapshot. The CLI never writes to the Edition folder
 * and reads only its config. `$SLOVO_EDITIONS_DIR` points the tool at another
 * editions folder, as the tests do. `blind-check` asks a solver model, never
 * the writer of the Distractors, whether Corrections' own Distractors give the
 * standard form away (./blind-check.ts); it writes a Markdown and a JSON
 * report and changes no content. `write-distractors` writes Corrections' own
 * Distractors, blind-checks them and rewrites the failures
 * (./write-distractors.ts); it writes drafts and a БУЛО / СТАЛО page per
 * batch and changes no content. `write-pools` writes Words' and Idioms'
 * Distractor pools from the Core's own order of candidates, a writer keeping
 * 6 to 10 (3 to 5 once the candidates run out) and the blind solver dropping each that could be right
 * (./write-pools.ts); it too writes drafts and a БУЛО / СТАЛО page per batch
 * and changes no content. All three ask the models through the Claude
 * subscription (`claude -p`), or with `--via api` on `$ANTHROPIC_API_KEY`
 * (./backends.ts). `conveyor words` runs the Word conveyor (./conveyor.ts):
 * pick, source, verify, the model step, the gate and one held Batch per
 * chunk, until `--target` Words are held; it reads `SLOVO_AGENT_TOKEN` and
 * `SLOVO_API_URL` from `~/projects/SLOVO/.env` when the environment lacks them.
 * `dedupe words` finds the Word drafts of the held Batches that an earlier
 * Batch already holds and, with `--apply`, withdraws them (./dedupe.ts).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { parseArgs, parseEnv } from 'node:util';

import {
  EDITIONS_DIR,
  EditionFolderError,
  openEditionWithSnapshot,
  openEditionWithoutRecords,
  type EditionFolder,
} from '@slovo/language-pack/edition';
import type { ContentSnapshot } from '@slovo/contracts/api';
import { inEffectWithoutRules, loadShippedEdition, poolCandidates } from '@slovo/core';
import { readSnapshotFile } from '@slovo/language-pack';
import {
  contentSnapshot,
  conveyorSources,
  defaultCacheDir,
  fetchBytes,
  fetchPage,
  formSuggester,
  loadHeadwords,
  loadSumArticles,
  POLITE_INTERVAL_ENV,
  PoliteClient,
  politeInterval,
  systemClock,
} from '@slovo/sourcing';

import { apiFromEnv, RECORD_KINDS, recordKind } from './api';
import {
  blindCheck,
  blindItem,
  jsonReport,
  markdownReport,
  type BlindItem,
  seededRandom,
  SOLVER_MODEL,
  summaryLine,
  WRITER_MODEL,
} from './blind-check';
import { isVia, modelVia, solverOn, subscriptionModel, VIA, type Via } from './backends';
import { formReport } from './forms';
import { gate, readGateReport } from './gate';
import { gameReport } from './games';
import {
  conveyWords,
  countRequests,
  crossReferencePrefilter,
  type ConveyorResult,
} from './conveyor';
import { dedupeWords } from './dedupe';
import { counts, have } from './have';
import { readDraftFiles } from './input';
import { rewriteSummary, rewriteWords } from './rewrite';
import { verifyEntries, type VerifyTargets } from './verify';
import { applyWordDepth } from './word-depth';
import { writeDistractorsCommand, writerOn } from './write-distractors';
import {
  poolEntriesForAll,
  poolSolverOn,
  poolWriterOn,
  writePoolsCommand,
  type PoolEntry,
} from './write-pools';
import { add, check, edit, flag, retire, type Io } from './writes';

const KINDS = RECORD_KINDS.join('|');

const USAGE = [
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
  '       pnpm content word-depth <review.json> --edition <id> [--apply] [--description <text>]',
].join('\n');

const terminal: Io = {
  print: (line) => {
    console.log(line);
  },
  problem: (line) => {
    console.error(line);
  },
};

/**
 * Imports a content snapshot saved to a file into the
 * content tables through the backend's own command, which reads DATABASE_URL
 * and EDITIONS_DIR (ADR 0090): the import is the backend's, the CLI only names it.
 */
function importIntoDatabase(
  editionId: string,
  { override, snapshot }: { override: boolean; snapshot: string },
): number {
  const args = ['--silent', '--filter', '@slovo/backend', 'import-content', '--edition', editionId];
  // The backend's command runs in its package: name the file from where pnpm ran.
  const cwd = process.env['INIT_CWD'] ?? process.cwd();
  args.push('--snapshot', resolve(cwd, snapshot));
  if (override) args.push('--override');
  const { status } = spawnSync('pnpm', args, { stdio: 'inherit' });
  return status ?? 1;
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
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
  });
  const [command, ...rest] = positionals;
  const editionId = values.edition;
  if (editionId === undefined) {
    console.error(USAGE);
    return 2;
  }
  if (command === 'import' && rest.length === 0 && values.snapshot !== undefined) {
    return importIntoDatabase(editionId, {
      override: values.override === true,
      snapshot: values.snapshot,
    });
  }
  if (command === 'blind-check' && !(values.drafts !== undefined && rest.length > 0)) {
    return runBlindCheck(editionId, rest, values);
  }
  if (command === 'write-distractors' && rest.length > 0 !== (values.all === true)) {
    return runWriteDistractors(editionId, rest, values);
  }
  if (command === 'write-pools' && rest.length > 0 !== (values.all === true)) {
    return runWritePools(editionId, rest, values);
  }
  if (command === 'conveyor' && rest.length === 1 && rest[0] === 'words') {
    return runConveyor(editionId, values);
  }
  if (command === 'forms' && rest.length === 1 && rest[0] !== undefined) {
    const cwd = process.env['INIT_CWD'] ?? process.cwd();
    const read = readDraftFiles(resolve(cwd, rest[0]));
    if (!read.ok) {
      for (const problem of read.problems) terminal.problem(problem);
      return 1;
    }
    const headwords = await loadHeadwords({
      cacheDir: values.cache === undefined ? defaultCacheDir() : resolve(cwd, values.cache),
      download: fetchBytes,
      log: (line) => {
        terminal.problem(line);
      },
    });
    for (const line of formReport(read.drafts, formSuggester(headwords))) terminal.print(line);
    return 0;
  }
  if (command === 'games' && rest.length === 1 && rest[0] !== undefined) {
    const cwd = process.env['INIT_CWD'] ?? process.cwd();
    const read = readDraftFiles(resolve(cwd, rest[0]));
    if (!read.ok) {
      for (const problem of read.problems) terminal.problem(problem);
      return 1;
    }
    const edition = await editionWithSnapshot(editionId, values.snapshot, cwd);
    if (typeof edition === 'number') return edition;
    const lines = gameReport({
      drafts: read.drafts,
      live: edition.entries().words.map(({ entry }) => entry),
      // The Core reads the config as authored, before its contract fills it in.
      edition: inEffectWithoutRules(
        loadShippedEdition(JSON.parse(readFileSync(edition.path('config'), 'utf8'))),
      ),
    });
    for (const line of lines) terminal.print(line);
    return 0;
  }
  if (command === 'gate' && rest.length === 1 && rest[0] !== undefined) {
    return runGate(editionId, rest[0], values);
  }
  if (command === 'rewrite' && rest.length === 1 && rest[0] !== undefined) {
    return runRewrite(editionId, rest[0], values);
  }
  if (command === 'verify' && rest.length > 0 !== (values.changed !== undefined)) {
    const cwd = process.env['INIT_CWD'] ?? process.cwd();
    // Drafts alone need no records: the Edition opens from its config, with no snapshot.
    const draftsOnly =
      values.changed === undefined && rest.every((name) => existsSync(resolve(cwd, name)));
    const edition = draftsOnly
      ? opened(() =>
          openEditionWithoutRecords(process.env['SLOVO_EDITIONS_DIR'] ?? EDITIONS_DIR, editionId),
        )
      : await editionWithSnapshot(editionId, values.snapshot, cwd);
    if (typeof edition === 'number') return edition;
    const targets = verifyTargets(values.changed, rest, editionId, cwd);
    if (targets === null) return 2;
    return verifyEntries({
      edition,
      targets,
      bookFile: values.book === undefined ? undefined : resolve(cwd, values.book),
      client: politeClient(values.cache),
      cwd,
      print: (line) => {
        terminal.print(line);
      },
      problem: (line) => {
        terminal.problem(line);
      },
    });
  }
  if (command === 'word-depth' && rest.length === 1 && rest[0] !== undefined) {
    const api = apiFromEnv((line) => {
      terminal.problem(line);
    });
    return api === undefined
      ? 1
      : applyWordDepth(
          api,
          {
            editionId,
            file: resolve(process.env['INIT_CWD'] ?? process.cwd(), rest[0]),
            apply: values.apply === true,
            description: values.description,
          },
          terminal,
        );
  }
  if (command === 'dedupe' && rest.length === 1 && rest[0] === 'words') {
    const api = apiFromEnv((line) => {
      terminal.problem(line);
    });
    return api === undefined
      ? 1
      : dedupeWords(api, { editionId, apply: values.apply === true }, terminal);
  }
  const [kindName, ...args] = rest;
  const kind = recordKind(kindName);
  const api =
    kind === undefined && !['have', 'counts'].includes(command ?? '')
      ? undefined
      : apiFromEnv((line) => {
          terminal.problem(line);
        });
  if (command === 'have' && rest.length === 0) {
    const only = values.kind === undefined ? undefined : recordKind(values.kind);
    if (values.kind !== undefined && only === undefined) return usage();
    return api === undefined ? 1 : have(api, { editionId, kind: only }, terminal);
  }
  if (command === 'counts' && rest.length === 0) {
    return api === undefined ? 1 : counts(api, { editionId }, terminal);
  }
  if (kind === undefined) return usage();
  const [first, second] = args;
  if (command === 'add' && args.length === 1 && first !== undefined) {
    return api === undefined
      ? 1
      : add(api, { editionId, kind, path: here(first), description: values.description }, terminal);
  }
  if (command === 'edit' && args.length === 2 && first !== undefined && second !== undefined) {
    return api === undefined
      ? 1
      : edit(
          api,
          { editionId, kind, id: first, file: here(second), description: values.description },
          terminal,
        );
  }
  const replacedBy = values['replaced-by'];
  // Only the retire of a Word names the Word that replaces it (ADR 0214).
  if (replacedBy !== undefined && (command !== 'retire' || kind !== 'word')) return usage();
  if (command === 'retire' && args.length === 1 && first !== undefined) {
    return api === undefined
      ? 1
      : retire(
          api,
          { editionId, kind, id: first, replacedBy, description: values.description },
          terminal,
        );
  }
  if (
    command === 'flag' &&
    args.length === 1 &&
    first !== undefined &&
    values.reason !== undefined
  ) {
    const reason = values.reason;
    return api === undefined ? 1 : flag(api, { editionId, kind, id: first, reason }, terminal);
  }
  if (command === 'check' && args.length === 1 && first !== undefined) {
    const edition = openedEdition(editionId);
    if (typeof edition === 'number') return edition;
    if (api === undefined) return 1;
    const path = here(first);
    const today = new Date();
    return check(api, { editionId, kind, path, config: edition.config, today }, terminal);
  }
  return usage();
}

/** The git-ignored folder of the conveyor's runs, beside the sourcing tool's other review output. */
const CONVEYOR_REVIEW = fileURLToPath(new URL('../../sourcing/review/conveyor/', import.meta.url));

/** The keys file of the machine: the conveyor reads its token and backend URL from it. */
const KEYS_FILE = join(homedir(), 'projects', 'SLOVO', '.env');

/**
 * `conveyor words`: the Word conveyor until `--target` Words are held in the
 * Content queue. Ctrl-C finishes the current stage and stops; a second
 * Ctrl-C quits at once. It exits 0 when done, 1 when it stopped (it printed
 * how to resume), 2 on bad input or when another conveyor holds the lock.
 */
async function runConveyor(
  editionId: string,
  options: {
    target?: string;
    chunk?: string;
    rounds?: string;
    pos?: string;
    rarity?: string;
    letters?: string;
    exclude?: string[];
  },
): Promise<number> {
  const target = wholeOption('target', options.target, 0, 1);
  const cwd = process.env['INIT_CWD'] ?? process.cwd();
  const excludeLists: string[] = [];
  for (const file of options.exclude ?? []) {
    const path = resolve(cwd, file);
    if (!existsSync(path)) {
      console.error(`--exclude: no file ${path}`);
      return 2;
    }
    excludeLists.push(readFileSync(path, 'utf8'));
  }
  const chunk = wholeOption('chunk', options.chunk, 25, 1);
  const rounds = wholeOption('rounds', options.rounds, 2, 0);
  if (target === undefined || chunk === undefined || rounds === undefined) return 2;
  if (existsSync(KEYS_FILE)) {
    for (const [key, value] of Object.entries(parseEnv(readFileSync(KEYS_FILE, 'utf8')))) {
      if (['SLOVO_AGENT_TOKEN', 'SLOVO_API_URL'].includes(key) && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
  const api = apiFromEnv((line) => {
    terminal.problem(line);
  });
  if (api === undefined) return 2;
  const edition = openedEdition(editionId);
  if (typeof edition === 'number') return edition;
  const log = (line: string) => {
    terminal.problem(line);
  };
  const cacheDir = defaultCacheDir();
  // Many waves on one host each keep a longer interval: `$SLOVO_POLITE_INTERVAL_MS`.
  const interval = politeInterval(process.env[POLITE_INTERVAL_ENV]);
  // Every page request of the run, sourcing and verify alike, is counted for its metrics.
  const counted = countRequests(fetchPage);
  const sources = await conveyorSources({
    cacheDir,
    download: fetchBytes,
    fetch: counted.fetch,
    clock: systemClock,
    minIntervalMs: interval,
    log,
  });
  let stop = false;
  process.on('SIGINT', () => {
    if (stop) process.exit(130);
    stop = true;
    log('Ctrl-C: the current stage finishes, then the run stops (Ctrl-C again quits at once).');
  });
  const editionsDir = process.env['SLOVO_EDITIONS_DIR'] ?? EDITIONS_DIR;
  const result: ConveyorResult = await conveyWords({
    editionId,
    target,
    chunk,
    rounds,
    pos: options.pos,
    rarity: options.rarity,
    reviewDir: CONVEYOR_REVIEW,
    ports: {
      clock: systemClock,
      fetch: counted.fetch,
      requests: counted.counts,
      cacheDir,
      minIntervalMs: interval,
      model: subscriptionModel(WRITER_MODEL),
      api,
      edition: {
        config: edition.config,
        // The Core reads the config as authored, before its contract fills it in.
        games: inEffectWithoutRules(
          loadShippedEdition(JSON.parse(readFileSync(edition.path('config'), 'utf8'))),
        ),
        suggest: formSuggester(sources.headwords),
      },
      pick: (request) =>
        sources.pick({
          ...request,
          excludeLists,
          letters: options.letters,
          alphabet: edition.config.languageTraits.alphabet,
          seed: Math.floor(Math.random() * 2 ** 31),
        }),
      prefilter: crossReferencePrefilter(sources.sumArticle),
      sumArticle: sources.sumArticle,
      source: ({ list, outDir, snapshot }) =>
        sources.source({
          list,
          outDir,
          edition: openEditionWithSnapshot(editionsDir, editionId, snapshot),
        }),
      log,
      stopRequested: () => stop,
    },
  });
  if (result.outcome === 'locked') {
    terminal.problem(result.message);
    return 2;
  }
  terminal.print(
    `Run ${result.run}: ${result.outcome === 'done' ? result.reason : `stopped (${result.reason})`}, ${String(result.held)} Word(s) held.`,
  );
  return result.outcome === 'done' ? 0 : 1;
}

/** The polite client of the sourcing tool, over its shared cache or the `--cache` named. */
function politeClient(cache: string | undefined): PoliteClient {
  return new PoliteClient(
    fetchPage,
    systemClock,
    cache === undefined ? defaultCacheDir() : here(cache),
    politeInterval(process.env[POLITE_INTERVAL_ENV]),
    (line) => {
      terminal.problem(line);
    },
  );
}

/**
 * `gate`: one verdict per Word draft of the folder, to `gate.json` beside
 * the folder unless `--out` names another file. Sourced drafts are verified
 * against their pages; rewritten ones go through forms, check, games and have
 * against the content snapshot. It exits 0 whatever the verdicts, 1 or 2 on
 * a tool error.
 */
async function runGate(
  editionId: string,
  folder: string,
  options: { sourced?: boolean; snapshot?: string; cache?: string; out?: string },
): Promise<number> {
  const drafts = here(folder);
  if (!existsSync(drafts) || !statSync(drafts).isDirectory()) {
    console.error(`${folder}: not a drafts folder`);
    return 2;
  }
  const out = options.out === undefined ? join(dirname(drafts), 'gate.json') : here(options.out);
  if (options.sourced === true) {
    const result = await gate({
      mode: 'sourced',
      folder: drafts,
      out,
      client: politeClient(options.cache),
      // Drafts `source:words` read from the pinned СУМ-11 dump are verified against it, as in the conveyor.
      sumArticle: await loadSumArticles({
        cacheDir: options.cache === undefined ? defaultCacheDir() : here(options.cache),
        download: fetchBytes,
        log: (line) => {
          terminal.problem(line);
        },
      }),
    });
    return printGate(result);
  }
  const cwd = process.env['INIT_CWD'] ?? process.cwd();
  const snapshot = await contentSnapshot({
    editionId,
    file: options.snapshot === undefined ? undefined : here(options.snapshot),
    apiUrl: process.env['SLOVO_API_URL'],
  });
  if (!snapshot.ok) {
    console.error(snapshot.error);
    return 2;
  }
  const edition = opened(() =>
    openEditionWithSnapshot(
      process.env['SLOVO_EDITIONS_DIR'] ?? EDITIONS_DIR,
      editionId,
      snapshot.snapshot,
    ),
  );
  if (typeof edition === 'number') return edition;
  const headwords = await loadHeadwords({
    cacheDir: options.cache === undefined ? defaultCacheDir() : resolve(cwd, options.cache),
    download: fetchBytes,
    log: (line) => {
      terminal.problem(line);
    },
  });
  const result = await gate({
    mode: 'rewritten',
    folder: drafts,
    out,
    config: edition.config,
    // The Core reads the config as authored, before its contract fills it in.
    edition: inEffectWithoutRules(
      loadShippedEdition(JSON.parse(readFileSync(edition.path('config'), 'utf8'))),
    ),
    snapshot: snapshot.snapshot,
    suggest: formSuggester(headwords),
    today: new Date(),
  });
  return printGate(result);
}

/**
 * `rewrite`: the model step on the drafts folder, on the subscription
 * through a lean `claude -p` (the writer model unless `--writer` names
 * another). A sourced `--gate` report names the drafts to rewrite, a
 * rewritten one the drafts to fix. It exits 0 whatever the outcomes, 1 or 2
 * on a tool error.
 */
async function runRewrite(
  editionId: string,
  folder: string,
  options: { gate?: string; writer?: string },
): Promise<number> {
  const drafts = here(folder);
  if (!existsSync(drafts) || !statSync(drafts).isDirectory()) {
    console.error(`${folder}: not a drafts folder`);
    return 2;
  }
  const edition = openedEdition(editionId);
  if (typeof edition === 'number') return edition;
  const result = await rewriteWords({
    folder: drafts,
    config: edition.config,
    model: subscriptionModel(options.writer ?? WRITER_MODEL),
    gate: options.gate === undefined ? undefined : readGateReport(here(options.gate)),
    today: new Date(),
  });
  if (!result.ok) {
    for (const problem of result.problems) terminal.problem(problem);
    return 1;
  }
  for (const line of rewriteSummary(result)) terminal.print(line);
  return 0;
}

/** The gate's summary, or the problems that kept it from reading the drafts. */
function printGate(result: Awaited<ReturnType<typeof gate>>): number {
  if (!result.ok) {
    for (const problem of result.problems) terminal.problem(problem);
    return 1;
  }
  for (const line of result.summary) terminal.print(line);
  return 0;
}

/** Where the reports go unless `--out` says otherwise: git-ignored, beside the sourcing drafts. */
const BLIND_CHECK_OUT = fileURLToPath(
  new URL('../../sourcing/review/blind-check/', import.meta.url),
);

/**
 * `blind-check`: the guards first (the solver is not the writer, the key is
 * set), then the Corrections (drafts, the named ids, or every live one with
 * own Distractors), the run, the two reports and the summary; exit 1 when any
 * Correction gives an error verdict.
 */
async function runBlindCheck(
  editionId: string,
  ids: readonly string[],
  options: ModelOptions & { snapshot?: string; out?: string; drafts?: string },
): Promise<number> {
  const models = modelGuards(options, 'the blind check');
  if (typeof models === 'number') return models;
  const { solverModel, seed } = models;
  const items = await blindCheckItems(editionId, ids, options);
  if (typeof items === 'number') return items;
  if (items.length === 0) {
    console.error('No Correction with own Distractors to check');
    return 1;
  }
  const run = await blindCheck(items, {
    solver: models.solver,
    random: seededRandom(seed),
    onResult: (result) => {
      terminal.problem(`${result.item.id}: ${result.verdict}`);
    },
  });
  const out = options.out === undefined ? BLIND_CHECK_OUT : here(options.out);
  mkdirSync(out, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replaceAll(':', '-')
    .replace(/\.\d+Z$/, 'Z');
  const report = { solverModel, seed };
  writeFileSync(join(out, `${stamp}.md`), markdownReport(run, report));
  writeFileSync(join(out, `${stamp}.json`), jsonReport(run, report));
  terminal.print(summaryLine(run, solverModel));
  terminal.print(`Report: ${join(out, `${stamp}.md`)}`);
  return run.results.some((result) => result.verdict === 'error') ? 1 : 0;
}

interface ModelOptions {
  solver?: string;
  writer?: string;
  seed?: string;
  via?: string;
}

/**
 * The guards both model commands share, before anything is read: the solver
 * is not the writer, the backend is known, the API key is set on `--via api`,
 * the seed is whole. The exit code, said why, when one fails.
 */
function modelGuards(
  options: ModelOptions,
  what: string,
):
  | {
      solverModel: string;
      writerModel: string;
      via: Via;
      apiKey: string;
      seed: number;
      solver: ReturnType<typeof solverOn>;
    }
  | number {
  const solverModel = options.solver ?? SOLVER_MODEL;
  const writerModel = options.writer ?? WRITER_MODEL;
  if (solverModel === writerModel) {
    console.error(`the solver must not be the writer model ${writerModel}`);
    return 2;
  }
  const via = options.via ?? 'subscription';
  if (!isVia(via)) {
    console.error(`--via must be one of ${VIA.join(', ')}, not ${via}`);
    return 2;
  }
  const apiKey = process.env['ANTHROPIC_API_KEY'] ?? '';
  if (via === 'api' && apiKey === '') {
    console.error(
      `ANTHROPIC_API_KEY is not set: ${what} with --via api asks the models on the API.`,
    );
    return 2;
  }
  const seed = Number(options.seed ?? '1');
  if (!Number.isInteger(seed)) {
    console.error(`--seed must be a whole number, not ${options.seed ?? ''}`);
    return 2;
  }
  return {
    solverModel,
    writerModel,
    via,
    apiKey,
    seed,
    solver: solverOn(modelVia(via, solverModel, apiKey)),
  };
}

/** Where `write-distractors` writes unless `--out` says otherwise: git-ignored, beside the sourcing drafts. */
const WRITE_DISTRACTORS_OUT = fileURLToPath(
  new URL('../../sourcing/review/write-distractors/', import.meta.url),
);

/** A whole number of at least `least` for an option, or undefined, said why. */
function wholeOption(name: string, value: string | undefined, fallback: number, least: number) {
  const number = Number(value ?? String(fallback));
  if (Number.isInteger(number) && number >= least) return number;
  console.error(
    `--${name} must be a whole number of at least ${String(least)}, not ${value ?? ''}`,
  );
  return undefined;
}

/**
 * `write-distractors`: the guards, then the Corrections (those named, or
 * every live one with `--all`) of the content snapshot, and the batches.
 * It never writes to the content database.
 */
async function runWriteDistractors(
  editionId: string,
  ids: readonly string[],
  options: ModelOptions & { snapshot?: string; out?: string; batch?: string; rounds?: string },
): Promise<number> {
  const models = modelGuards(options, 'write-distractors');
  if (typeof models === 'number') return models;
  const batch = wholeOption('batch', options.batch, 20, 1);
  const rounds = wholeOption('rounds', options.rounds, 2, 0);
  if (batch === undefined || rounds === undefined) return 2;
  const snapshot = await contentSnapshot({
    editionId,
    file: options.snapshot === undefined ? undefined : here(options.snapshot),
    apiUrl: process.env['SLOVO_API_URL'],
  });
  if (!snapshot.ok) {
    console.error(snapshot.error);
    return 2;
  }
  const { corrections } = snapshot.snapshot;
  const missing = ids.filter((id) => !corrections.some((correction) => correction.id === id));
  if (missing.length > 0) {
    console.error(`No Correction ${missing.join(', ')} in the snapshot`);
    return 1;
  }
  const chosen =
    ids.length > 0
      ? corrections.filter((correction) => ids.includes(correction.id))
      : corrections.filter((correction) => !correction.retired);
  const stamp = new Date()
    .toISOString()
    .replaceAll(':', '-')
    .replace(/\.\d+Z$/, 'Z');
  return writeDistractorsCommand(
    chosen.map((correction) => ({ record: correction, origin: correction.id })),
    {
      writer: writerOn(modelVia(models.via, models.writerModel, models.apiKey)),
      solver: models.solver,
      writerModel: models.writerModel,
      solverModel: models.solverModel,
      random: seededRandom(models.seed),
      rounds,
      batch,
      out: options.out === undefined ? join(WRITE_DISTRACTORS_OUT, stamp) : here(options.out),
      io: terminal,
      checkedOn: kyivDay(),
    },
  );
}

/** Today in Kyiv as YYYY-MM-DD (the Swedish locale writes dates so): the day a check is marked with. */
const kyivDay = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });

/** Where `write-pools` writes unless `--out` says otherwise: git-ignored, beside the sourcing drafts. */
const WRITE_POOLS_OUT = fileURLToPath(
  new URL('../../sourcing/review/write-pools/', import.meta.url),
);

/**
 * `write-pools`: the guards, then the Words or Idioms (those named, or every
 * live one of `--kind` but the place-name Idioms with `--all`) of the content snapshot, their
 * candidates by the Core's own order, and the batches. It never writes to
 * the content database.
 */
async function runWritePools(
  editionId: string,
  ids: readonly string[],
  options: ModelOptions & { snapshot?: string; out?: string; batch?: string; kind?: string },
): Promise<number> {
  const kind = options.kind === 'word' || options.kind === 'idiom' ? options.kind : undefined;
  if (ids.length === 0 && kind === undefined) {
    console.error(
      `write-pools --all needs --kind word or --kind idiom, not ${options.kind ?? 'none'}`,
    );
    return 2;
  }
  const models = modelGuards(options, 'write-pools');
  if (typeof models === 'number') return models;
  const batch = wholeOption('batch', options.batch, 20, 1);
  if (batch === undefined) return 2;
  const cwd = process.env['INIT_CWD'] ?? process.cwd();
  const edition = await editionWithSnapshot(editionId, options.snapshot, cwd);
  if (typeof edition === 'number') return edition;
  const { words, idioms } = edition.entries();
  const all: PoolEntry[] = [...words, ...idioms].map(({ entry }) => entry);
  const missing = ids.filter((id) => !all.some((entry) => entry.id === id));
  if (missing.length > 0) {
    console.error(`No Word or Idiom ${missing.join(', ')} in the snapshot`);
    return 1;
  }
  const chosen =
    ids.length > 0
      ? all.filter((entry) => ids.includes(entry.id))
      : kind === undefined
        ? []
        : poolEntriesForAll(all, kind);
  // The Core reads the config as authored, before its contract fills it in.
  const comparison = inEffectWithoutRules(
    loadShippedEdition(JSON.parse(readFileSync(edition.path('config'), 'utf8'))),
  );
  const stamp = new Date()
    .toISOString()
    .replaceAll(':', '-')
    .replace(/\.\d+Z$/, 'Z');
  return writePoolsCommand(chosen, {
    writer: poolWriterOn(modelVia(models.via, models.writerModel, models.apiKey)),
    solver: poolSolverOn(modelVia(models.via, models.solverModel, models.apiKey)),
    // One seeded random per window, so every window of an Entry reads the same order.
    candidates: (asked, skip, count) => {
      const random = seededRandom(models.seed);
      return poolCandidates({
        asked,
        entries: all,
        edition: comparison,
        random: { next: random },
        skip,
        count,
      });
    },
    writerModel: models.writerModel,
    solverModel: models.solverModel,
    batch,
    out: options.out === undefined ? join(WRITE_POOLS_OUT, stamp) : here(options.out),
    io: terminal,
    known: all,
    checkedOn: kyivDay(),
  });
}

/** The Corrections `blind-check` asks about; the exit code, said why, when they cannot be read. */
async function blindCheckItems(
  editionId: string,
  ids: readonly string[],
  { drafts, snapshot: file }: { drafts?: string; snapshot?: string },
): Promise<BlindItem[] | number> {
  const records: { record: unknown; origin: string }[] = [];
  if (drafts !== undefined) {
    const read = readDraftFiles(here(drafts));
    if (!read.ok) {
      for (const problem of read.problems) terminal.problem(problem);
      return 1;
    }
    records.push(...read.drafts.map(({ draft, file: origin }) => ({ record: draft, origin })));
  } else {
    const snapshot = await contentSnapshot({
      editionId,
      file: file === undefined ? undefined : here(file),
      apiUrl: process.env['SLOVO_API_URL'],
    });
    if (!snapshot.ok) {
      console.error(snapshot.error);
      return 2;
    }
    const { corrections } = snapshot.snapshot;
    if (ids.length > 0) {
      const missing = ids.filter((id) => !corrections.some((correction) => correction.id === id));
      if (missing.length > 0) {
        console.error(`No Correction ${missing.join(', ')} in the snapshot`);
        return 1;
      }
    }
    const chosen =
      ids.length > 0
        ? corrections.filter((correction) => ids.includes(correction.id))
        : corrections.filter((correction) => !correction.retired);
    records.push(...chosen.map((correction) => ({ record: correction, origin: correction.id })));
  }
  const items: BlindItem[] = [];
  const problems: string[] = [];
  for (const { record, origin } of records) {
    const parsed = blindItem(record, origin);
    if (parsed.kind === 'item') items.push(parsed.item);
    if (parsed.kind === 'problem') problems.push(parsed.problem);
  }
  for (const problem of problems) terminal.problem(problem);
  return problems.length > 0 ? 1 : items;
}

/** A path the command names, from where it was run. */
function here(path: string): string {
  return resolve(process.env['INIT_CWD'] ?? process.cwd(), path);
}

function usage(): number {
  console.error(USAGE);
  return 2;
}

/** The Edition folder, for its config alone; the exit code when it does not open. */
function openedEdition(editionId: string): EditionFolder | number {
  return opened(() =>
    openEditionWithoutRecords(process.env['SLOVO_EDITIONS_DIR'] ?? EDITIONS_DIR, editionId),
  );
}

/**
 * The Edition with the records of its content snapshot: the `--snapshot`
 * file, else the backend's at `$SLOVO_API_URL` (ADR 0090); the exit code when
 * neither gives one or the Edition does not open.
 */
async function editionWithSnapshot(
  editionId: string,
  file: string | undefined,
  cwd: string,
): Promise<EditionFolder | number> {
  const snapshot = await contentSnapshot({
    editionId,
    file: file === undefined ? undefined : resolve(cwd, file),
    apiUrl: process.env['SLOVO_API_URL'],
  });
  if (!snapshot.ok) {
    console.error(snapshot.error);
    return 2;
  }
  return opened(() =>
    openEditionWithSnapshot(
      process.env['SLOVO_EDITIONS_DIR'] ?? EDITIONS_DIR,
      editionId,
      snapshot.snapshot,
    ),
  );
}

/** The Edition `open` opens; the exit code, said why, when it does not open. */
function opened(open: () => EditionFolder): EditionFolder | number {
  try {
    return open();
  } catch (error) {
    if (!(error instanceof EditionFolderError)) throw error;
    console.error(error.message);
    return error.reason === 'unknown' ? 2 : 1;
  }
}

/** The Entries `verify` checks: those named, or those changed since an earlier snapshot. */
function verifyTargets(
  changed: string | undefined,
  names: readonly string[],
  editionId: string,
  cwd: string,
): VerifyTargets | null {
  if (changed === undefined) return { kind: 'named', names };
  const since = earlierSnapshot(changed, editionId, cwd);
  return since === null ? null : { kind: 'changed', since, name: changed };
}

/** The earlier snapshot of the Edition `--changed` names; null, said why, when it is none. */
function earlierSnapshot(file: string, editionId: string, cwd: string): ContentSnapshot | null {
  try {
    const snapshot = readSnapshotFile(resolve(cwd, file));
    if (snapshot.editionId === editionId) return snapshot;
    console.error(`${file}: The snapshot is of Edition ${snapshot.editionId}, not ${editionId}`);
    return null;
  } catch (error) {
    console.error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

process.exitCode = await main();
