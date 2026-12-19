/**
 * The Word conveyor's run metrics (#2662), read back from the run's state
 * file (./conveyor-state.ts), so a resumed run counts nothing twice: what a
 * stage made (Lemmas, drafts, verdicts, held Words) is counted once per
 * chunk, from the last line that says it; what a stage spent (requests,
 * tokens, wall time) is summed over the lines, since each line is spent once.
 *
 * Per run: `metrics.json` in the run's folder, rewritten after each chunk and
 * each session; one row per finished run in the review folder's `history.tsv`;
 * one summary line per chunk.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import {
  CHUNK_STAGES,
  dropCounts,
  MODEL_PASSES,
  readState,
  runSummary,
  type ChunkStage,
  type ModelPass,
} from './conveyor-state';

export const METRICS_FILE = 'metrics.json';
export const HISTORY_FILE = 'history.tsv';

/** The model calls of a pass and the tokens they were paid for. */
export interface Tokens {
  readonly calls: number;
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

/** The verdicts of a gate, and its fix flags and drop reasons by `<verdict>: <reason kind>`. */
export interface Verdicts {
  readonly pass: number;
  readonly fix: number;
  readonly drop: number;
  readonly flags: Readonly<Record<string, number>>;
}

/** What one chunk, or the whole run, cost and yielded. */
export interface StageMetrics {
  /** Candidate Lemmas picked. */
  readonly picked: number;
  /** Lemmas the pre-filter dropped before any request. */
  readonly prefilter: number;
  /** Lemmas the model's obvious check dropped before any request. */
  readonly obvious: number;
  /** What `source:words` made: Lemmas read, drafts ready and not, Lemmas with no draft. */
  readonly sourced: {
    readonly lemmas: number;
    readonly ready: number;
    readonly incomplete: number;
    readonly failed: number;
  };
  /** The polite client's requests of `source:words` and `verify`. */
  readonly requests: {
    readonly network: number;
    readonly cached: number;
    readonly backoffs: number;
  };
  readonly model: Readonly<Record<ModelPass, Tokens>>;
  /** `verify` on the sourced drafts, and every gate round of the rewritten ones summed. */
  readonly verdicts: { readonly sourced: Verdicts; readonly rewritten: Verdicts };
  /** Fix rounds summed over drafts: one per `fix` verdict of a rewritten gate. */
  readonly fixRounds: number;
  /** Drafts added to a held Batch. */
  readonly held: number;
  /** Drops by `<stage>: <reason kind>`. */
  readonly dropped: Readonly<Record<string, number>>;
  /** The wall time of each stage, from the session that finished it; the two lanes overlap. */
  readonly stageMs: Readonly<Record<ChunkStage, number>>;
}

export interface RunMetrics extends StageMetrics {
  readonly run: string;
  readonly editionId: string;
  readonly target: number;
  /** Why the run ended; null while it has not. */
  readonly ended: 'target' | 'no-candidates' | null;
  readonly chunks: Readonly<Record<string, StageMetrics>>;
  /** The network requests of every session by page kind (`countRequests`). */
  readonly requestsByPage: Readonly<Record<string, number>>;
  /** The sessions' wall time summed, without the time between them. */
  readonly wallMs: number;
  readonly rates: {
    /** Held Words per picked candidate. */
    readonly yieldPercent: number;
    /** Ready drafts per Lemma `source:words` read. */
    readonly readyPercent: number;
    /** Network requests per ready draft and per held Word. */
    readonly requestsPerReady: number;
    readonly requestsPerHeld: number;
    /** Every token of every pass per held Word. */
    readonly tokensPerHeld: number;
    /** Fix rounds per draft that reached the gate of the rewritten drafts. */
    readonly fixRoundsPerDraft: number;
    readonly heldPerHour: number;
  };
}

const NO_TOKENS: Tokens = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const NO_VERDICTS: Verdicts = { pass: 0, fix: 0, drop: 0, flags: {} };

function emptyStage(): Mutable {
  return {
    picked: 0,
    prefilter: 0,
    obvious: 0,
    sourced: { lemmas: 0, ready: 0, incomplete: 0, failed: 0 },
    requests: { network: 0, cached: 0, backoffs: 0 },
    model: perPass(() => NO_TOKENS),
    verdicts: { sourced: NO_VERDICTS, rewritten: NO_VERDICTS },
    fixRounds: 0,
    held: 0,
    dropped: {},
    stageMs: perStage(() => 0),
  };
}

function perPass<T>(make: (pass: ModelPass) => T): Record<ModelPass, T> {
  return {
    obvious: make('obvious'),
    rewrite: make('rewrite'),
    sense: make('sense'),
    fix: make('fix'),
  };
}

function perStage<T>(make: (stage: ChunkStage) => T): Record<ChunkStage, T> {
  return {
    picked: make('picked'),
    sourced: make('sourced'),
    verified: make('verified'),
    rewritten: make('rewritten'),
    gated: make('gated'),
    added: make('added'),
  };
}

type Mutable = { -readonly [K in keyof StageMetrics]: StageMetrics[K] };

function addCounts(
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>,
): Record<string, number> {
  const sum: Record<string, number> = { ...a };
  for (const [key, value] of Object.entries(b)) sum[key] = (sum[key] ?? 0) + value;
  return sum;
}

function addTokens(a: Tokens, b: Tokens): Tokens {
  return {
    calls: a.calls + b.calls,
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  };
}

function addVerdicts(a: Verdicts, b: Verdicts): Verdicts {
  return {
    pass: a.pass + b.pass,
    fix: a.fix + b.fix,
    drop: a.drop + b.drop,
    flags: addCounts(a.flags, b.flags),
  };
}

function addStages(a: StageMetrics, b: StageMetrics): Mutable {
  return {
    picked: a.picked + b.picked,
    prefilter: a.prefilter + b.prefilter,
    obvious: a.obvious + b.obvious,
    sourced: {
      lemmas: a.sourced.lemmas + b.sourced.lemmas,
      ready: a.sourced.ready + b.sourced.ready,
      incomplete: a.sourced.incomplete + b.sourced.incomplete,
      failed: a.sourced.failed + b.sourced.failed,
    },
    requests: {
      network: a.requests.network + b.requests.network,
      cached: a.requests.cached + b.requests.cached,
      backoffs: a.requests.backoffs + b.requests.backoffs,
    },
    model: perPass((pass) => addTokens(a.model[pass], b.model[pass])),
    verdicts: {
      sourced: addVerdicts(a.verdicts.sourced, b.verdicts.sourced),
      rewritten: addVerdicts(a.verdicts.rewritten, b.verdicts.rewritten),
    },
    fixRounds: a.fixRounds + b.fixRounds,
    held: a.held + b.held,
    dropped: addCounts(a.dropped, b.dropped),
    stageMs: perStage((stage) => a.stageMs[stage] + b.stageMs[stage]),
  };
}

/** One decimal place. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function ratio(part: number, whole: number): number {
  return whole === 0 ? 0 : part / whole;
}

/** Every token of a pass: input, output and both kinds of cache. */
function passTokens({ input, output, cacheRead, cacheWrite }: Tokens): number {
  return input + output + cacheRead + cacheWrite;
}

/** Every token of every pass. */
export function allTokens(metrics: StageMetrics): number {
  return MODEL_PASSES.reduce((sum, pass) => sum + passTokens(metrics.model[pass]), 0);
}

/** One field of the tokens summed over the passes. */
function summed(metrics: StageMetrics, field: keyof Tokens): number {
  return MODEL_PASSES.reduce((sum, pass) => sum + metrics.model[pass][field], 0);
}

/** The run's metrics, from its state file alone. */
export function runMetrics(runDir: string): RunMetrics {
  const lines = readState(runDir);
  const chunks = new Map<number, Mutable>();
  const of = (chunk: number) => {
    const known = chunks.get(chunk);
    if (known !== undefined) return known;
    const fresh = emptyStage();
    chunks.set(chunk, fresh);
    return fresh;
  };
  const picked = new Map<number, Set<string>>();
  const verdicts = new Map<string, { chunk: number; round: number; verdicts: Verdicts }>();
  const requestsByPage: Record<string, number> = {};
  let wallMs = 0;
  let editionId = '';
  let target = 0;
  let ended: RunMetrics['ended'] = null;
  for (const line of lines) {
    switch (line.kind) {
      case 'run':
        ({ editionId, target } = line);
        break;
      case 'picked':
        picked.set(line.chunk, (picked.get(line.chunk) ?? new Set()).add(line.lemma));
        break;
      case 'stage': {
        const stage = of(line.chunk);
        stage.stageMs = { ...stage.stageMs, [line.stage]: stage.stageMs[line.stage] + line.ms };
        break;
      }
      case 'sourcing': {
        const { lemmas, ready, incomplete, failed } = line;
        of(line.chunk).sourced = { lemmas, ready, incomplete, failed };
        break;
      }
      case 'requests': {
        const stage = of(line.chunk);
        stage.requests = {
          network: stage.requests.network + line.network,
          cached: stage.requests.cached + line.cached,
          backoffs: stage.requests.backoffs + line.backoffs,
        };
        break;
      }
      case 'usage': {
        const stage = of(line.chunk);
        const { calls, input, output, cacheRead, cacheWrite } = line;
        stage.model = {
          ...stage.model,
          [line.pass]: addTokens(stage.model[line.pass], {
            calls,
            input,
            output,
            cacheRead,
            cacheWrite,
          }),
        };
        break;
      }
      case 'verdicts': {
        const { chunk, round, pass, fix, drop, flags } = line;
        verdicts.set(`${String(chunk)}/${String(round)}`, {
          chunk,
          round,
          verdicts: { pass, fix, drop, flags },
        });
        break;
      }
      case 'metrics':
        wallMs += line.ms;
        for (const [kind, n] of Object.entries(line.requests))
          requestsByPage[kind] = (requestsByPage[kind] ?? 0) + n;
        break;
      case 'end':
        ended = line.reason;
        break;
      default:
        break;
    }
  }
  for (const [chunk, lemmas] of picked) of(chunk).picked = lemmas.size;
  for (const { chunk, round, verdicts: counted } of verdicts.values()) {
    const stage = of(chunk);
    if (round === 0) stage.verdicts = { ...stage.verdicts, sourced: counted };
    else {
      stage.verdicts = {
        ...stage.verdicts,
        rewritten: addVerdicts(stage.verdicts.rewritten, counted),
      };
      stage.fixRounds += counted.fix;
    }
  }
  const summary = runSummary(runDir);
  for (const { chunk } of summary.held) of(chunk).held += 1;
  for (const [chunk, stage] of chunks) {
    const dropped = summary.dropped.filter((drop) => drop.chunk === chunk);
    stage.dropped = dropCounts(dropped);
    stage.prefilter = dropped.filter((drop) => drop.stage === 'prefilter').length;
    stage.obvious = dropped.filter((drop) => drop.stage === 'obvious').length;
  }

  const ordered = [...chunks].toSorted(([a], [b]) => a - b);
  const total = ordered.reduce<Mutable>((sum, [, stage]) => addStages(sum, stage), emptyStage());
  const gated = firstRounds(verdicts);
  return {
    run: basename(runDir),
    editionId,
    target,
    ended,
    ...total,
    chunks: Object.fromEntries(ordered.map(([chunk, stage]) => [String(chunk), stage])),
    requestsByPage,
    wallMs,
    rates: {
      yieldPercent: round1(ratio(total.held, total.picked) * 100),
      readyPercent: round1(ratio(total.sourced.ready, total.sourced.lemmas) * 100),
      requestsPerReady: round1(ratio(total.requests.network, total.sourced.ready)),
      requestsPerHeld: round1(ratio(total.requests.network, total.held)),
      tokensPerHeld: round1(ratio(allTokens(total), total.held)),
      fixRoundsPerDraft: round1(ratio(total.fixRounds, gated)),
      heldPerHour: round1(ratio(total.held, wallMs / 3_600_000)),
    },
  };
}

/** The drafts that reached the gate of the rewritten drafts: the verdicts of each chunk's first round. */
function firstRounds(
  verdicts: ReadonlyMap<string, { chunk: number; round: number; verdicts: Verdicts }>,
): number {
  let drafts = 0;
  for (const { round, verdicts: counted } of verdicts.values()) {
    if (round === 1) drafts += counted.pass + counted.fix + counted.drop;
  }
  return drafts;
}

/** Writes the run's `metrics.json` and returns its metrics. */
export function writeMetrics(runDir: string): RunMetrics {
  const metrics = runMetrics(runDir);
  writeFileSync(join(runDir, METRICS_FILE), `${JSON.stringify(metrics, null, 2)}\n`);
  return metrics;
}

/** `1.2k` for 1 234, `41k` for 41 000. */
function thousands(value: number): string {
  if (value < 1000) return String(value);
  const k = value / 1000;
  return `${k < 10 ? k.toFixed(1) : String(Math.round(k))}k`;
}

const minutes = (ms: number) => Math.round(ms / 60_000);

/** `chunk 3: 25 → 6 ready → 5 held, 68 req, 41k tok, 9 min`. */
export function chunkLine(chunk: number, metrics: StageMetrics): string {
  const ms = CHUNK_STAGES.reduce((sum, stage) => sum + metrics.stageMs[stage], 0);
  return `chunk ${String(chunk)}: ${String(metrics.picked)} → ${String(metrics.sourced.ready)} ready → ${String(metrics.held)} held, ${String(metrics.requests.network)} req, ${thousands(allTokens(metrics))} tok, ${String(minutes(ms))} min`;
}

/** `a 3; b 1`, the largest first; a cell of `history.tsv` holds no tab or newline. */
function cell(counts: Readonly<Record<string, number>>): string {
  return Object.entries(counts)
    .toSorted(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([key, value]) => `${key} ${String(value)}`)
    .join('; ')
    .replace(/[\t\n]/gu, ' ');
}

/** The columns of `history.tsv`, in order, and how each reads a run's metrics. */
const COLUMNS: readonly (readonly [string, (metrics: RunMetrics) => string | number])[] = [
  ['run', (m) => m.run],
  ['edition', (m) => m.editionId],
  ['target', (m) => m.target],
  ['ended', (m) => m.ended ?? ''],
  ['chunks', (m) => Object.keys(m.chunks).length],
  ['picked', (m) => m.picked],
  ['prefilter', (m) => m.prefilter],
  ['obvious', (m) => m.obvious],
  ['sourced', (m) => m.sourced.lemmas],
  ['ready', (m) => m.sourced.ready],
  ['incomplete', (m) => m.sourced.incomplete],
  ['failed', (m) => m.sourced.failed],
  ['requests', (m) => m.requests.network],
  ['cached', (m) => m.requests.cached],
  ['backoffs', (m) => m.requests.backoffs],
  ['requests_per_ready', (m) => m.rates.requestsPerReady],
  ['model_calls', (m) => summed(m, 'calls')],
  ['input_tokens', (m) => summed(m, 'input')],
  ['output_tokens', (m) => summed(m, 'output')],
  ['cache_read_tokens', (m) => summed(m, 'cacheRead')],
  ['cache_write_tokens', (m) => summed(m, 'cacheWrite')],
  ['tokens_by_pass', (m) => cell(perPass((pass) => passTokens(m.model[pass])))],
  ['calls_by_pass', (m) => cell(perPass((pass) => m.model[pass].calls))],
  ['fix_rounds', (m) => m.fixRounds],
  ['fix_rounds_per_draft', (m) => m.rates.fixRoundsPerDraft],
  ['gate_pass', (m) => m.verdicts.rewritten.pass],
  ['gate_fix', (m) => m.verdicts.rewritten.fix],
  ['gate_drop', (m) => m.verdicts.rewritten.drop],
  ['gate_flags', (m) => cell(addCounts(m.verdicts.sourced.flags, m.verdicts.rewritten.flags))],
  ['held', (m) => m.held],
  ['yield_percent', (m) => m.rates.yieldPercent],
  ['wall_minutes', (m) => round1(m.wallMs / 60_000)],
  ['held_per_hour', (m) => m.rates.heldPerHour],
  [
    'stage_minutes',
    (m) =>
      cell(
        Object.fromEntries(CHUNK_STAGES.map((stage) => [stage, round1(m.stageMs[stage] / 60_000)])),
      ),
  ],
  ['drops', (m) => cell(m.dropped)],
  ['requests_by_page', (m) => cell(m.requestsByPage)],
];

/**
 * Appends the run's row to the review folder's `history.tsv`, with the header
 * when the file is new; a run that has a row already gets none.
 */
export function appendHistory(reviewDir: string, metrics: RunMetrics): void {
  const file = join(reviewDir, HISTORY_FILE);
  if (existsSync(file)) {
    const runs = readFileSync(file, 'utf8')
      .split('\n')
      .map((row) => row.split('\t')[0]);
    if (runs.includes(metrics.run)) return;
  } else {
    writeFileSync(file, `${COLUMNS.map(([name]) => name).join('\t')}\n`);
  }
  appendFileSync(file, `${COLUMNS.map(([, read]) => String(read(metrics))).join('\t')}\n`);
}
