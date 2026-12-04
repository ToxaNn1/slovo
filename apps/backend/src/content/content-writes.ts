import {
  ID_PREFIX,
  checkWrite,
  contentSetOf,
  parseRecord,
  recordFileOf,
  recordIdOf,
  type AuthoredRecord,
  type RecordKind,
  type Refusal,
} from '@slovo/content-rules';
import { CONTENT_PAGE_SIZE, type RecordingsFilter } from '@slovo/contracts/admin-api';
import { contentReport, missedTargets } from '@slovo/language-pack';
import {
  editionDateOf,
  type Actor,
  type Edition,
  type Clock,
  type EditionRegistry,
  type Random,
} from '@slovo/server-core';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import type { Database } from '../database/database';
import {
  holdContentVersion,
  publishContentVersion,
  saveRecord,
  TABLES,
  writeLogged,
} from './content-records';
import { createBatches, type RecordWrites } from './batches';
import { mediaGaps, voicesRecorded } from './media-rows';
import { quoteCheckCounts, sourceRefusal } from './quote-check';
import {
  actionLog,
  contentCorrections,
  contentCrosswordDays,
  contentCuratedCollections,
  contentDrafts,
  contentIdioms,
  contentIds,
  contentSynonymRows,
  contentTips,
  contentVersions,
  contentWords,
  wordsInAllVoices,
} from '../database/schema';

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const ID_LENGTH = 6;

/** What a write published, or held as a Draft (ADR 0220). */
export interface Written {
  readonly status: 'published' | 'held';
  readonly id: string;
  readonly recordVersion: number;
  readonly contentVersion: number;
  readonly batchId: string;
  readonly needsNewRecording?: boolean;
}

/** Why a write or a read of the content queue was not done. */
export type WriteRefusal =
  | { readonly ok: false; readonly reason: 'not-found' | 'not-imported' }
  | { readonly ok: false; readonly reason: 'refused'; readonly refusals: readonly Refusal[] }
  | { readonly ok: false; readonly reason: 'stale'; readonly currentVersion: number };

export type WriteResult = { readonly ok: true; readonly written: Written } | WriteRefusal;

/** Who a write comes from: an Агент by its token, or an Admin user of a session in the content editor. */
export type Writer =
  | { readonly kind: 'agent'; readonly name: string }
  | { readonly kind: 'admin-user'; readonly email: string };

/** The field a record of each kind is listed by in the content editor. */
const LABEL_FIELD: Readonly<Record<RecordKind, string>> = {
  word: 'lemma',
  correction: 'nonStandardForm',
  idiom: 'expression',
  synonymRow: 'dominant',
  tip: 'title',
  curatedCollection: 'name',
  crosswordDay: 'date',
};

/** The text a record is listed and searched by. */
export function labelOf(kind: RecordKind, fields: Readonly<Record<string, unknown>>): string {
  const value = fields[LABEL_FIELD[kind]];
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    const text = Object.values(value).find((part) => typeof part === 'string');
    if (typeof text === 'string') return text;
  }
  return typeof fields['id'] === 'string' ? fields['id'] : '';
}

/** The field of a record of each kind that says in a line what it is. */
const LINE_FIELD: Readonly<Record<RecordKind, string | undefined>> = {
  word: 'primaryDefinition',
  correction: 'explanation',
  idiom: 'primaryDefinition',
  synonymRow: 'meaning',
  tip: 'explanation',
  curatedCollection: 'description',
  crosswordDay: undefined,
};

/** The longest line the Content queue shows of a record. */
const LINE_LENGTH = 140;

/** A short line of the record: its Definition, meaning, Correction or the like; empty when its kind has none. */
export function lineOf(kind: RecordKind, fields: Readonly<Record<string, unknown>>): string {
  const field = LINE_FIELD[kind];
  const value = field === undefined ? undefined : fields[field];
  if (typeof value !== 'string') return '';
  return value.length > LINE_LENGTH ? `${value.slice(0, LINE_LENGTH - 1)}…` : value;
}

