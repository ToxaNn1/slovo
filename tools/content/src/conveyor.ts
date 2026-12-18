/**
 * The Word conveyor (spec #2658): one local run, in chunks, from candidate
 * Lemmas to held Batches in the Content queue, with no wave branch, no
 * implementer session and no manual step.
 *
 * Per chunk: pick (`source:lemmas`, leaving out every Lemma an earlier run
 * picked and every Lemma a held Word draft of the Content queue drafts) → the pre-filter (СУМ-11 dump cross-references dropped offline) → `source:words` with
 * the Category `?` → `verify` (the sourced gate) → the model step → the gate
 * of the rewritten drafts → back to the model step for its `fix` drafts, at
 * most `rounds` times → one held Batch, `conveyor <run> chunk <k>`.
 *
 * Two lanes: the fetching lane (pick, source, verify) works on chunk k+1
 * while the model lane (rewrite, gate, add) works on chunk k, and only one
 * chunk is ever fetched at a time, so the shared throttle of the polite
 * client is the only fetch rate. Every stage appends to the run's state file
 * (./conveyor-state.ts); a stopped run resumes after the last stage each
 * chunk reached, and a chunk's Batch is opened once and its records are
 * checked against the Batch before any is written again. A lock in the
 * shared cache allows one conveyor per machine. Nothing is published: every
 * write is a Draft of a held Batch (ADR 0220).
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';

import type { ApiClient, ContentSnapshot } from '@slovo/contracts/api';
import type { EditionConfig } from '@slovo/contracts';
import { ORPCError } from '@slovo/contracts/api';
import {
  POLITE_INTERVAL_MS,
  PoliteClient,
  type Clock,
  type Fetch,
  type Flag,
  type SourcingResult,
  sumCrossReference,
  type SumArticle,
} from '@slovo/sourcing';

import { refusalLines } from './api';
import type { Model } from './backends';
import { obviousLemmas, senseFlags } from './checks';
import { heldWordLemmas } from './dedupe';
import type { Suggest } from './forms';
import { gate, type GateReport, type GateRequest, type GateVerdict } from './gate';
import { readDraftFiles, withoutId, type Draft } from './input';
import { OWN_SOURCE, rewriteWords } from './rewrite';
import { appendHistory, chunkLine, writeMetrics } from './conveyor-metrics';
import {
  appendState,
  CHUNK_STAGES,
  dropCounts,
  reasonKind,
  runSummary as summaryOf,
  pickedLemmas,
  readState,
  runDirs,
  runState,
  type ChunkStage,
  type LemmaStage,
  type ModelPass,
  type NewLine,
  type RunState,
} from './conveyor-state';

export { runSummary, type RunSummary } from './conveyor-state';
export { runMetrics, type RunMetrics } from './conveyor-metrics';

/** Picks a chunk's candidates as `source:lemmas` does: its list text, `<lemma> ? <rarity>` per line. */
export type Picker = (request: {
  readonly count: number;
  readonly pos: string | undefined;
  readonly rarity: string | undefined;
  /** Every Lemma a conveyor run picked before. */
  readonly exclude: ReadonlySet<string>;
  readonly snapshot: ContentSnapshot;
}) => Promise<{ ok: true; list: string } | { ok: false; errors: readonly string[] }>;

/** The existence pre-filter hook (#2663): drops Lemmas unlikely to have an article before any request. */
export type Prefilter = (lines: readonly PickedLine[]) => Promise<{
  readonly kept: readonly PickedLine[];
  readonly dropped: readonly { readonly lemma: string; readonly reason: string }[];
}>;

/** One line of a pick: its Lemma and the line as `source:words` reads it. */
export interface PickedLine {
  readonly lemma: string;
  readonly line: string;
}

/** The pre-filter that keeps every Lemma, for a run without the dump. */
export const noPrefilter: Prefilter = (lines) => Promise.resolve({ kept: lines, dropped: [] });

/**
 * The pre-filter of the cross-references: a Lemma whose every СУМ-11 dump
 * article only points at another explains nothing on a card, so it is
 * dropped before any request. A Lemma the dump lacks goes on to goroh.
 */
export function crossReferencePrefilter(sumArticle: SumArticle): Prefilter {
  return (lines) => {
    const kept: PickedLine[] = [];
    const dropped: { lemma: string; reason: string }[] = [];
    for (const line of lines) {
      const reference = sumCrossReference(sumArticle, line.lemma);
      if (reference === undefined) kept.push(line);
      else {
        dropped.push({
          lemma: line.lemma,
          reason: `cross-reference: the СУМ-11 dump article only points at another: «${reference}»`,
        });
      }
    }
    return Promise.resolve({ kept, dropped });
  };
}

/** The host of the ГРАК concordance (ADR 0235). */
const GRAC_HOST = 'sketch.uacorpus.org';

/** The kind of page a request asks for: goroh's section, «ГРАК», else the host. */
function pageKind(url: string): string {
  try {
    const { host, pathname } = new URL(url);
    if (host === GRAC_HOST) return 'ГРАК';
    if (host !== 'goroh.pp.ua') return host;
    return `goroh ${decodeURIComponent(pathname.split('/')[1] ?? '')}`;
  } catch {
    return 'unknown';
  }
}

