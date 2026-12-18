/**
 * The Word conveyor's state: one append-only JSONL file per run, one line per
 * Lemma per stage and one per chunk stage, in the git-ignored review folder.
 * A run is read back from it to resume, parsed once where it enters.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

export const STATE_FILE = 'state.jsonl';

/** The stages of a chunk, in order; a chunk resumes after the last one it reached. */
export const CHUNK_STAGES = [
  'picked',
  'sourced',
  'verified',
  'rewritten',
  'gated',
  'added',
] as const;
export type ChunkStage = (typeof CHUNK_STAGES)[number];

/** Where a Lemma or a draft was dropped. */
export const LEMMA_STAGES = [
  'prefilter',
  'source',
  'verify',
  'obvious',
  'rewrite',
  'gate',
  'add',
] as const;
export type LemmaStage = (typeof LEMMA_STAGES)[number];

/** The model step's passes: the obvious check of a pick, the rewrite, the sense check and the fix rounds. */
export const MODEL_PASSES = ['obvious', 'rewrite', 'sense', 'fix'] as const;
export type ModelPass = (typeof MODEL_PASSES)[number];

const at = z.string();
const chunk = z.int().positive();
const count = z.int().nonnegative();
/** Milliseconds; 0 on a line of a run written before the metrics (#2662). */
const ms = count.default(0);

const StateLineSchema = z.discriminatedUnion('kind', [
  /** The run's first line: what it was started with. */
  z.object({
    kind: z.literal('run'),
    run: z.string(),
    editionId: z.string(),
    target: z.int().positive(),
    chunk: z.int().positive(),
    rounds: z.int().nonnegative(),
    pos: z.string().nullable(),
    rarity: z.string().nullable(),
    at,
  }),
  /** A Lemma picked for a chunk, with its list line. */
  z.object({ kind: z.literal('picked'), chunk, lemma: z.string(), line: z.string(), at }),
  /** A Lemma or a draft of it that left the chunk, with the reason. */
  z.object({
    kind: z.literal('dropped'),
    chunk,
    lemma: z.string(),
    stage: z.enum(LEMMA_STAGES),
    reason: z.string(),
    at,
  }),
  /** A chunk that reached a stage, with the wall time the session that finished it spent on it. */
  z.object({ kind: z.literal('stage'), chunk, stage: z.enum(CHUNK_STAGES), ms, at }),
  /** What `source:words` made of a chunk's list: drafts ready and not, and Lemmas with none. */
  z.object({
    kind: z.literal('sourcing'),
    chunk,
    lemmas: count,
    ready: count,
    incomplete: count,
    failed: count,
    at,
  }),
  /** The polite client's requests of one fetching stage of a chunk. */
  z.object({
    kind: z.literal('requests'),
    chunk,
    stage: z.enum(['source', 'verify']),
    network: count,
    cached: count,
    backoffs: count,
    at,
  }),
  /** The model calls of one pass on a chunk and the tokens they were paid for. */
  z.object({
    kind: z.literal('usage'),
    chunk,
    pass: z.enum(MODEL_PASSES),
    calls: count,
    input: count,
    output: count,
    cacheRead: count,
    cacheWrite: count,
    at,
  }),
  /**
   * The verdicts of one gate of a chunk: round 0 is `verify` on the sourced
   * drafts, round n the n-th gate of the rewritten ones. `flags` counts the
   * fix flags and drop reasons by `<verdict>: <reason kind>`.
   */
  z.object({
    kind: z.literal('verdicts'),
    chunk,
    round: count,
    pass: count,
    fix: count,
    drop: count,
    flags: z.record(z.string(), count),
    at,
  }),
  /** A fix round of a chunk's model step that is done. */
  z.object({ kind: z.literal('round'), chunk, round: z.int().positive(), at }),
  /** A chunk's held Batch, opened before its first record is written. */
  z.object({ kind: z.literal('batch'), chunk, batchId: z.string(), at }),
  /** A draft written to the chunk's Batch. */
  z.object({
    kind: z.literal('added'),
    chunk,
    lemma: z.string(),
    file: z.string(),
    id: z.string(),
    at,
  }),
  /**
   * What one session of the run cost, written when it ends or stops: its
   * network requests by page kind (goroh's section, else the host).
   */
  z.object({
    kind: z.literal('metrics'),
    requests: z.record(z.string(), z.int().nonnegative()),
    /** The run's drops so far by stage and reason, as `runMetrics` counts them. */
    dropped: z.record(z.string(), z.int().nonnegative()),
    /** The session's wall time, from its start to this line. */
    ms,
    at,
  }),
  /** The run's last line: it reached its target or ran out of candidates. */
  z.object({
    kind: z.literal('end'),
    reason: z.enum(['target', 'no-candidates']),
    held: z.int().nonnegative(),
    at,
  }),
]);

export type StateLine = z.infer<typeof StateLineSchema>;
export type RunLine = Extract<StateLine, { kind: 'run' }>;

/** A line without its time, as the conveyor appends it. */
export type NewLine = StateLine extends infer Line
  ? Line extends StateLine
    ? Omit<Line, 'at'>
    : never
  : never;

