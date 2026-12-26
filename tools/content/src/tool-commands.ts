/**
 * The tool commands of the CLI (./cli.ts): forms, games, gate, rewrite,
 * verify, word-depth, subcategories, dedupe, the model commands and the conveyor. The CLI
 * imports this module only for them, so the write commands an agent runs
 * most load none of the sourcing tool or the model clients.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { parseEnv } from 'node:util';

import {
  EDITIONS_DIR,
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

import { apiFromEnv } from './api';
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
import { readDraftFiles } from './input';
import { rewriteSummary, rewriteWords } from './rewrite';
import { verifyEntries, type VerifyTargets } from './verify';
import { setSubcategories } from './subcategories';
import { applyWordDepth } from './word-depth';
import { writeDistractorsCommand, writerOn } from './write-distractors';
import {
  poolEntriesForAll,
  poolSolverOn,
  poolWriterOn,
  writePoolsCommand,
  type PoolEntry,
} from './write-pools';
import { here, opened, openedEdition, terminal, usage, type CliValues } from './cli-shared';

/** Runs the tool command `command`; usage, exit 2, when its arguments do not fit it. */
export async function runTool(
  command: string,
  rest: readonly string[],
  values: CliValues,
  editionId: string,
): Promise<number> {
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
  if (command === 'subcategories' && rest.length === 1 && rest[0] !== undefined) {
    const edition = openedEdition(editionId);
    if (typeof edition === 'number') return edition;
    const api = apiFromEnv((line) => {
      terminal.problem(line);
    });
    return api === undefined
      ? 1
      : setSubcategories(
          api,
          {
            editionId,
            file: here(rest[0]),
            config: edition.config,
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