/** The fetch port, counting the requests that reach the network by page kind. */
export function countRequests(fetch: Fetch): {
  readonly fetch: Fetch;
  readonly counts: () => Readonly<Record<string, number>>;
} {
  const counts: Record<string, number> = {};
  return {
    fetch: (url, options) => {
      const kind = pageKind(url);
      counts[kind] = (counts[kind] ?? 0) + 1;
      return fetch(url, options);
    },
    counts: () => ({ ...counts }),
  };
}

/** `source:words` on a list, writing `words/drafts` and `words/incomplete` into `outDir`. */
export type Sourcer = (request: {
  readonly list: string;
  readonly outDir: string;
  readonly snapshot: ContentSnapshot;
}) => Promise<SourcingResult>;

type RewrittenGate = Extract<GateRequest, { mode: 'rewritten' }>;

/** The Edition as the model step and the gate read it. */
export interface ConveyorEdition {
  readonly config: EditionConfig;
  readonly games: RewrittenGate['edition'];
  readonly suggest: Suggest;
}

export interface ConveyorPorts {
  readonly clock: Clock;
  /** The pages `verify` reads, through the polite client and the shared cache. */
  readonly fetch: Fetch;
  /** The shared sourcing cache: pages, the host schedule and the conveyor's lock. */
  readonly cacheDir: string;
  /** The least time between two requests to one host; the polite client's default when left out. */
  readonly minIntervalMs?: number;
  readonly model: Model;
  /** The content API with the Агент token. */
  readonly api: ApiClient;
  readonly edition: ConveyorEdition;
  readonly pick: Picker;
  readonly prefilter: Prefilter;
  readonly source: Sourcer;
  /** СУМ-11 from the pinned dump, which the sourced gate verifies dump-read Definitions against. */
  readonly sumArticle?: SumArticle;
  /** The session's network requests by page kind (`countRequests`), for the run's metrics. */
  readonly requests?: () => Readonly<Record<string, number>>;
  readonly log: (line: string) => void;
  /** Ctrl-C: the current stage finishes, the state is written and the run stops. */
  readonly stopRequested: () => boolean;
}

export interface ConveyorRequest {
  readonly editionId: string;
  /** How many Words the run holds before it ends. */
  readonly target: number;
  /** Lemmas picked per chunk. */
  readonly chunk: number;
  /** Fix rounds of the model step per chunk before a flagged draft is dropped. */
  readonly rounds: number;
  readonly pos: string | undefined;
  readonly rarity: string | undefined;
  /** The git-ignored folder of the conveyor's runs, one folder per run. */
  readonly reviewDir: string;
  readonly ports: ConveyorPorts;
}

export type StopReason =
  'interrupted' | 'unauthorized' | 'api' | 'fetch-failed' | 'subscription-limit' | 'tool';

export type ConveyorResult =
  | {
      readonly outcome: 'done';
      readonly run: string;
      readonly reason: 'target' | 'no-candidates';
      readonly held: number;
    }
  | {
      readonly outcome: 'stopped';
      readonly run: string;
      readonly reason: StopReason;
      readonly held: number;
      readonly message: string;
      /** The command that resumes the run. */
      readonly resume: string;
    }
  | { readonly outcome: 'locked'; readonly message: string };

export const LOCK_FILE = 'conveyor.lock';

/** Pick rounds per chunk before it goes on with fewer clean candidates than its count. */
const PICK_ROUNDS = 4;

/** How much of a Lemma's СУМ-11 article the obvious check reads. */
const HINT_LENGTH = 160;

/**
 * The flags of a ready draft that keep it from the model step: its text
 * explains nothing or a field no source gave is missing.
 */
const DROP_FLAGS: ReadonlySet<Flag['kind']> = new Set([
  'cross-reference',
  'region-missing',
  'missing-data',
  'stress-unresolved',
  'write-fresh',
]);

/** What a model call failing on the subscription's limit says. */
const LIMIT = /\blimit\b/i;

interface Stop {
  readonly kind: 'stop';
  readonly reason: StopReason;
  readonly message: string;
}

/** Runs the conveyor until it holds the target, runs out of candidates or stops. */
export async function conveyWords(request: ConveyorRequest): Promise<ConveyorResult> {
  const { ports } = request;
  const started = ports.clock.now();
  const lock = takeLock(ports.cacheDir, started);
  if (!lock.ok) return { outcome: 'locked', message: lock.message };
  try {
    const result = await convey(request);
    if (result.outcome !== 'locked') metrics(request, result, started);
    return result;
  } finally {
    lock.release();
  }
}

/**
 * Appends the session's metrics to the run's state, writes the run's
 * `metrics.json`, prints them and, for a run that ended, adds its row to `history.tsv`.
 */
function metrics(
  request: ConveyorRequest,
  result: Exclude<ConveyorResult, { outcome: 'locked' }>,
  started: number,
) {
  const { ports } = request;
  const runDir = join(request.reviewDir, result.run);
  const dropped = dropCounts(summaryOf(runDir).dropped);
  const now = ports.clock.now();
  appendState(
    runDir,
    { kind: 'metrics', requests: { ...ports.requests?.() }, dropped, ms: now - started },
    now,
  );
  const run = writeMetrics(runDir);
  if (result.outcome === 'done') appendHistory(request.reviewDir, run);
  const list = (counts: Readonly<Record<string, number>>, separator: string) =>
    Object.entries(counts)
      .toSorted(([a, x], [b, y]) => y - x || a.localeCompare(b))
      .map(([kind, count]) => `${kind} ${String(count)}`)
      .join(separator);
  ports.log(`Requests: ${list(run.requestsByPage, ', ') || 'none'}`);
  const total = Object.values(run.dropped).reduce((sum, count) => sum + count, 0);
  ports.log(`Dropped: ${String(total)}${total === 0 ? '' : ` (${list(run.dropped, '; ')})`}`);
}