/** One write of a record: what it changes, from which record version, in which batch. */
export type ContentWrite =
  | { readonly op: 'create'; readonly fields: Readonly<Record<string, unknown>> }
  | {
      readonly op: 'edit';
      readonly id: string;
      readonly recordVersion: number;
      readonly fields: Readonly<Record<string, unknown>>;
    }
  | {
      readonly op: 'retire';
      readonly id: string;
      readonly recordVersion: number;
      /** The Word that replaces the Retired Word (ADR 0214). */
      readonly replacedBy?: string | undefined;
    };

/** A record as a row keeps it: the fields with what each save keeps beside them. */
export interface StoredRecord {
  readonly id: string;
  readonly fields: object;
  readonly recordVersion: number;
}

/** A stale write's refusal, with the record's current version. */
export const staleAt = (currentVersion: number): WriteRefusal => ({
  ok: false,
  reason: 'stale',
  currentVersion,
});

/** Thrown to undo a save run only for its checks. */
class Undone extends Error {}

/** A refusal met inside a write's transaction, thrown so that the transaction rolls back. */
export class Refused extends Error {
  constructor(readonly refusal: WriteRefusal) {
    super(refusal.reason);
  }
}

/**
 * Why a write of a Crossword day is refused by its date, the day's id: an
 * edit keeps the date, and an added day takes a date no day has.
 */
function datedRefusal(
  kind: RecordKind,
  change: ContentWrite,
  days: readonly { readonly id: string }[],
): Refusal | undefined {
  if (kind !== 'crosswordDay' || change.op === 'retire') return undefined;
  const date = change.fields['date'];
  const file = recordFileOf(kind, change.op === 'edit' ? change.id : String(date));
  if (change.op === 'edit' && date !== change.id) {
    return {
      rule: 'crossword-day-date',
      file,
      field: 'date',
      message: `A day keeps its date: ${change.id}`,
    };
  }
  if (change.op === 'create' && days.some(({ id }) => id === date)) {
    return {
      rule: 'duplicate-id',
      file,
      field: 'date',
      message: `The day of ${String(date)} is already written: edit it instead`,
    };
  }
  return undefined;
}

/**
 * Why a write is refused by the Word it names as replacing a Retired Word
 * (ADR 0214): a link, new or changed, names a live Word of the Edition that
 * is not the Word itself. A link the record already has stays as it is, for
 * the replacing Word may be Retired later.
 */
function replacedByRefusal(
  kind: RecordKind,
  id: string,
  change: ContentWrite,
  current: StoredRecord | undefined,
  words: readonly { readonly id: string; readonly fields: { readonly retired?: boolean } }[],
): Refusal | undefined {
  const replacedBy = change.op === 'retire' ? change.replacedBy : change.fields['replacedBy'];
  if (replacedBy === undefined) return undefined;
  const refusal = (message: string): Refusal => ({
    rule: 'replaced-by',
    file: recordFileOf(kind, id),
    field: 'replacedBy',
    message,
  });
  if (kind !== 'word') {
    // Of an edit or a create the kind's own schema speaks.
    return change.op === 'retire'
      ? refusal('Only a Word names the Word that replaces it')
      : undefined;
  }
  const had =
    current !== undefined && 'replacedBy' in current.fields ? current.fields.replacedBy : undefined;
  if (replacedBy === had) return undefined;
  if (replacedBy === id) return refusal('A Word is not replaced by itself');
  return words.some((word) => word.id === replacedBy && !word.fields.retired)
    ? undefined
    : refusal(`Not a live Word of the Edition: ${JSON.stringify(replacedBy)}`);
}

/**
 * The content write API's store (ADR 0090): every write runs in one
 * transaction, one at a time per Edition, through the shared content rules,
 * and publishes a new content version with its Action log row.
 */