/** The lines of a run's state file, in order; a torn last line of a crash is left out. */
export function readState(runDir: string): StateLine[] {
  const file = join(runDir, STATE_FILE);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => {
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        return [];
      }
      const parsed = StateLineSchema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    });
}

/** Appends one line, stamped with the time. */
export function appendState(runDir: string, line: NewLine, now: number): void {
  mkdirSync(runDir, { recursive: true });
  const stamped = { ...line, at: new Date(now).toISOString() };
  appendFileSync(join(runDir, STATE_FILE), `${JSON.stringify(stamped)}\n`);
}

/** Every run folder of the review folder, oldest first by name. */
export function runDirs(reviewDir: string): string[] {
  if (!existsSync(reviewDir)) return [];
  return readdirSync(reviewDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(reviewDir, entry.name, STATE_FILE)))
    .map((entry) => join(reviewDir, entry.name))
    .toSorted();
}

/** A run's state as the conveyor reads it to resume. */
export interface RunState {
  readonly header: RunLine;
  readonly ended: boolean;
  /** The last stage each chunk reached. */
  readonly stages: ReadonlyMap<number, ChunkStage>;
  /** The fix rounds each chunk finished. */
  readonly rounds: ReadonlyMap<number, number>;
  readonly batches: ReadonlyMap<number, string>;
  /** The list lines picked per chunk. */
  readonly picked: ReadonlyMap<number, readonly string[]>;
  /** The draft files written to each chunk's Batch. */
  readonly added: ReadonlyMap<number, ReadonlySet<string>>;
  readonly held: number;
}

export function runState(lines: readonly StateLine[]): RunState | undefined {
  const [header] = lines;
  if (header?.kind !== 'run') return undefined;
  const stages = new Map<number, ChunkStage>();
  const rounds = new Map<number, number>();
  const batches = new Map<number, string>();
  const picked = new Map<number, string[]>();
  const added = new Map<number, Set<string>>();
  let ended = false;
  for (const line of lines) {
    switch (line.kind) {
      case 'stage': {
        const before = stages.get(line.chunk);
        if (before === undefined || CHUNK_STAGES.indexOf(line.stage) > CHUNK_STAGES.indexOf(before))
          stages.set(line.chunk, line.stage);
        break;
      }
      case 'round':
        rounds.set(line.chunk, Math.max(rounds.get(line.chunk) ?? 0, line.round));
        break;
      case 'batch':
        batches.set(line.chunk, line.batchId);
        break;
      case 'picked':
        picked.set(line.chunk, [...(picked.get(line.chunk) ?? []), line.line]);
        break;
      case 'added':
        added.set(line.chunk, (added.get(line.chunk) ?? new Set()).add(line.file));
        break;
      case 'end':
        ended = true;
        break;
      default:
        break;
    }
  }
  const held = [...added.values()].reduce((sum, files) => sum + files.size, 0);
  return { header, ended, stages, rounds, batches, picked, added, held };
}

/** What a run held and dropped, per Lemma: the last word of the state on each. */
export interface RunSummary {
  readonly held: readonly { chunk: number; lemma: string; id: string }[];
  readonly dropped: readonly { chunk: number; lemma: string; stage: LemmaStage; reason: string }[];
}

/** The run's held Words and dropped Lemmas, each once, in the order the state names them. */
export function runSummary(runDir: string): RunSummary {
  const lines = readState(runDir);
  const held = new Map<string, RunSummary['held'][number]>();
  const dropped = new Map<string, RunSummary['dropped'][number]>();
  for (const line of lines) {
    if (line.kind === 'added') {
      held.set(`${String(line.chunk)}/${line.file}`, {
        chunk: line.chunk,
        lemma: line.lemma,
        id: line.id,
      });
    }
    if (line.kind === 'dropped') {
      dropped.set(`${String(line.chunk)}/${line.lemma}/${line.reason}`, {
        chunk: line.chunk,
        lemma: line.lemma,
        stage: line.stage,
        reason: line.reason,
      });
    }
  }
  return { held: [...held.values()], dropped: [...dropped.values()] };
}

/** Every Lemma any run of the review folder picked: a later pick leaves them out. */
export function pickedLemmas(reviewDir: string): Set<string> {
  const lemmas = new Set<string>();
  for (const dir of runDirs(reviewDir)) {
    for (const line of readState(dir)) if (line.kind === 'picked') lemmas.add(line.lemma);
  }
  return lemmas;
}

/**
 * A drop's reason without what names one Lemma: cut before the first quote
 * or bracket or `; `, ids and numbers left out, so drops of one kind count together.
 */
export function reasonKind(reason: string): string {
  return (
    reason
      .split(/[«"(]|; /u)[0]
      ?.replace(/\bw_\w+/gu, '<id>')
      .replace(/(?<![\p{L}\d-])\d+/gu, 'N')
      .replace(/[\s:;,.]+$/u, '') ?? reason
  );
}

/** Drops by `<stage>: <reason kind>`. */
export function dropCounts(dropped: RunSummary['dropped']): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { stage, reason } of dropped) {
    const key = `${stage}: ${reasonKind(reason)}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
