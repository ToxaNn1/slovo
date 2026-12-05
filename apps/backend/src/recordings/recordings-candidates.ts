/**
 * The Words of an Edition the Recordings job records next: the live Words
 * that miss a live Recording in one of their slots, or whose Lemma or Stress
 * changed.
 */
import type { RecordingKind } from '@slovo/contracts';
import type { Edition } from '@slovo/server-core';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { contentWords, mediaRecordings, wordsInAllVoices } from '../database/schema';
import { RECORDING_KINDS } from './recording-text';

/** One Recording of a Word: its Narrator Voice and Recording Kind. */
export interface Slot {
  readonly narratorVoice: string;
  readonly recordingKind: RecordingKind;
}

export function createRecordingCandidates({
  database,
  batch,
}: {
  database: Database;
  /** The most Words one run records per Edition. */
  batch: number;
}) {
  const { db } = database;

  /**
   * The Edition's live Words that need Recordings, each with the slots it
   * misses: in the default voice, or in every voice for a Word in all voices.
   * The Words the job never failed for come first, in id order, then the
   * ones it failed for, longest ago first, so a Word that always fails never
   * holds the batch.
   */
  async function candidates(edition: Edition) {
    const editionId = edition.config.id;
    const { default: defaultVoice, voices: declared, sample } = edition.config.narratorVoices;
    const voices = declared.map(({ id }) => id);
    const liveCount = (of: readonly string[]) => sql`(select count(*) from ${mediaRecordings} r
      where r.edition_id = ${contentWords.editionId} and r.word_id = ${contentWords.id}
        and r.retired_at is null
        and r.narrator_voice in (${sql.join(
          of.map((voice) => sql`${voice}`),
          sql`, `,
        )})
        and r.recording_kind in (${sql.join(
          RECORDING_KINDS.map((kind) => sql`${kind}`),
          sql`, `,
        )}))`;
    const allVoices = sql<boolean>`(${contentWords.id} = ${sample.word} or exists (
      select 1 from ${wordsInAllVoices} l
      where l.edition_id = ${contentWords.editionId} and l.word_id = ${contentWords.id}))`;
    const words = await db
      .select({
        id: contentWords.id,
        fields: contentWords.fields,
        allVoices,
      })
      .from(contentWords)
      .where(
        and(
          eq(contentWords.editionId, editionId),
          eq(contentWords.retired, false),
          sql`(${contentWords.needsNewRecording}
            or ${liveCount([defaultVoice])} < ${RECORDING_KINDS.length}
            or (${allVoices} and ${liveCount(voices)} < ${voices.length * RECORDING_KINDS.length}))`,
        ),
      )
      .orderBy(sql`${contentWords.recordingFailedAt} asc nulls first`, asc(contentWords.id))
      .limit(batch);
    if (words.length === 0) return [];
    const held = await db
      .select({
        wordId: mediaRecordings.wordId,
        narratorVoice: mediaRecordings.narratorVoice,
        recordingKind: mediaRecordings.recordingKind,
      })
      .from(mediaRecordings)
      .where(
        and(
          eq(mediaRecordings.editionId, editionId),
          inArray(
            mediaRecordings.wordId,
            words.map(({ id }) => id),
          ),
          isNull(mediaRecordings.retiredAt),
        ),
      );
    const slotsIn = (of: readonly string[]): Slot[] =>
      of.flatMap((narratorVoice) =>
        RECORDING_KINDS.map((recordingKind) => ({ narratorVoice, recordingKind })),
      );
    const every = slotsIn(voices);
    const onlyDefault = slotsIn([defaultVoice]);
    const slotOf = (wordId: string, { narratorVoice, recordingKind }: Slot) =>
      `${wordId}/${narratorVoice}/${recordingKind}`;
    const live = new Set(held.map((row) => slotOf(row.wordId, row)));
    return words.map(({ allVoices: inAll, ...word }) => {
      const own = inAll ? every : onlyDefault;
      const missing = own.filter((slot) => !live.has(slotOf(word.id, slot)));
      // A flagged Word with every slot live reads text it no longer has: record it all again.
      return { ...word, slots: missing.length === 0 ? own : missing };
    });
  }

  return { candidates };
}

/** The Words a run of the job records for one Edition. */
export type RecordingCandidate = Awaited<
  ReturnType<ReturnType<typeof createRecordingCandidates>['candidates']>
>[number];
