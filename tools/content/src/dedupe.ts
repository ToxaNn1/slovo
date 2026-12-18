/**
 * The later copies of a Word in the Content queue, taken out:
 *
 *   pnpm content dedupe words --edition <id> [--apply]
 *
 * Conveyor waves on several machines may each draft the same Lemma. Across
 * the held Batches, a Word draft is a copy when an earlier Batch holds a
 * Word draft of the same Lemma (case and stress marks aside), part of speech
 * and stress: the earliest Batch keeps all its drafts of it, so the senses
 * one Batch drafts as separate Words stay. Without `--apply` the command
 * prints the counts and 20 copies; with it, it withdraws the copies from
 * their Batches (`withdrawDrafts`). The token must read every Batch (a
 * Batch reader); it withdraws from its own Batches only, and names the
 * Batches it could not.
 */
import type { ApiClient } from '@slovo/contracts/api';

import { refusalLines } from './api';
import type { Io } from './writes';

/** A held Batch of the Content queue, as the dedupe reads it. */
export interface QueuedBatch {
  readonly id: string;
  readonly description: string;
  readonly drafts: readonly {
    readonly id: string;
    readonly fields: Readonly<Record<string, unknown>>;
  }[];
}

/** A Word draft an earlier Batch already holds. */
export interface Copy {
  readonly batchId: string;
  readonly id: string;
  readonly lemma: string;
  /** The description of the Batch that keeps the Lemma. */
  readonly keptIn: string;
}

const STRESS_MARK = /́/g;

/** A Lemma with case and stress marks aside. */
function plainLemma(lemma: string): string {
  return lemma.replace(STRESS_MARK, '').toLowerCase();
}

function keyOf(fields: Readonly<Record<string, unknown>>): string | undefined {
  const { lemma, partOfSpeech, stress } = fields;
  if (typeof lemma !== 'string') return undefined;
  return JSON.stringify([plainLemma(lemma), partOfSpeech, stress]);
}

/** The copies among the held Word drafts of `batches`, oldest Batch first. */
export function wordCopies(batches: readonly QueuedBatch[]): Copy[] {
  const keeper = new Map<string, QueuedBatch>();
  const copies: Copy[] = [];
  for (const batch of batches) {
    for (const { id, fields } of batch.drafts) {
      const key = keyOf(fields);
      if (key === undefined) continue;
      const kept = keeper.get(key);
      if (kept === undefined) keeper.set(key, batch);
      else if (kept !== batch) {
        copies.push({
          batchId: batch.id,
          id,
          lemma: String(fields['lemma']),
          keptIn: kept.description,
        });
      }
    }
  }
  return copies;
}

/** The held Batches of the Edition, oldest first, with their held Word drafts that create a Word. */
async function heldBatches(api: ApiClient, editionId: string): Promise<QueuedBatch[]> {
  // The Content queue lists the held Batches alone (ADR 0220).
  const { batches: held } = await api.admin.contentQueue.batches({ editionId });
  const read: QueuedBatch[] = [];
  // A few at once: hundreds of Batches, each one read.
  for (let start = 0; start < held.length; start += 8) {
    const slice = held.slice(start, start + 8);
    const answers = await Promise.all(
      slice.map(({ id }) => api.admin.contentQueue.batchRecords({ batchId: id })),
    );
    slice.forEach(({ id, description }, index) => {
      const records = answers[index]?.records ?? [];
      const drafts = records.filter(
        ({ kind, outcome, change }) => kind === 'word' && outcome === 'held' && change === 'added',
      );
      read.push({ id, description: description ?? id, drafts });
    });
  }
  return read;
}

/**
 * Every Lemma a held Word draft of the Edition's Content queue drafts, case
 * and stress marks aside: the conveyor picks past them (spec #2658). The
 * token must read every Batch (a Batch reader).
 */
export async function heldWordLemmas(api: ApiClient, editionId: string): Promise<Set<string>> {
  const lemmas = new Set<string>();
  for (const { drafts } of await heldBatches(api, editionId)) {
    for (const { fields } of drafts) {
      const { lemma } = fields;
      if (typeof lemma === 'string') lemmas.add(plainLemma(lemma));
    }
  }
  return lemmas;
}

/** Prints the copies, or withdraws them with `apply`. */
export async function dedupeWords(
  api: ApiClient,
  { editionId, apply }: { editionId: string; apply: boolean },
  io: Io,
): Promise<number> {
  let batches;
  try {
    batches = await heldBatches(api, editionId);
  } catch (error) {
    for (const line of refusalLines(editionId, error)) io.problem(line);
    return 1;
  }
  const copies = wordCopies(batches);
  const byBatch = new Map<string, Copy[]>();
  for (const copy of copies)
    byBatch.set(copy.batchId, [...(byBatch.get(copy.batchId) ?? []), copy]);
  const drafts = batches.reduce((sum, { drafts: held }) => sum + held.length, 0);
  io.print(
    `${String(drafts)} held Word drafts in ${String(batches.length)} Batches: ` +
      `${String(copies.length)} copies in ${String(byBatch.size)} Batches`,
  );
  if (!apply) {
    for (const { lemma, keptIn, batchId } of copies.slice(0, 20)) {
      const from = batches.find(({ id }) => id === batchId)?.description ?? batchId;
      io.print(`${lemma}\tout of «${from}»\tkept in «${keptIn}»`);
    }
    return 0;
  }
  let withdrawn = 0;
  let failed = 0;
  for (const [batchId, inBatch] of byBatch) {
    try {
      const { returned, closed } = await api.admin.contentQueue.withdrawDrafts({
        batchId,
        records: inBatch.map(({ id }) => ({ kind: 'word' as const, id })),
        reason: `Копія Леми, яку вже тримає раніша пачка («${inBatch[0]?.keptIn ?? ''}»)`,
      });
      withdrawn += returned.length;
      if (closed) io.print(`${batchId}: every draft was a copy, the Batch closed`);
    } catch (error) {
      failed += 1;
      for (const line of refusalLines(batchId, error)) io.problem(line);
    }
  }
  io.print(`withdrawn ${String(withdrawn)} copies; ${String(failed)} Batches refused`);
  return failed === 0 ? 0 : 1;
}
