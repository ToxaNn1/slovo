import type { RecordKind } from '@slovo/content-rules';
import { CONTENT_PAGE_SIZE, type RecordingsFilter } from '@slovo/contracts/admin-api';
import { contentReport, missedTargets } from '@slovo/language-pack';
import type { EditionRegistry } from '@slovo/server-core';
import { and, eq } from 'drizzle-orm';

import type { Database } from '../database/database';
import { contentCuratedCollections } from '../database/schema';
import { labelOf } from './content-write';
import { importedVersion, readersOf, READ_ONLY, type KeptRecords } from './content-writes-records';
import { mediaGaps, voicesRecorded } from './media-rows';
import { quoteCheckCounts, sourceRefusal } from './quote-check';

/**
 * What the content editor reads of the Edition's live content: its report
 * against the content targets, one record, and a page of the records of a kind.
 */
export function createContentReads({
  database,
  editions,
  kept,
}: {
  database: Database;
  editions: EditionRegistry;
  kept: KeptRecords;
}) {
  const { db } = database;

  /** The counts of the Edition's live content against its content targets. */
  async function report(editionId: string) {
    const edition = editions.find(editionId);
    if (edition === undefined) return { ok: false, reason: 'not-found' } as const;
    const contentTargets = edition.config.contentTargets ?? {};
    return db.transaction(async (tx) => {
      const contentVersion = await importedVersion(tx, editionId);
      if (contentVersion === undefined) return { ok: false, reason: 'not-imported' } as const;
      const records = await kept.recordsAt(tx, editionId, contentVersion);
      const fieldsOf = <T>(rows: readonly { readonly fields: T }[]) =>
        rows.map((row) => row.fields);
      const counted = contentReport({
        categories: edition.config.categories,
        correctionCategories: edition.config.correctionCategories,
        words: fieldsOf(records.word),
        corrections: fieldsOf(records.correction),
        idioms: fieldsOf(records.idiom),
      });
      return {
        ok: true as const,
        contentVersion,
        // The API's arrays are its own.
        report: {
          ...counted,
          wordsPerCategory: [...counted.wordsPerCategory],
          rarity: [...counted.rarity],
          correctionsPerType: [...counted.correctionsPerType],
          correctionsPerCategory: [...counted.correctionsPerCategory],
          idiomsPerType: [...counted.idiomsPerType],
          media: await mediaGaps(tx, editionId, {
            wordIds: records.word.filter((row) => !row.fields.retired).map((row) => row.id),
            voices: edition.config.narratorVoices.voices.map(({ id }) => id),
          }),
        },
        targets: contentTargets,
        missed: missedTargets(counted, contentTargets),
        quoteCheck: await quoteCheckCounts(tx, editionId),
      };
    }, READ_ONLY);
  }

  /** A record's fields and its record version, which an edit is made from. */
  async function record(editionId: string, kind: RecordKind, id: string) {
    if (editions.find(editionId) === undefined) return { ok: false, reason: 'not-found' } as const;
    return db.transaction(async (tx) => {
      if ((await importedVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' } as const;
      }
      const [current] = await readersOf(tx, editionId, id)[kind]();
      if (current === undefined) return { ok: false, reason: 'not-found' } as const;
      const [appeared] =
        kind === 'curatedCollection'
          ? await tx
              .select({ appearedAt: contentCuratedCollections.appearedAt })
              .from(contentCuratedCollections)
              .where(
                and(
                  eq(contentCuratedCollections.editionId, editionId),
                  eq(contentCuratedCollections.id, id),
                ),
              )
          : [];
      const source = 'sources' in current.fields ? current.fields.sources[0]?.url : undefined;
      const refused = source === undefined ? undefined : await sourceRefusal(tx, source);
      return {
        ok: true,
        fields: current.fields,
        recordVersion: current.recordVersion,
        retired: 'retired' in current.fields && current.fields.retired === true,
        ...('needsNewRecording' in current ? { needsNewRecording: current.needsNewRecording } : {}),
        ...(appeared === undefined ? {} : { appearedAt: appeared.appearedAt.toISOString() }),
        ...(refused === undefined
          ? {}
          : { sourceRefused: { status: refused.status, at: refused.at.toISOString() } }),
      } as const;
    }, READ_ONLY);
  }

  /**
   * The records of a kind the content editor lists: by a text query in their
   * label, a Category (only Words and Corrections have one) and ids, retired ones on request, one page of `CONTENT_PAGE_SIZE` in label
   * then id order, with the count of every match.
   */
  async function list(
    editionId: string,
    kind: RecordKind,
    {
      query = '',
      retired = false,
      categoryId,
      ids,
      recordings,
      page = 1,
    }: {
      query?: string | undefined;
      retired?: boolean | undefined;
      categoryId?: string | undefined;
      ids?: readonly string[] | undefined;
      recordings?: RecordingsFilter | undefined;
      page?: number | undefined;
    } = {},
  ) {
    const edition = editions.find(editionId);
    if (edition === undefined) return { ok: false, reason: 'not-found' } as const;
    return db.transaction(async (tx) => {
      const contentVersion = await importedVersion(tx, editionId);
      if (contentVersion === undefined) return { ok: false, reason: 'not-imported' } as const;
      const needle = query.trim().toLocaleLowerCase();
      // A Word's Recordings as «N з M» (ADR 0195).
      const { voices, sample } = edition.config.narratorVoices;
      const voiced =
        kind === 'word'
          ? await voicesRecorded(tx, editionId, {
              voices: voices.map(({ id }) => id),
              sampleWord: sample.word,
            })
          : undefined;
      const records = (await kept.recordsAt(tx, editionId, contentVersion))[kind]
        .map((row) => {
          const fields: Readonly<Record<string, unknown>> = row.fields;
          const category = fields['categoryId'];
          return {
            id: row.id,
            kind,
            label: labelOf(kind, fields),
            ...(typeof category === 'string' ? { categoryId: category } : {}),
            retired: fields['retired'] === true,
            recordVersion: row.recordVersion,
            ...(voiced === undefined
              ? {}
              : {
                  recordings: {
                    live: voiced.recorded(row.id),
                    of: voices.length,
                    allVoices: voiced.allVoices.has(row.id),
                  },
                }),
          };
        })
        .filter((row) => retired || !row.retired)
        .filter(
          (row) =>
            recordings === undefined ||
            (row.recordings !== undefined &&
              (row.recordings.live === row.recordings.of) === (recordings === 'complete')),
        )
        .filter((row) => categoryId === undefined || row.categoryId === categoryId)
        .filter((row) => ids === undefined || ids.includes(row.id))
        .filter((row) => needle === '' || row.label.toLocaleLowerCase().includes(needle))
        .sort((a, b) => a.label.localeCompare(b.label) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const start = (page - 1) * CONTENT_PAGE_SIZE;
      return {
        ok: true,
        records: records.slice(start, start + CONTENT_PAGE_SIZE),
        total: records.length,
      } as const;
    }, READ_ONLY);
  }

  return { report, record, list };
}