async function convey(request: ConveyorRequest): Promise<ConveyorResult> {
  const { ports } = request;
  const { runDir, run } = openRun(request);
  const state = () => {
    const read = runState(readState(runDir));
    if (read === undefined) throw new Error(`${runDir}: the state file has no run line`);
    return read;
  };
  const header = state().header;
  const command = `pnpm content conveyor words --edition ${header.editionId} --target ${String(header.target)}`;
  const write = (line: NewLine) => {
    appendState(runDir, line, ports.clock.now());
  };
  const stopped = (stop: Stop): ConveyorResult => {
    const result = {
      outcome: 'stopped' as const,
      run,
      reason: stop.reason,
      held: state().held,
      message: stop.message,
      resume: command,
    };
    ports.log(`Stopped: ${stop.message}`);
    ports.log(`Resume with: ${command}`);
    return result;
  };
  const limited = limitGuard(ports.model);
  const lanes = new Lanes(request, header, runDir, write, state, limited);

  const begun = state();
  const known = [...begun.picked.keys()].toSorted((a, b) => a - b);
  const unfinished = known.filter((chunk) => begun.stages.get(chunk) !== 'added');
  let next = (known.at(-1) ?? 0) + 1;
  const nextChunk = () => unfinished.shift() ?? next++;

  let fetching: Promise<LaneA> | undefined = lanes.fetch(nextChunk());
  for (;;) {
    const fetched: LaneA = await (fetching ?? lanes.fetch(nextChunk()));
    fetching = undefined;
    if (fetched.kind === 'stop') return stopped(fetched);
    if (fetched.kind === 'no-candidates') {
      const held = state().held;
      write({ kind: 'end', reason: 'no-candidates', held });
      ports.log(`No candidates left: ${String(held)} Word(s) held.`);
      return { outcome: 'done', run, reason: 'no-candidates', held };
    }
    if (state().held + fetched.drafts < header.target && !ports.stopRequested()) {
      fetching = lanes.fetch(nextChunk());
    }
    const modelled = await lanes.model(fetched.chunk);
    if (modelled.kind === 'stop') {
      if (fetching !== undefined) await fetching;
      return stopped(modelled);
    }
    const held = state().held;
    if (held >= header.target) {
      if (fetching !== undefined) await fetching;
      write({ kind: 'end', reason: 'target', held });
      ports.log(`Target reached: ${String(held)} Word(s) held in run ${run}.`);
      return { outcome: 'done', run, reason: 'target', held };
    }
    if (fetching === undefined && ports.stopRequested()) {
      return stopped({ kind: 'stop', reason: 'interrupted', message: 'Ctrl-C' });
    }
  }
}

type LaneA =
  | Stop
  | { readonly kind: 'no-candidates' }
  | { readonly kind: 'ready'; readonly chunk: number; readonly drafts: number };

type LaneB = Stop | { readonly kind: 'done' };

/** The two lanes of a run: fetching (pick, source, verify) and the model (rewrite, gate, add). */
class Lanes {
  constructor(
    private readonly request: ConveyorRequest,
    private readonly header: RunState['header'],
    private readonly runDir: string,
    private readonly write: (line: NewLine) => void,
    private readonly state: () => RunState,
    private readonly limited: LimitGuard,
  ) {}

  private get ports() {
    return this.request.ports;
  }

  private chunkDir(chunk: number) {
    return join(this.runDir, `chunk-${String(chunk)}`);
  }

  private draftsDir(chunk: number) {
    return join(this.chunkDir(chunk), 'words', 'drafts');
  }

  private reached(chunk: number, stage: ChunkStage): boolean {
    const at = this.state().stages.get(chunk);
    return at !== undefined && CHUNK_STAGES.indexOf(at) >= CHUNK_STAGES.indexOf(stage);
  }

  private interrupted(): Stop | undefined {
    return this.ports.stopRequested()
      ? { kind: 'stop', reason: 'interrupted', message: 'Ctrl-C: the current stage is finished' }
      : undefined;
  }

  private log(chunk: number, line: string) {
    this.ports.log(`chunk ${String(chunk)}: ${line}`);
  }

  /** Records that the chunk reached a stage, with the time since the stage `started`. */
  private reach(chunk: number, stage: ChunkStage, started: number) {
    this.write({ kind: 'stage', chunk, stage, ms: this.ports.clock.now() - started });
  }

  /**
   * The model for one pass on one chunk; `spent` records its calls and tokens.
   * Each pass meters its own calls, so the two lanes' passes never mix.
   */
  private meter(chunk: number, pass: ModelPass): { model: Model; spent: () => void } {
    const used = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    const { model } = this.limited;
    return {
      model: {
        async complete(call) {
          const answer = await model.complete(call);
          used.calls += 1;
          used.input += answer.usage.input;
          used.output += answer.usage.output;
          used.cacheRead += answer.usage.cacheRead;
          used.cacheWrite += answer.usage.cacheWrite;
          return answer;
        },
      },
      spent: () => {
        if (used.calls > 0) this.write({ kind: 'usage', chunk, pass, ...used });
      },
    };
  }