export function createContentWrites({
  database,
  clock,
  random,
  editions,
}: {
  database: Database;
  clock: Clock;
  random: Random;
  editions: EditionRegistry;
}) {
  const { db } = database;
  // A read sees one content version throughout and takes no lock.
  const readOnly = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

  /** A reader of each kind of the Edition's records; with an id, of only the record of that id. */
  function readersOf(tx: Tx, editionId: string, id?: string) {
    const of = (table: { editionId: AnyPgColumn; id: AnyPgColumn }) =>
      id === undefined
        ? eq(table.editionId, editionId)
        : and(eq(table.editionId, editionId), eq(table.id, id));
    return {
      word: () =>
        tx
          .select({
            id: contentWords.id,
            fields: contentWords.fields,
            recordVersion: contentWords.recordVersion,
            needsNewRecording: contentWords.needsNewRecording,
          })
          .from(contentWords)
          .where(of(contentWords)),
      correction: () =>
        tx
          .select({
            id: contentCorrections.id,
            fields: contentCorrections.fields,
            recordVersion: contentCorrections.recordVersion,
          })
          .from(contentCorrections)
          .where(of(contentCorrections)),
      idiom: () =>
        tx
          .select({
            id: contentIdioms.id,
            fields: contentIdioms.fields,
            recordVersion: contentIdioms.recordVersion,
          })
          .from(contentIdioms)
          .where(of(contentIdioms)),
      synonymRow: () =>
        tx
          .select({
            id: contentSynonymRows.id,
            fields: contentSynonymRows.fields,
            recordVersion: contentSynonymRows.recordVersion,
          })
          .from(contentSynonymRows)
          .where(of(contentSynonymRows)),
      tip: () =>
        tx
          .select({
            id: contentTips.id,
            fields: contentTips.fields,
            recordVersion: contentTips.recordVersion,
          })
          .from(contentTips)
          .where(of(contentTips)),
      curatedCollection: () =>
        tx
          .select({
            id: contentCuratedCollections.id,
            fields: contentCuratedCollections.fields,
            recordVersion: contentCuratedCollections.recordVersion,
          })
          .from(contentCuratedCollections)
          .where(of(contentCuratedCollections)),
      crosswordDay: () =>
        tx
          .select({
            id: contentCrosswordDays.id,
            fields: contentCrosswordDays.fields,
            recordVersion: contentCrosswordDays.recordVersion,
          })
          .from(contentCrosswordDays)
          .where(of(contentCrosswordDays)),
    };
  }

  /** Every record of the Edition, by kind; with an id, only the record of that id. */
  async function recordsOf(tx: Tx, editionId: string, id?: string) {
    const read = readersOf(tx, editionId, id);
    return {
      word: await read.word(),
      correction: await read.correction(),
      idiom: await read.idiom(),
      synonymRow: await read.synonymRow(),
      tip: await read.tip(),
      curatedCollection: await read.curatedCollection(),
      crosswordDay: await read.crosswordDay(),
    };
  }

  /** The rows of every record, without what changes with no new content version (a Word's «needs new recording»). */
  const keptOf = (read: Awaited<ReturnType<typeof recordsOf>>) => ({
    ...read,
    word: read.word.map(({ id, fields, recordVersion }) => ({ id, fields, recordVersion })),
  });
  type Kept = ReturnType<typeof keptOf>;

  /**
   * The Edition's records at each content version last seen: every
   * change of a record raises the content version, so the records of one
   * version are read once and kept, not read again by every write and report.
   */
  const kept = new Map<string, { readonly contentVersion: number; readonly records: Kept }>();

  /** Every record of the Edition at the content version the caller holds or reads at. */
  async function recordsAt(tx: Tx, editionId: string, contentVersion: number): Promise<Kept> {
    const found = kept.get(editionId);
    if (found?.contentVersion === contentVersion) return found.records;
    const records = keptOf(await recordsOf(tx, editionId));
    kept.set(editionId, { contentVersion, records });
    return records;
  }

  /** The records with the saved one in place of the row of its id, or added. */
  function withSaved(records: Kept, record: AuthoredRecord, recordVersion: number): Kept {
    const id = recordIdOf(record);
    const put = <F>(
      rows: readonly { id: string; fields: F; recordVersion: number }[],
      fields: F,
    ) => [...rows.filter((row) => row.id !== id), { id, fields, recordVersion }];
    switch (record.kind) {
      case 'word':
        return { ...records, word: put(records.word, record.entry) };
      case 'correction':
        return { ...records, correction: put(records.correction, record.entry) };
      case 'idiom':
        return { ...records, idiom: put(records.idiom, record.entry) };
      case 'synonymRow':
        return { ...records, synonymRow: put(records.synonymRow, record.entry) };
      case 'tip':
        return { ...records, tip: put(records.tip, record.entry) };
      case 'curatedCollection':
        return { ...records, curatedCollection: put(records.curatedCollection, record.entry) };
      case 'crosswordDay':
        return { ...records, crosswordDay: put(records.crosswordDay, record.entry) };
    }
  }

  /** The Edition's content version as a read sees it, without a lock; none while it is not imported. */
  async function importedVersion(tx: Tx, editionId: string) {
    const [imported] = await tx
      .select({ contentVersion: contentVersions.contentVersion })
      .from(contentVersions)
      .where(eq(contentVersions.editionId, editionId));
    return imported?.contentVersion;
  }

  /** A new id of the kind that the Edition never gave, registered at once. */
  async function newId(tx: Tx, editionId: string, kind: Exclude<RecordKind, 'crosswordDay'>) {
    for (;;) {
      let id = ID_PREFIX[kind];
      for (let index = 0; index < ID_LENGTH; index += 1) {
        id += ID_ALPHABET.charAt(random.int(ID_ALPHABET.length));
      }
      const [registered] = await tx
        .insert(contentIds)
        .values({ editionId, id, registeredAt: clock.now() })
        .onConflictDoNothing()
        .returning({ id: contentIds.id });
      if (registered !== undefined) return id;
    }
  }

  /**
   * Checks a write against `records`, the content it is made on: its id,
   * issued at once for a new record, and the record it saves. A refusal is
   * thrown, so that the transaction rolls back the id with the rest; the
   * content rules' refusals come back, for the kind's own rules refuse first.
   */
  async function prepare(
    tx: Tx,
    {
      edition,
      editionId,
      kind,
      change,
      current,
      records,
      id: issued,
      now,
    }: {
      edition: Edition;
      editionId: string;
      kind: RecordKind;
      change: ContentWrite;
      current: StoredRecord | undefined;
      records: Kept;
      /** The id a Draft already has. */
      id?: string | undefined;
      now: Date;
    },
  ) {
    const dated = datedRefusal(kind, change, records.crosswordDay);
    if (dated !== undefined) throw new Refused({ ok: false, reason: 'refused', refusals: [dated] });
    const id =
      issued ??
      current?.id ??
      (kind === 'crosswordDay'
        ? String(change.op === 'create' ? change.fields['date'] : '')
        : await newId(tx, editionId, kind));
    const link = replacedByRefusal(kind, id, change, current, records.word);
    if (link !== undefined) throw new Refused({ ok: false, reason: 'refused', refusals: [link] });
    const fields =
      change.op === 'retire'
        ? {
            ...current?.fields,
            retired: true,
            ...(change.replacedBy === undefined ? {} : { replacedBy: change.replacedBy }),
          }
        : change.fields;
    const fieldsOf = <T>(rows: readonly { readonly fields: T }[]) => rows.map((row) => row.fields);
    const set = contentSetOf({
      word: fieldsOf(records.word),
      correction: fieldsOf(records.correction),
      idiom: fieldsOf(records.idiom),
      synonymRow: fieldsOf(records.synonymRow),
      tip: fieldsOf(records.tip),
      curatedCollection: fieldsOf(records.curatedCollection),
      crosswordDay: fieldsOf(records.crosswordDay),
    });
    const checked = checkWrite(
      edition.config,
      set,
      { kind, id, fields },
      { today: now, editionDate: editionDateOf(now) },
    );
    if (!checked.parsed)
      throw new Refused({ ok: false, reason: 'refused', refusals: [...checked.refusals] });
    return { id, record: checked.record, refusals: checked.refusals };
  }

  /**
   * Saves a prepared record through the ordinary save: the kind's own rules
   * refuse first, then the content rules; a refusal is thrown.
   */
  async function save(
    tx: Tx,
    prepared: Awaited<ReturnType<typeof prepare>>,
    columns: Parameters<typeof saveRecord>[2],
  ) {
    const saved = await saveRecord(tx, prepared.record, columns, 'authored');
    if (!saved.ok) throw new Refused({ ok: false, reason: 'refused', refusals: [saved.refusal] });
    if (prepared.refusals.length > 0)
      throw new Refused({ ok: false, reason: 'refused', refusals: [...prepared.refusals] });
    return saved;
  }

  /** The records with the Drafts applied, each parsed as it was when checked. */
  function withDrafts(
    records: Kept,
    drafts: readonly (typeof contentDrafts.$inferSelect)[],
    except?: { readonly kind: RecordKind; readonly id: string },
  ): Kept {
    let applied = records;
    for (const draft of drafts) {
      if (draft.kind === except?.kind && draft.id === except.id) continue;
      const parsed = parseRecord(draft.kind, recordFileOf(draft.kind, draft.id), draft.fields);
      if (!parsed.ok) throw new Error(`the Draft ${draft.id} does not parse`);
      applied = withSaved(applied, parsed.record, (draft.baseVersion ?? 0) + 1);
    }
    return applied;
  }

  /**
   * Runs the save of a checked Draft and undoes it: the kind's own rules
   * (a Curated Collection's appearance) check a Draft as they check a save.
   */
  async function trySave(
    tx: Tx,
    prepared: Awaited<ReturnType<typeof prepare>>,
    columns: Parameters<typeof saveRecord>[2],
  ) {
    try {
      await tx.transaction(async (savepoint) => {
        await save(savepoint, prepared, columns);
        throw new Undone();
      });
    } catch (error) {
      if (!(error instanceof Undone)) throw error;
    }
  }

  /** The record write path a Batch writes through (ADR 0090). */
  const recordWrites: RecordWrites = {
    async live(tx, editionId, kind, id) {
      const [live] = await readersOf(tx, editionId, id)[kind]();
      return live;
    },
    async check(
      tx,
      {
        edition,
        editionId,
        kind,
        change,
        current,
        id,
        recordVersion,
        contentVersion,
        drafts,
        changedBy,
        batchId,
        now,
      },
    ) {
      const records = withDrafts(await recordsAt(tx, editionId, contentVersion), drafts);
      const prepared = await prepare(tx, {
        edition,
        editionId,
        kind,
        change,
        current,
        records,
        id,
        now,
      });
      await trySave(tx, prepared, {
        editionId,
        recordVersion,
        contentVersion: contentVersion + 1,
        changedBy,
        changedAt: now,
        batchId,
      });
      return { id: prepared.id, fields: { ...prepared.record.entry } };
    },
    async publication(tx, { edition, editionId, contentVersion, now }) {
      let records = await recordsAt(tx, editionId, contentVersion);
      const published = contentVersion + 1;
      let saves = 0;
      return {
        async save({ kind, change, current, id, op, changedBy, batchId, who, reason }) {
          const saved = await tx.transaction(async (savepoint) => {
            const prepared = await prepare(savepoint, {
              edition,
              editionId,
              kind,
              change,
              current,
              records,
              id,
              now,
            });
            const recordVersion = (current?.recordVersion ?? 0) + 1;
            const { needsNewRecording } = await save(savepoint, prepared, {
              editionId,
              recordVersion,
              contentVersion: published,
              changedBy,
              changedAt: now,
              batchId,
            });
            await savepoint.insert(actionLog).values({
              who,
              at: now,
              ...writeLogged(kind, op, current, { recordVersion, fields: prepared.record.entry }),
              reason,
              editionId,
              batchId,
            });
            return {
              id: prepared.id,
              recordVersion,
              needsNewRecording,
              records: withSaved(records, prepared.record, recordVersion),
            };
          });
          records = saved.records;
          saves += 1;
          return saved;
        },
        async end() {
          if (saves > 0) await publishContentVersion(tx, editionId, published, now);
          const at = saves > 0 ? published : contentVersion;
          const final = records;
          return {
            contentVersion: at,
            // Kept once committed: a version rolled back is never kept as published.
            keep: () => kept.set(editionId, { contentVersion: at, records: final }),
          };
        },
      };
    },
  };

  /** The counts of the Edition's live content against its content targets. */
  async function report(editionId: string) {
    const edition = editions.find(editionId);
    if (edition === undefined) return { ok: false, reason: 'not-found' } as const;
    const contentTargets = edition.config.contentTargets ?? {};
    return db.transaction(async (tx) => {
      const contentVersion = await importedVersion(tx, editionId);
      if (contentVersion === undefined) return { ok: false, reason: 'not-imported' } as const;
      const records = await recordsAt(tx, editionId, contentVersion);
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
    }, readOnly);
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
    }, readOnly);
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
      const records = (await recordsAt(tx, editionId, contentVersion))[kind]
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
    }, readOnly);
  }

  /** A live record not checked at its record version: of no check, or of a write since. */
  const uncheckedOf = (kind: RecordKind, editionId: string) => {
    const table = TABLES[kind];
    return and(
      eq(table.editionId, editionId),
      eq(table.retired, false),
      sql`${table.checkedVersion} is distinct from ${table.recordVersion}`,
    );
  };

  /**
   * The records of a kind «Перегляд» shows: the count of the live records not
   * checked, and the first of them after the `skip` passed by, the newest change first.
   */
  async function unchecked(editionId: string, kind: RecordKind, skip = 0) {
    if (editions.find(editionId) === undefined) return { ok: false, reason: 'not-found' } as const;
    return db.transaction(async (tx) => {
      if ((await importedVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' } as const;
      }
      const table = TABLES[kind];
      const where = uncheckedOf(kind, editionId);
      const [counted] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(table)
        .where(where);
      const [first] = await tx
        .select({ id: table.id, fields: table.fields, recordVersion: table.recordVersion })
        .from(table)
        .where(where)
        .orderBy(desc(table.contentVersion), asc(table.id))
        .offset(skip)
        .limit(1);
      const total = counted?.total ?? 0;
      if (first === undefined) return { ok: true, total } as const;
      const fields: Readonly<Record<string, unknown>> = first.fields;
      return {
        ok: true,
        total,
        record: { id: first.id, fields, recordVersion: first.recordVersion },
      } as const;
    }, readOnly);
  }

  /**
   * An Admin user marks a record checked at its record version: the content
   * stays as it is, the Action log keeps a row.
   */
  async function check(
    email: string,
    {
      editionId,
      kind,
      id,
      recordVersion,
    }: { editionId: string; kind: RecordKind; id: string; recordVersion: number },
  ) {
    if (editions.find(editionId) === undefined) return { ok: false, reason: 'not-found' } as const;
    return db.transaction(async (tx) => {
      if ((await holdContentVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' } as const;
      }
      const table = TABLES[kind];
      const [current] = await tx
        .select({ recordVersion: table.recordVersion })
        .from(table)
        .where(and(eq(table.editionId, editionId), eq(table.id, id)));
      if (current === undefined) return { ok: false, reason: 'not-found' } as const;
      if (current.recordVersion !== recordVersion) {
        return { ok: false, reason: 'stale', currentVersion: current.recordVersion } as const;
      }
      await tx
        .update(table)
        .set({ checkedVersion: recordVersion })
        .where(and(eq(table.editionId, editionId), eq(table.id, id)));
      await tx.insert(actionLog).values({
        who: { kind: 'admin-user', email },
        at: clock.now(),
        what: `content.${kind}.check`,
        before: null,
        after: { id, recordVersion },
        reason: null,
        editionId,
        batchId: null,
      });
      return { ok: true, checked: { id, recordVersion } } as const;
    });
  }

  /**
   * An Admin user marks every live record of a kind not checked yet checked at
   * its record version, if their count is still the one the confirmation named:
   * one statement per table, in Postgres, each record with the Action log row of
   * a single check; no record's fields leave the database.
   */
  async function checkAll(
    email: string,
    {
      editionId,
      kind,
      total,
      reason,
    }: { editionId: string; kind: RecordKind; total: number; reason: string },
  ) {
    if (editions.find(editionId) === undefined) return { ok: false, reason: 'not-found' } as const;
    return db.transaction(async (tx) => {
      if ((await holdContentVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' } as const;
      }
      const table = TABLES[kind];
      const where = uncheckedOf(kind, editionId);
      const [counted] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(table)
        .where(where);
      const current = counted?.total ?? 0;
      if (current !== total) return { ok: false, reason: 'changed', total: current } as const;
      const who: Actor = { kind: 'admin-user', email };
      await tx.execute(sql`
        insert into ${actionLog} (who, at, what, before, after, reason, edition_id, batch_id)
        select ${JSON.stringify(who)}::jsonb, ${clock.now().toISOString()}::timestamptz,
          ${`content.${kind}.check`}, null,
          jsonb_build_object('id', ${table.id}, 'recordVersion', ${table.recordVersion}),
          ${reason}, ${editionId}, null
        from ${table} where ${where}`);
      await tx
        .update(table)
        .set({ checkedVersion: sql`${table.recordVersion}` })
        .where(where);
      return { ok: true, checked: current } as const;
    });
  }

  /**
   * An Admin user puts a live Word on the Edition's list of Words in all
   * voices, with an Action log row; the next run of the Recordings job
   * records it in the missing Narrator Voices (ADR 0195).
   */
  async function addOtherVoices(
    email: string,
    { editionId, id }: { editionId: string; id: string },
  ) {
    const edition = editions.find(editionId);
    if (edition === undefined) return { ok: false, reason: 'not-found' } as const;
    return db.transaction(async (tx) => {
      if ((await holdContentVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' } as const;
      }
      const [word] = await tx
        .select({ retired: contentWords.retired })
        .from(contentWords)
        .where(and(eq(contentWords.editionId, editionId), eq(contentWords.id, id)));
      if (word === undefined || word.retired) return { ok: false, reason: 'not-live' } as const;
      if (id === edition.config.narratorVoices.sample.word) {
        return { ok: false, reason: 'listed' } as const;
      }
      const added = await tx
        .insert(wordsInAllVoices)
        .values({ editionId, wordId: id, addedAt: clock.now() })
        .onConflictDoNothing()
        .returning({ wordId: wordsInAllVoices.wordId });
      if (added.length === 0) return { ok: false, reason: 'listed' } as const;
      await tx.insert(actionLog).values({
        who: { kind: 'admin-user', email },
        at: clock.now(),
        what: 'content.word.allVoices',
        before: null,
        after: { id },
        reason: null,
        editionId,
        batchId: null,
      });
      return { ok: true, id } as const;
    });
  }

  return {
    batches: createBatches({ database, clock, editions, writes: recordWrites }),
    report,
    record,
    list,
    unchecked,
    check,
    checkAll,
    addOtherVoices,
  };
}

export type ContentWrites = ReturnType<typeof createContentWrites>;
