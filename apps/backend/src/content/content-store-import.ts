import type { RecordKind } from '@slovo/content-rules';
import type { BuildError, SnapshotSource } from '@slovo/language-pack';
import { readEditionWithSnapshot } from '@slovo/language-pack';
import type { Clock, EditionRegistry } from '@slovo/server-core';
import type { ContentSnapshot } from '@slovo/contracts/api';
import { and, eq, inArray } from 'drizzle-orm';

import type { Database } from '../database/database';
import {
  contentCorrections,
  contentCrosswordDays,
  contentCuratedCollections,
  contentIdioms,
  contentIds,
  contentSynonymRows,
  contentTips,
  contentVersions,
  contentWords,
  quoteChecks,
} from '../database/schema';
import {
  ENTRY_KINDS,
  holdContentVersion,
  needsNewRecordingOf,
  RECORD_KINDS,
  restoredAppearance,
  retireUnheld,
  TABLES,
} from './content-records';
import { newBatch } from './batches';

/** How many records of each kind an import wrote. */
export interface ImportCounts {
  readonly words: number;
  readonly idioms: number;
  readonly corrections: number;
  readonly tips: number;
  readonly synonymRows: number;
  readonly curatedCollections: number;
  readonly crosswordDays: number;
}

export type ImportResult =
  | { readonly ok: true; readonly contentVersion: number; readonly counts: ImportCounts }
  | { readonly ok: false; readonly reason: 'unknown-edition' | 'already-imported' }
  /** The snapshot breaks a content rule or the Edition does not read; each refusal names its rule when a rule refused it. */
  | { readonly ok: false; readonly reason: 'refused'; readonly refusals: readonly BuildError[] };

/** The content an import writes, checked by the shared content rules. */
type ImportedContent = NonNullable<SnapshotSource['valid']>['content'];

/** Rows a single insert sends, well inside Postgres's limit of parameters. */
const ROWS_PER_INSERT = 500;

/** Sends the rows in inserts of at most ROWS_PER_INSERT each. */
async function inChunks<R>(rows: readonly R[], insert: (chunk: R[]) => Promise<unknown>) {
  for (let start = 0; start < rows.length; start += ROWS_PER_INSERT) {
    await insert(rows.slice(start, start + ROWS_PER_INSERT));
  }
}