  /** Records a gate's verdicts: round 0 is `verify`, round n the n-th gate of the rewritten drafts. */
  private verdicts(chunk: number, round: number, report: GateReport) {
    const flags: Record<string, number> = {};
    for (const entry of report.drafts) {
      const reasons =
        entry.verdict === 'fix' ? entry.flags : entry.verdict === 'drop' ? [entry.reason] : [];
      for (const reason of reasons) {
        const key = `${entry.verdict}: ${reasonKind(reason)}`;
        flags[key] = (flags[key] ?? 0) + 1;
      }
    }
    this.write({ kind: 'verdicts', chunk, round, ...report.counts, flags });
  }

  /** Moves a draft out of the chunk's drafts folder and records why. */
  private drop(chunk: number, draft: Draft, stage: LemmaStage, reason: string) {
    const dropped = join(this.chunkDir(chunk), 'dropped');
    mkdirSync(dropped, { recursive: true });
    if (existsSync(draft.file)) renameSync(draft.file, join(dropped, basename(draft.file)));
    this.write({ kind: 'dropped', chunk, lemma: lemmaOf(draft.draft), stage, reason });
  }

  private drafts(chunk: number): Draft[] | Stop {
    const folder = this.draftsDir(chunk);
    if (!existsSync(folder)) return [];
    const read = readDraftFiles(folder);
    if (!read.ok) return { kind: 'stop', reason: 'tool', message: read.problems.join('; ') };
    return read.drafts;
  }

  private async snapshot(): Promise<ContentSnapshot | Stop> {
    try {
      return await this.ports.api.content.snapshot({ editionId: this.header.editionId });
    } catch (error) {
      return apiStop('snapshot', error);
    }
  }

  /** The fetching lane on one chunk, from the stage it reached. */
  async fetch(chunk: number): Promise<LaneA> {
    if (!this.reached(chunk, 'picked')) {
      const stop = this.interrupted();
      if (stop !== undefined) return stop;
      const picked = await this.pick(chunk);
      if (picked !== undefined) return picked;
    }
    if (!this.reached(chunk, 'sourced')) {
      const stop = this.interrupted() ?? (await this.sourceChunk(chunk));
      if (stop !== undefined) return stop;
    }
    if (!this.reached(chunk, 'verified')) {
      const stop = this.interrupted() ?? (await this.verify(chunk));
      if (stop !== undefined) return stop;
    }
    const drafts = this.drafts(chunk);
    if (!Array.isArray(drafts)) return drafts;
    return { kind: 'ready', chunk, drafts: drafts.length };
  }

