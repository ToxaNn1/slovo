/**
 * One Edition's batch of a Recordings run: the generator reads the Words'
 * missing slots, the Media Store takes the files of each Word made whole,
 * and their rows are saved at one content version.
 */
import { createHash } from 'node:crypto';

import { recordingPath, type Word } from '@slovo/contracts';
import type { Clock, Edition } from '@slovo/server-core';
import { and, eq, inArray } from 'drizzle-orm';

import { createMediaRows, type NewRecording, type RecordedWord } from '../content/media-rows';
import type { Database } from '../database/database';
import { contentWords } from '../database/schema';
import type { MediaStore } from '../media/media-store';
import type { RecordingGenerator, RecordingOutcome } from './generator';
import { RECORDING_TEXTS } from './recording-text';
import type { RecordingCandidate } from './recordings-candidates';
import type { StuckCause } from './recordings-stall';

/** What recording one Edition's batch came to. */
export interface EditionRecorded {
  readonly recorded: number;
  readonly failed: number;
  /** Why the run was stuck, if it was. */
  readonly stuck: StuckCause | undefined;
}

export function createEditionRecorder({
  database,
  clock,
  store,
  generator,
  candidates,
  renewLease,
}: {
  database: Database;
  clock: Clock;
  store: MediaStore;
  generator: RecordingGenerator;
  candidates: (edition: Edition) => Promise<RecordingCandidate[]>;
  /** Extends the holder's lease; false when another run took it over. */
  renewLease: (editionId: string, holder: string) => Promise<boolean>;
}) {
  const { db } = database;
  const rows = createMediaRows({ database, clock });

  /**
   * Records the Edition's next batch of Words; how many were recorded, how
   * many failed, and whether the run was stuck: why, when the generator made
   * no file of them at all or hit its time limit.
   * Nothing is written when the holder lost its lease while the generator read.
   */
  async function recordEdition(edition: Edition, holder: string): Promise<EditionRecorded> {
    const editionId = edition.config.id;
    const words = await candidates(edition);
    const requests = words.flatMap((word) =>
      word.slots.map((slot) => ({
        word,
        slot,
        voice: slot.narratorVoice,
        text: RECORDING_TEXTS[slot.recordingKind](word.fields),
      })),
    );
    if (requests.length === 0) return { recorded: 0, failed: 0, stuck: undefined };
    const putSince = clock.now();
    // A generator that throws fails the whole batch: its Words go to the back of the queue.
    const batch = await generator
      .record(requests.map(({ voice, text }) => ({ voice, text })))
      .catch((error: unknown) => {
        console.error(
          `recordings: the generator failed for ${editionId}: ${error instanceof Error ? error.message : String(error)}`,
        );
        return { outcomes: requests.map((): RecordingOutcome => ({ ok: false })), timedOut: false };
      });
    const outcomes: readonly (RecordingOutcome | undefined)[] = batch.outcomes;
    const stuck: StuckCause | undefined = outcomes.every((outcome) => outcome?.ok !== true)
      ? 'nothing-made'
      : batch.timedOut
        ? 'time-limit'
        : undefined;
    if (!(await renewLease(editionId, holder))) return { recorded: 0, failed: 0, stuck: undefined };
    const made: RecordedWord[] = [];
    for (const word of words) {
      const own = requests.flatMap((request, index) =>
        request.word === word ? [{ ...request, outcome: outcomes[index] }] : [],
      );
      const files: { file: NewRecording; bytes: Uint8Array }[] = [];
      for (const { slot, outcome } of own) {
        if (outcome?.ok !== true) break;
        files.push({
          file: {
            wordId: word.id,
            ...slot,
            hash: createHash('sha256').update(outcome.bytes).digest('hex'),
            size: outcome.bytes.byteLength,
            durationMs: outcome.durationMs,
          },
          bytes: outcome.bytes,
        });
      }
      // A Word puts nothing unless every slot of it was made.
      if (files.length < own.length) continue;
      for (const { file, bytes } of files)
        await store.put(recordingPath(file), bytes, 'audio/mpeg');
      made.push({
        wordId: word.id,
        read: readOf(word.fields),
        files: files.map(({ file }) => file),
      });
    }
    const saved = await rows.saveRecordings(editionId, made, putSince);
    const recorded = saved.ok ? saved.recorded : [];
    await markFailures(editionId, words, recorded);
    return { recorded: recorded.length, failed: words.length - recorded.length, stuck };
  }

  /** Stamps the Words the run failed for, and clears the stamp of the ones it recorded. */
  async function markFailures(
    editionId: string,
    words: readonly { readonly id: string }[],
    recorded: readonly string[],
  ) {
    const done = new Set(recorded);
    const stamp = async (ids: string[], recordingFailedAt: Date | null) => {
      if (ids.length === 0) return;
      await db
        .update(contentWords)
        .set({ recordingFailedAt })
        .where(and(eq(contentWords.editionId, editionId), inArray(contentWords.id, ids)));
    };
    await stamp(
      words.filter(({ id }) => !done.has(id)).map(({ id }) => id),
      clock.now(),
    );
    await stamp([...done], null);
  }

  return { recordEdition };
}

const readOf = ({ lemma, stress }: Pick<Word, 'lemma' | 'stress'>) => ({ lemma, stress });