/** The import of a Content snapshot into the Edition's tables. */
export function createSnapshotImport({
  database,
  clock,
  editions,
}: {
  database: Database;
  clock: Clock;
  editions: EditionRegistry;
}) {
  const { db } = database;

  /**
   * Imports a content snapshot, as the backend answers it, through the shared
   * content rules, keeping every id and retired flag, all in one transaction:
   * a refusal writes nothing. An empty database of CI, Maestro or `pnpm dev`
   * starts from a committed one. The Edition's folder gives the config the
   * rules check against; the snapshot gives the ids and the content version.
   * A second import is refused unless overridden, and then replaces every
   * record of the snapshot one version on, so no device ever sees a lower
   * version, and retires the Entries the snapshot no longer holds. Its media
   * rows are not imported: their files live in the Media Store (ADR 0099).
   */
  async function importSnapshot(
    editionId: string,
    editionDir: string,
    snapshot: ContentSnapshot,
    { override = false }: { readonly override?: boolean } = {},
  ): Promise<ImportResult> {
    if (editions.find(editionId) === undefined || snapshot.editionId !== editionId) {
      return { ok: false, reason: 'unknown-edition' };
    }
    const now = clock.now();
    const { valid, errors } = readEditionWithSnapshot(editionDir, snapshot, { today: now });
    if (valid === undefined) return { ok: false, reason: 'refused', refusals: errors };
    const registry = [
      snapshot.words,
      snapshot.idioms,
      snapshot.corrections,
      snapshot.tips,
      snapshot.synonymRows,
      snapshot.curatedCollections,
    ].flatMap((records) => records.map(({ id }) => id));
    return writeContent(editionId, valid.content, registry, override, now);
  }

  /** Writes checked content into the content tables in one transaction, as an import does. */
  function writeContent(
    editionId: string,
    content: ImportedContent,
    registry: readonly string[],
    override: boolean,
    now: Date,
  ): Promise<ImportResult> {
    return db.transaction(async (tx) => {
      // Under the Edition's write lock, as every other content write.
      const held = await holdContentVersion(tx, editionId);
      if (held !== undefined && !override)
        return { ok: false, reason: 'already-imported' } as const;
      const contentVersion = held === undefined ? content.contentVersion : held + 1;
      // A record an override imports again goes one version on from the one it
      // had, so a form opened before the import is still stale after it.
      const versionsOf = new Map<RecordKind, ReadonlyMap<string, number>>();
      for (const kind of RECORD_KINDS) {
        const table = TABLES[kind];
        const rows = await tx
          .select({ id: table.id, recordVersion: table.recordVersion })
          .from(table)
          .where(eq(table.editionId, editionId));
        versionsOf.set(kind, new Map(rows.map(({ id, recordVersion }) => [id, recordVersion])));
      }
      const recordVersionOf = (kind: RecordKind, id: string) =>
        (versionsOf.get(kind)?.get(id) ?? 0) + 1;
      const batchId = await newBatch(tx, { editionId, changedBy: 'import', createdAt: now });
      const common = {
        editionId,
        contentVersion,
        changedBy: 'import' as const,
        changedAt: now,
        batchId,
      };
      const rowsOf = <T extends { readonly id: string; readonly retired?: boolean }>(
        kind: RecordKind,
        records: readonly T[],
      ) =>
        records.map((fields) => ({
          ...common,
          recordVersion: recordVersionOf(kind, fields.id),
          id: fields.id,
          fields,
          retired: fields.retired ?? false,
        }));
      const stored = new Map(
        (
          await tx
            .select({
              id: contentWords.id,
              fields: contentWords.fields,
              needsNewRecording: contentWords.needsNewRecording,
            })
            .from(contentWords)
            .where(eq(contentWords.editionId, editionId))
        ).map((word) => [word.id, word]),
      );
      // A snapshot names the Words that already wait for new Recordings.
      const waiting = new Set(content.needsNewRecording);
      const words = [];
      for (const row of rowsOf('word', content.words)) {
        const needsNewRecording = await needsNewRecordingOf(tx, {
          editionId,
          word: row.fields,
          before: stored.get(row.id),
          contentVersion,
          now,
        });
        words.push({ ...row, needsNewRecording: needsNewRecording || waiting.has(row.id) });
      }
      const crosswordDays = (content.crosswordDays ?? []).map((fields) => ({
        ...common,
        recordVersion: recordVersionOf('crosswordDay', fields.date),
        id: fields.date,
        fields,
        retired: fields.retired ?? false,
      }));
      const importedIds: Readonly<Record<RecordKind, readonly string[]>> = {
        word: content.words.map(({ id }) => id),
        idiom: content.idioms.map(({ id }) => id),
        correction: content.corrections.map(({ id }) => id),
        tip: content.tips.map(({ id }) => id),
        synonymRow: content.synonymRows.map(({ id }) => id),
        curatedCollection: (content.curatedCollections ?? []).map(({ id }) => id),
        crosswordDay: crosswordDays.map(({ id }) => id),
      };
      // Retire, never delete (ADR 0090): an Entry the snapshot no longer holds
      // is retired one version on, so a device's Patch retires it too. A
      // Curated Collection or Crossword Day the snapshot no longer holds stays
      // as it is: it is retired by a write, never by the import.
      for (const kind of ENTRY_KINDS) {
        await retireUnheld(tx, kind, importedIds[kind], common);
      }
      for (const kind of RECORD_KINDS) {
        const table = TABLES[kind];
        const ids = importedIds[kind];
        if (ids.length === 0) continue;
        await tx
          .delete(table)
          .where(and(eq(table.editionId, editionId), inArray(table.id, [...ids])));
      }
      // Every imported record is checked in CI: its checks go.
      await tx.delete(quoteChecks).where(eq(quoteChecks.editionId, editionId));
      await inChunks(words, (rows) => tx.insert(contentWords).values(rows));
      await inChunks(rowsOf('idiom', content.idioms), (rows) =>
        tx.insert(contentIdioms).values(rows),
      );
      await inChunks(rowsOf('correction', content.corrections), (rows) =>
        tx.insert(contentCorrections).values(rows),
      );
      await inChunks(rowsOf('tip', content.tips), (rows) => tx.insert(contentTips).values(rows));
      await inChunks(rowsOf('synonymRow', content.synonymRows), (rows) =>
        tx.insert(contentSynonymRows).values(rows),
      );
      // An imported collection is restored as new: it appears from the start of its date.
      const collections = rowsOf('curatedCollection', content.curatedCollections ?? []).map(
        (row) => ({
          ...row,
          appearedAt: restoredAppearance(row.fields.publishedOn, undefined),
        }),
      );
      await inChunks(collections, (rows) => tx.insert(contentCuratedCollections).values(rows));
      await inChunks(crosswordDays, (rows) => tx.insert(contentCrosswordDays).values(rows));
      await inChunks(
        registry.map((id) => ({ editionId, id, registeredAt: now })),
        (rows) => tx.insert(contentIds).values(rows).onConflictDoNothing(),
      );
      await tx
        .insert(contentVersions)
        .values({ editionId, contentVersion, importedAt: now, updatedAt: now })
        .onConflictDoUpdate({
          target: contentVersions.editionId,
          set: { contentVersion, updatedAt: now },
        });
      return {
        ok: true,
        contentVersion,
        counts: {
          words: content.words.length,
          idioms: content.idioms.length,
          corrections: content.corrections.length,
          tips: content.tips.length,
          synonymRows: content.synonymRows.length,
          curatedCollections: content.curatedCollections?.length ?? 0,
          crosswordDays: content.crosswordDays?.length ?? 0,
        },
      } as const;
    });
  }

  return { importSnapshot };
}