  /**
   * Picks in rounds until the chunk holds its count of clean candidates: a
   * round's cross-references and obvious Lemmas are dropped before any
   * request, and the next round picks past them. A round is written only
   * once both checks are done, so a stopped pick resumes without checking twice.
   */
  private async pick(chunk: number): Promise<LaneA | undefined> {
    const started = this.ports.clock.now();
    // The Lemmas other runs, on this machine or another, already hold in the Content queue.
    let queued: Set<string>;
    try {
      queued = await heldWordLemmas(this.ports.api, this.header.editionId);
    } catch (error) {
      return apiStop('the Content queue', error);
    }
    for (let round = 1; round <= PICK_ROUNDS; round += 1) {
      const need = this.header.chunk - this.cleanLines(chunk).length;
      if (need <= 0) break;
      const stop = this.interrupted();
      if (stop !== undefined) return stop;
      const snapshot = await this.snapshot();
      if (isStop(snapshot)) return snapshot;
      const picked = await this.ports.pick({
        count: need,
        pos: this.header.pos ?? undefined,
        rarity: this.header.rarity ?? undefined,
        exclude: new Set([...pickedLemmas(this.request.reviewDir), ...queued]),
        snapshot,
      });
      if (!picked.ok) return { kind: 'stop', reason: 'tool', message: picked.errors.join('; ') };
      const lines = picked.list
        .split('\n')
        .filter((line) => line.replace(/#.*/, '').trim() !== '')
        .map((line) => ({ lemma: line.trim().split(/\s+/)[0] ?? '', line }));
      if (lines.length === 0) break;
      const filtered = await this.ports.prefilter(lines);
      const metered = this.meter(chunk, 'obvious');
      const obvious = await obviousLemmas(
        metered.model,
        filtered.kept.map(({ lemma, line }) => ({ lemma, hint: this.hint(lemma, line) })),
      );
      metered.spent();
      const limit = this.limited.hit();
      if (limit !== undefined) return limitStop(limit);
      if (!obvious.ok)
        return { kind: 'stop', reason: 'tool', message: `obvious: ${obvious.reason}` };
      for (const { lemma, line } of lines) this.write({ kind: 'picked', chunk, lemma, line });
      for (const { lemma, reason } of filtered.dropped) {
        this.write({ kind: 'dropped', chunk, lemma, stage: 'prefilter', reason });
      }
      for (const [lemma, reason] of obvious.found) {
        this.write({ kind: 'dropped', chunk, lemma, stage: 'obvious', reason });
      }
      this.log(
        chunk,
        `picked ${String(lines.length)}: ${String(filtered.dropped.length)} cross-reference(s), ${String(obvious.found.size)} obvious`,
      );
    }
    if ((this.state().picked.get(chunk) ?? []).length === 0) return { kind: 'no-candidates' };
    this.reach(chunk, 'picked', started);
    this.log(chunk, `${String(this.cleanLines(chunk).length)} clean candidate(s) to source`);
    return undefined;
  }

  /** The chunk's picked lines neither the pre-filter nor the obvious check dropped. */
  private cleanLines(chunk: number): string[] {
    const dropped = new Set(
      readState(this.runDir).flatMap((line) =>
        line.kind === 'dropped' &&
        line.chunk === chunk &&
        (line.stage === 'prefilter' || line.stage === 'obvious')
          ? [line.lemma]
          : [],
      ),
    );
    return (this.state().picked.get(chunk) ?? []).filter(
      (line) => !dropped.has(line.trim().split(/\s+/)[0] ?? ''),
    );
  }

  /** What the obvious check reads besides the Lemma: its part of speech and the start of its СУМ-11 article. */
  private hint(lemma: string, line: string): string {
    const pos = /#\s*([^,]+)/u.exec(line)?.[1]?.trim() ?? '';
    const article = this.ports.sumArticle?.(lemma);
    if (article === undefined) return pos;
    const text = article
      .replace(/<[^>]*>/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
    return `${pos}; СУМ-11: ${text.slice(0, HINT_LENGTH)}`;
  }

  /** `source:words` on the chunk's list; a chunk that mostly failed to fetch stops the run unsourced. */
  private async sourceChunk(chunk: number): Promise<Stop | undefined> {
    const started = this.ports.clock.now();
    const lines = this.cleanLines(chunk);
    if (lines.length === 0) {
      this.reach(chunk, 'sourced', started);
      return undefined;
    }
    const snapshot = await this.snapshot();
    if (isStop(snapshot)) return snapshot;
    const result = await this.ports.source({
      list: `${lines.join('\n')}\n`,
      outDir: this.chunkDir(chunk),
      snapshot,
    });
    if (!result.ok) return { kind: 'stop', reason: 'tool', message: result.errors.join('; ') };
    const { lemmas, requests } = result.report;
    const { network, cached, backoffs } = requests;
    this.write({ kind: 'requests', chunk, stage: 'source', network, cached, backoffs });
    const failed = lemmas.filter((lemma) =>
      [...lemma.flags, ...lemma.drafts.flatMap((draft) => draft.flags)].some(
        (flag) => flag.kind === 'fetch-failed',
      ),
    ).length;
    if (failed * 2 > lemmas.length) {
      return {
        kind: 'stop',
        reason: 'fetch-failed',
        message: `goroh failed for ${String(failed)} of ${String(lemmas.length)} Lemmas of chunk ${String(chunk)}; the chunk is sourced again, from the cache, on resume`,
      };
    }
    const drafted = lemmas.flatMap((lemma) => lemma.drafts);
    const ready = drafted.filter((draft) => draft.ready).length;
    this.write({
      kind: 'sourcing',
      chunk,
      lemmas: lemmas.length,
      ready,
      incomplete: drafted.length - ready,
      failed: lemmas.filter((lemma) => lemma.drafts.length === 0).length,
    });
    const wordsDir = join(this.chunkDir(chunk), 'words');
    for (const lemma of lemmas) {
      if (lemma.drafts.length === 0) {
        const [flag] = lemma.flags;
        this.write({
          kind: 'dropped',
          chunk,
          lemma: lemma.lemma,
          stage: 'source',
          reason: flag === undefined ? 'no draft' : `${flag.kind}: ${flag.message}`,
        });
      }
      for (const outcome of lemma.drafts) {
        const blocking = outcome.flags.find((flag) => DROP_FLAGS.has(flag.kind));
        const reason =
          blocking !== undefined
            ? `${blocking.kind}: ${blocking.message}`
            : outcome.ready
              ? undefined
              : `incomplete: ${outcome.issues[0] ?? outcome.flags[0]?.message ?? 'not ready'}`;
        if (reason === undefined) continue;
        const file = join(wordsDir, outcome.file);
        const draft = existsSync(file) ? readDraft(file) : undefined;
        if (outcome.ready && draft !== undefined) this.drop(chunk, draft, 'source', reason);
        else this.write({ kind: 'dropped', chunk, lemma: lemma.lemma, stage: 'source', reason });
      }
    }
    mkdirSync(this.draftsDir(chunk), { recursive: true });
    this.reach(chunk, 'sourced', started);
    const drafts = this.drafts(chunk);
    this.log(
      chunk,
      `sourced ${String(Array.isArray(drafts) ? drafts.length : 0)} ready draft(s) of ${String(lemmas.length)} Lemma(s)`,
    );
    return undefined;
  }

  /** `verify` on the sourced drafts: a quote not on its page drops the draft. */
  private async verify(chunk: number): Promise<Stop | undefined> {
    const started = this.ports.clock.now();
    const drafts = this.drafts(chunk);
    if (!Array.isArray(drafts)) return drafts;
    if (drafts.length > 0) {
      const client = new PoliteClient(
        this.ports.fetch,
        this.ports.clock,
        this.ports.cacheDir,
        this.ports.minIntervalMs ?? POLITE_INTERVAL_MS,
      );
      const result = await gate({
        mode: 'sourced',
        folder: this.draftsDir(chunk),
        out: join(this.chunkDir(chunk), 'gate-sourced.json'),
        client,
        ...(this.ports.sumArticle === undefined ? {} : { sumArticle: this.ports.sumArticle }),
      });
      const { network, cached, backoffs } = client.stats;
      this.write({ kind: 'requests', chunk, stage: 'verify', network, cached, backoffs });
      if (!result.ok) return { kind: 'stop', reason: 'tool', message: result.problems.join('; ') };
      this.verdicts(chunk, 0, result.report);
      this.dropByGate(chunk, drafts, result.report, 'verify');
      this.log(
        chunk,
        `verified: ${String(result.report.counts.pass)} pass, ${String(result.report.counts.drop)} drop`,
      );
    }
    this.reach(chunk, 'verified', started);
    return undefined;
  }

  private dropByGate(
    chunk: number,
    drafts: readonly Draft[],
    report: GateReport,
    stage: LemmaStage,
  ) {
    const byFile = new Map(drafts.map((draft) => [basename(draft.file), draft]));
    for (const entry of report.drafts) {
      const draft = byFile.get(entry.file);
      if (entry.verdict === 'drop' && draft !== undefined)
        this.drop(chunk, draft, stage, entry.reason);
    }
  }

  /** The model lane on one chunk, from the stage it reached. */
  async model(chunk: number): Promise<LaneB> {
    if (!this.reached(chunk, 'rewritten')) {
      const stop = this.interrupted() ?? (await this.rewrite(chunk));
      if (stop !== undefined) return stop;
    }
    if (!this.reached(chunk, 'gated')) {
      const stop = this.interrupted() ?? (await this.gateRounds(chunk));
      if (stop !== undefined) return stop;
    }
    if (!this.reached(chunk, 'added')) {
      const stop = this.interrupted() ?? (await this.add(chunk));
      if (stop !== undefined) return stop;
      const metrics = writeMetrics(this.runDir).chunks[String(chunk)];
      if (metrics !== undefined) this.ports.log(chunkLine(chunk, metrics));
    }
    return { kind: 'done' };
  }

  /** Pass 1 of the model step: the Category and the Edition's own text. */
  private async rewrite(chunk: number): Promise<Stop | undefined> {
    const started = this.ports.clock.now();
    const drafts = this.drafts(chunk);
    if (!Array.isArray(drafts)) return drafts;
    if (drafts.length > 0) {
      const metered = this.meter(chunk, 'rewrite');
      const result = await rewriteWords({
        folder: this.draftsDir(chunk),
        config: this.ports.edition.config,
        model: metered.model,
        today: new Date(this.ports.clock.now()),
      });
      metered.spent();
      if (!result.ok) return { kind: 'stop', reason: 'tool', message: result.problems.join('; ') };
      const limit = this.limited.hit();
      if (limit !== undefined) return limitStop(limit);
      const reasons = new Map(
        result.outcomes.flatMap((one) => ('reason' in one ? [[one.file, one.reason]] : [])),
      );
      const after = this.drafts(chunk);
      if (!Array.isArray(after)) return after;
      for (const draft of after) {
        if (isOwn(draft.draft)) continue;
        this.drop(chunk, draft, 'rewrite', reasons.get(basename(draft.file)) ?? 'not rewritten');
      }
      this.log(
        chunk,
        `rewritten ${String(after.filter((draft) => isOwn(draft.draft)).length)} of ${String(after.length)}`,
      );
    }
    this.reach(chunk, 'rewritten', started);
    return undefined;
  }

  /**
   * The gate's report with the model's sense check on the drafts it passed:
   * a pass with an Example in another sense becomes a fix with its flags.
   */
  private async withSense(
    chunk: number,
    drafts: readonly Draft[],
    report: GateReport,
    round: number,
  ): Promise<GateReport | Stop> {
    const passed = new Set(
      report.drafts.flatMap((entry) => (entry.verdict === 'pass' ? [entry.file] : [])),
    );
    const metered = this.meter(chunk, 'sense');
    const result = await senseFlags(
      metered.model,
      drafts.filter((draft) => passed.has(basename(draft.file))),
    );
    metered.spent();
    const limit = this.limited.hit();
    if (limit !== undefined) return limitStop(limit);
    if (!result.ok) return { kind: 'stop', reason: 'tool', message: `sense: ${result.reason}` };
    if (result.found.size === 0) return report;
    writeFileSync(
      join(this.chunkDir(chunk), `sense-${String(round)}.json`),
      `${JSON.stringify(Object.fromEntries(result.found), null, 2)}\n`,
    );
    const entries = report.drafts.map((entry) => {
      const flags = result.found.get(entry.file);
      return entry.verdict === 'pass' && flags !== undefined
        ? { ...entry, verdict: 'fix' as const, flags }
        : entry;
    });
    const count = (verdict: GateVerdict['verdict']) =>
      entries.filter((entry) => entry.verdict === verdict).length;
    this.log(chunk, `sense ${String(round)}: ${String(result.found.size)} fix`);
    return {
      ...report,
      counts: { pass: count('pass'), fix: count('fix'), drop: count('drop') },
      drafts: entries,
    };
  }

  /** The gate of the rewritten drafts and the fix rounds of the model step. */
  private async gateRounds(chunk: number): Promise<Stop | undefined> {
    const started = this.ports.clock.now();
    const { rounds } = this.header;
    for (let round = (this.state().rounds.get(chunk) ?? 0) + 1; ; round += 1) {
      const read = this.drafts(chunk);
      if (!Array.isArray(read)) return read;
      if (read.length === 0) break;
      const snapshot = await this.snapshot();
      if (isStop(snapshot)) return snapshot;
      const { edition } = this.ports;
      const result = await gate({
        mode: 'rewritten',
        folder: this.draftsDir(chunk),
        out: join(this.chunkDir(chunk), `gate-${String(round)}.json`),
        config: edition.config,
        edition: edition.games,
        snapshot,
        suggest: edition.suggest,
        today: new Date(this.ports.clock.now()),
      });
      if (!result.ok) return { kind: 'stop', reason: 'tool', message: result.problems.join('; ') };
      this.dropByGate(chunk, read, result.report, 'gate');
      // The drafts the gate dropped are out of the folder: the round goes on with the rest.
      const drafts = read.filter(({ file }) => existsSync(file));
      const report = await this.withSense(chunk, drafts, result.report, round);
      if (isStop(report)) return report;
      this.verdicts(chunk, round, report);
      const { pass, fix, drop } = report.counts;
      this.log(
        chunk,
        `gate ${String(round)}: ${String(pass)} pass, ${String(fix)} fix, ${String(drop)} drop`,
      );
      if (fix === 0) break;
      if (round > rounds) {
        const byFile = new Map(drafts.map((draft) => [basename(draft.file), draft]));
        for (const entry of report.drafts) {
          const draft = byFile.get(entry.file);
          if (entry.verdict !== 'fix' || draft === undefined) continue;
          this.drop(
            chunk,
            draft,
            'gate',
            `still flagged after ${String(rounds)} fix round(s): ${entry.flags[0] ?? ''}`,
          );
        }
        break;
      }
      const stop = this.interrupted();
      if (stop !== undefined) return stop;
      const before = drafts.map((draft) => readFileSync(draft.file, 'utf8'));
      const metered = this.meter(chunk, 'fix');
      const fixed = await rewriteWords({
        folder: this.draftsDir(chunk),
        config: edition.config,
        model: metered.model,
        gate: report,
        today: new Date(this.ports.clock.now()),
      });
      metered.spent();
      if (!fixed.ok) return { kind: 'stop', reason: 'tool', message: fixed.problems.join('; ') };
      const limit = this.limited.hit();
      if (limit !== undefined) return limitStop(limit);
      this.write({ kind: 'round', chunk, round });
      const changed = drafts.some(
        (draft, index) =>
          !existsSync(draft.file) || readFileSync(draft.file, 'utf8') !== before[index],
      );
      if (!changed) {
        // The same answers again would loop: the fix drafts are dropped now.
        const byFile = new Map(drafts.map((draft) => [basename(draft.file), draft]));
        for (const entry of report.drafts) {
          const draft = byFile.get(entry.file);
          if (entry.verdict !== 'fix' || draft === undefined) continue;
          this.drop(
            chunk,
            draft,
            'gate',
            `fix round ${String(round)} changed nothing: ${entry.flags[0] ?? ''}`,
          );
        }
        break;
      }
    }
    this.reach(chunk, 'gated', started);
    return undefined;
  }

  /**
   * One held Batch per chunk: opened once and recorded before any record is
   * written; a record the Batch holds already, though the state missed it, is
   * never written again.
   */
  private async add(chunk: number): Promise<Stop | undefined> {
    const started = this.ports.clock.now();
    const drafts = this.drafts(chunk);
    if (!Array.isArray(drafts)) return drafts;
    if (drafts.length > 0) {
      const { api } = this.ports;
      const editionId = this.header.editionId;
      let batchId = this.state().batches.get(chunk);
      if (batchId === undefined) {
        try {
          ({ batchId } = await api.admin.content.openBatch({
            editionId,
            description: `conveyor ${this.header.run} chunk ${String(chunk)}`,
          }));
        } catch (error) {
          return apiStop('batch', error);
        }
        this.write({ kind: 'batch', chunk, batchId });
      }
      let held: Map<string, string>;
      try {
        const { records } = await api.admin.contentQueue.batchRecords({ batchId });
        held = new Map(
          records.map((record) => [
            recordKey(record.label, record.fields['primaryDefinition']),
            record.id,
          ]),
        );
      } catch (error) {
        return apiStop(batchId, error);
      }
      const added = this.state().added.get(chunk) ?? new Set<string>();
      let written = 0;
      for (const draft of drafts) {
        const file = basename(draft.file);
        if (added.has(file)) continue;
        const lemma = lemmaOf(draft.draft);
        const there = held.get(recordKey(lemma, draft.draft['primaryDefinition']));
        if (there !== undefined) {
          this.write({ kind: 'added', chunk, lemma, file, id: there });
          continue;
        }
        try {
          const { id } = await api.admin.content.create({
            editionId,
            kind: 'word',
            batchId,
            fields: withoutId(draft.draft),
          });
          this.write({ kind: 'added', chunk, lemma, file, id });
          written += 1;
        } catch (error) {
          if (error instanceof ORPCError && (error.code === 'REFUSED' || error.code === 'STALE')) {
            this.drop(chunk, draft, 'add', refusalLines(file, error).join('; '));
            continue;
          }
          return apiStop(file, error);
        }
      }
      this.log(chunk, `added ${String(written)} held Word(s) to batch ${batchId}`);
    }
    this.reach(chunk, 'added', started);
    return undefined;
  }
}

/** A Batch record and a draft are one Word by their Lemma and primary Definition: homonyms are not. */
function recordKey(lemma: string, definition: unknown): string {
  return `${lemma}\n${typeof definition === 'string' ? definition : ''}`;
}

function isStop(value: unknown): value is Stop {
  return typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'stop';
}

function apiStop(about: string, error: unknown): Stop {
  const [line = 'no answer'] = refusalLines(about, error);
  if (error instanceof ORPCError && error.code === 'UNAUTHORIZED') {
    return {
      kind: 'stop',
      reason: 'unauthorized',
      message: `the API refused the Агент token (${line}): set SLOVO_AGENT_TOKEN in ~/projects/SLOVO/.env`,
    };
  }
  return { kind: 'stop', reason: 'api', message: `the API failed: ${line}` };
}

function limitStop(message: string): Stop {
  return {
    kind: 'stop',
    reason: 'subscription-limit',
    message: `the subscription limit is reached (${message}); resume once it resets`,
  };
}

interface LimitGuard {
  readonly model: Model;
  /** The first limit error a call met, if any. */
  hit(): string | undefined;
}

/** The model, stopping every call after the first that meets the subscription's limit. */
function limitGuard(model: Model): LimitGuard {
  let hit: string | undefined;
  return {
    model: {
      async complete(call) {
        if (hit !== undefined) throw new Error(`the subscription limit was reached: ${hit}`);
        try {
          return await model.complete(call);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (LIMIT.test(message)) hit = message;
          throw error;
        }
      },
    },
    hit: () => hit,
  };
}

function lemmaOf(draft: Record<string, unknown>): string {
  return typeof draft['lemma'] === 'string' ? draft['lemma'] : '';
}

/** A draft in the Edition's own words: the model step rewrote it. */
function isOwn(draft: Record<string, unknown>): boolean {
  const { sources } = draft;
  return (
    Array.isArray(sources) &&
    sources.length > 0 &&
    sources.every(
      (source: unknown) =>
        typeof source === 'object' &&
        source !== null &&
        'title' in source &&
        source.title === OWN_SOURCE,
    )
  );
}

function readDraft(file: string): Draft | undefined {
  const read = readDraftFiles(file);
  return read.ok ? read.drafts[0] : undefined;
}

/**
 * The run to work on: the last one that has not ended, else a new one named
 * by the time it starts, with its parameters as its first state line.
 */
function openRun(request: ConveyorRequest): { runDir: string; run: string } {
  const { reviewDir, ports } = request;
  const open = runDirs(reviewDir).findLast((dir) => runState(readState(dir))?.ended === false);
  if (open !== undefined) {
    const run = basename(open);
    ports.log(`Resuming run ${run}`);
    return { runDir: open, run };
  }
  const stamp = new Date(ports.clock.now()).toISOString();
  const base = `${stamp.slice(0, 10).replaceAll('-', '')}-${stamp.slice(11, 16).replace(':', '')}`;
  let run = base;
  for (let n = 2; existsSync(join(reviewDir, run)); n += 1) run = `${base}-${String(n)}`;
  const runDir = join(reviewDir, run);
  appendState(
    runDir,
    {
      kind: 'run',
      run,
      editionId: request.editionId,
      target: request.target,
      chunk: request.chunk,
      rounds: request.rounds,
      pos: request.pos ?? null,
      rarity: request.rarity ?? null,
    },
    ports.clock.now(),
  );
  ports.log(
    `Run ${run}: target ${String(request.target)}, ${String(request.chunk)} Lemmas per chunk`,
  );
  return { runDir, run };
}

/** One conveyor per machine: a lock file in the shared cache, taken over from a process that is gone. */
function takeLock(
  cacheDir: string,
  now: number,
): { ok: true; release: () => void } | { ok: false; message: string } {
  mkdirSync(cacheDir, { recursive: true });
  const file = join(cacheDir, LOCK_FILE);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      writeFileSync(file, JSON.stringify({ pid: process.pid, at: new Date(now).toISOString() }), {
        flag: 'wx',
      });
      return {
        ok: true,
        release: () => {
          if (existsSync(file)) unlinkSync(file);
        },
      };
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
      const holder = lockHolder(file);
      if (holder !== undefined && isRunning(holder)) {
        return {
          ok: false,
          message: `another conveyor runs on this machine (pid ${String(holder)}); one at a time. A stale lock is ${file}`,
        };
      }
      unlinkSync(file);
    }
  }
  return { ok: false, message: `could not take the lock ${file}` };
}

function lockHolder(file: string): number | undefined {
  try {
    const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return typeof value === 'object' &&
      value !== null &&
      'pid' in value &&
      typeof value.pid === 'number'
      ? value.pid
      : undefined;
  } catch {
    return undefined;
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
}
