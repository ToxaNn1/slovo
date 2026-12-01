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
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import type { Database } from '../database/database';
import {
  holdContentVersion,
  publishContentVersion,
  saveRecord,
  TABLES,
  toJson,
  writeLogged,
} from './content-records';
import { mediaGaps, voicesRecorded } from './media-rows';
import { quoteCheckCounts, sourceRefusal } from './quote-check';
import {
  actionLog,
  contentBatches,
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
  type ContentAuthor,
  type DraftOutcome,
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

/** The Action log's name for the writer. */
const whoOf = (writer: Writer) =>
  writer.kind === 'agent'
    ? { kind: 'agent' as const, name: writer.name }
    : { kind: 'admin-user' as const, email: writer.email };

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
interface StoredRecord {
  readonly id: string;
  readonly fields: object;
  readonly recordVersion: number;
}

/** What a write held as a Draft answers: the version it will publish at, the content version it left. */
export interface Held {
  readonly id: string;
  readonly recordVersion: number;
  readonly contentVersion: number;
  readonly batchId: string;
}

const DRAFT_OUTCOMES = ['published', 'skipped', 'returned'] as const satisfies DraftOutcome[];

/** A stale write's refusal, with the record's current version. */
const staleAt = (currentVersion: number): WriteRefusal => ({
  ok: false,
  reason: 'stale',
  currentVersion,
});

/** A batch's Draft of a record. */
const draftKey = (batchId: string, kind: RecordKind, id: string) =>
  and(eq(contentDrafts.batchId, batchId), eq(contentDrafts.kind, kind), eq(contentDrafts.id, id));

/**
 * The write a Draft publishes: a new record, or its fields replacing the
 * record's from the version the Draft was written from. A retire's fields
 * hold `retired` and the Word that replaces it already.
 */
function changeOf(draft: {
  readonly op: 'create' | 'edit' | 'retire';
  readonly id: string;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly baseVersion: number | null;
}): ContentWrite {
  return draft.op === 'create'
    ? { op: 'create', fields: draft.fields }
    : { op: 'edit', id: draft.id, recordVersion: draft.baseVersion ?? 1, fields: draft.fields };
}

/** Thrown to undo a save run only for its checks. */
class Undone extends Error {}

/** A refusal met inside a write's transaction, thrown so that the transaction rolls back. */
class Refused extends Error {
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
  /** A write published, with the Edition's records after it. */
  interface Published {
    readonly ok: true;
    readonly written: Written;
    readonly records: Kept;
  }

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

  async function openBatch(
    writer: Writer,
    editionId: string,
    description?: string,
  ): Promise<{ ok: true; batchId: string } | WriteRefusal> {
    if (editions.find(editionId) === undefined) return { ok: false, reason: 'not-found' };
    return db.transaction(async (tx) => {
      if ((await holdContentVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' } as const;
      }
      const [batch] = await tx
        .insert(contentBatches)
        .values({
          editionId,
          changedBy: authorOf(writer),
          createdAt: clock.now(),
          // An Агент's writes wait for the owner (ADR 0220).
          held: writer.kind === 'agent',
          description: description ?? null,
        })
        .returning({ id: contentBatches.id });
      if (batch === undefined) throw new Error('the batch was not written');
      return { ok: true, batchId: batch.id } as const;
    });
  }

  const authorOf = (writer: Writer): ContentAuthor =>
    writer.kind === 'agent' ? `agent:${writer.name}` : `admin:${writer.email}`;

  /**
   * The batch if it is the writer's own, of the Edition, and still open: a
   * batch an Адмін reviewed, rolled back, published or rejected takes no more writes.
   */
  async function ownBatch(tx: Tx, writer: Writer, editionId: string, batchId: string) {
    const [batch] = await tx
      .select({ id: contentBatches.id, held: contentBatches.held })
      .from(contentBatches)
      .where(
        and(
          eq(contentBatches.id, batchId),
          eq(contentBatches.editionId, editionId),
          eq(contentBatches.changedBy, authorOf(writer)),
          isNull(contentBatches.reviewedAt),
        ),
      );
    return batch;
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

  /** The batch's Drafts still held, in its order. */
  async function heldDrafts(tx: Tx, batchId: string) {
    return tx
      .select()
      .from(contentDrafts)
      .where(and(eq(contentDrafts.batchId, batchId), isNull(contentDrafts.outcome)))
      .orderBy(asc(contentDrafts.position));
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

  /**
   * Keeps a checked write as the batch's Draft of its record (ADR 0220): one
   * per record, a later write replacing it in its place in the batch's order.
   */
  async function holdDraft(
    tx: Tx,
    {
      edition,
      editionId,
      batchId,
      kind,
      change,
      contentVersion,
      changedBy,
    }: {
      edition: Edition;
      editionId: string;
      batchId: string;
      kind: RecordKind;
      change: ContentWrite;
      contentVersion: number;
      changedBy: ContentAuthor;
    },
  ): Promise<Held> {
    const now = clock.now();
    const drafts = await heldDrafts(tx, batchId);
    const draft =
      change.op === 'create'
        ? undefined
        : drafts.find((found) => found.kind === kind && found.id === change.id);
    let live: StoredRecord | undefined;
    let current: StoredRecord | undefined;
    if (change.op !== 'create') {
      [live] = await readersOf(tx, editionId, change.id)[kind]();
      if (draft?.op === 'create') {
        // A record the batch creates is edited from the version it will publish at.
        if (change.recordVersion !== 1) throw new Refused(staleAt(1));
        current = { id: draft.id, fields: draft.fields, recordVersion: 0 };
      } else {
        if (live === undefined) throw new Refused({ ok: false, reason: 'not-found' });
        if (live.recordVersion !== change.recordVersion)
          throw new Refused(staleAt(live.recordVersion));
        current = draft === undefined ? live : { ...live, fields: draft.fields };
      }
    }
    const records = withDrafts(await recordsAt(tx, editionId, contentVersion), drafts);
    const prepared = await prepare(tx, { edition, editionId, kind, change, current, records, now });
    const recordVersion = (live?.recordVersion ?? 0) + 1;
    await trySave(tx, prepared, {
      editionId,
      recordVersion,
      contentVersion: contentVersion + 1,
      changedBy,
      changedAt: now,
      batchId,
    });
    const fields = { ...prepared.record.entry };
    if (draft === undefined) {
      await tx.insert(contentDrafts).values({
        batchId,
        kind,
        id: prepared.id,
        position: drafts.length === 0 ? 0 : Math.max(...drafts.map((d) => d.position)) + 1,
        op: change.op,
        fields,
        baseVersion: live?.recordVersion ?? null,
        changedAt: now,
      });
    } else {
      await tx
        .update(contentDrafts)
        .set({ op: draft.op === 'create' ? 'create' : change.op, fields, changedAt: now })
        .where(draftKey(batchId, kind, draft.id));
    }
    return { id: prepared.id, recordVersion, contentVersion, batchId };
  }

  /**
   * Checks one write by the content rules in one transaction: an Admin
   * user's is published as the next content version with its Action log row,
   * an Агент's is held as a Draft of its batch (ADR 0220). A refusal writes nothing.
   */
  async function write(
    writer: Writer,
    {
      editionId,
      kind,
      batchId,
      reason,
      change,
    }: {
      editionId: string;
      kind: RecordKind;
      batchId: string;
      reason?: string | undefined;
      change: ContentWrite;
    },
  ): Promise<WriteResult> {
    const edition = editions.find(editionId);
    if (edition === undefined) return { ok: false, reason: 'not-found' };
    try {
      const result = await db.transaction(
        async (tx): Promise<WriteRefusal | Published | { ok: true; held: Held }> => {
          const contentVersion = await holdContentVersion(tx, editionId);
          if (contentVersion === undefined) return { ok: false, reason: 'not-imported' };
          const batch = await ownBatch(tx, writer, editionId, batchId);
          if (batch === undefined) return { ok: false, reason: 'not-found' };
          if (batch.held) {
            const held = await holdDraft(tx, {
              edition,
              editionId,
              batchId,
              kind,
              change,
              contentVersion,
              changedBy: authorOf(writer),
            });
            return { ok: true, held };
          }
          const now = clock.now();
          const records = await recordsAt(tx, editionId, contentVersion);
          let current: StoredRecord | undefined;
          if (change.op !== 'create') {
            [current] = await readersOf(tx, editionId, change.id)[kind]();
            if (current === undefined) return { ok: false, reason: 'not-found' };
            if (current.recordVersion !== change.recordVersion) {
              return staleAt(current.recordVersion);
            }
          }
          const prepared = await prepare(tx, {
            edition,
            editionId,
            kind,
            change,
            current,
            records,
            now,
          });
          const recordVersion = (current?.recordVersion ?? 0) + 1;
          const published = contentVersion + 1;
          const saved = await save(tx, prepared, {
            editionId,
            recordVersion,
            contentVersion: published,
            changedBy: authorOf(writer),
            changedAt: now,
            batchId,
          });
          await publishContentVersion(tx, editionId, published, now);
          await tx.insert(actionLog).values({
            who: whoOf(writer),
            at: now,
            ...writeLogged(kind, change.op, current, {
              recordVersion,
              fields: prepared.record.entry,
            }),
            reason: reason ?? null,
            editionId,
            batchId,
          });
          return {
            ok: true,
            written: {
              status: 'published',
              id: prepared.id,
              recordVersion,
              contentVersion: published,
              batchId,
              ...(kind === 'word' ? { needsNewRecording: saved.needsNewRecording } : {}),
            },
            records: withSaved(records, prepared.record, recordVersion),
          };
        },
      );
      if (!result.ok) return result;
      if ('held' in result) {
        return { ok: true, written: { status: 'held', ...result.held } };
      }
      // Kept once committed: a version rolled back is never kept as published.
      kept.set(editionId, {
        contentVersion: result.written.contentVersion,
        records: result.records,
      });
      return { ok: true, written: result.written };
    } catch (error) {
      if (error instanceof Refused) return error.refusal;
      throw error;
    }
  }

  /** The open held batch by id, locked, with its Edition's content version held. */
  async function openHeldBatch(tx: Tx, batchId: string) {
    const [found] = await tx
      .select({ editionId: contentBatches.editionId })
      .from(contentBatches)
      .where(eq(contentBatches.id, batchId));
    if (found === undefined) return undefined;
    // The Edition lock first, then the row, in a write's order.
    const contentVersion = await holdContentVersion(tx, found.editionId);
    if (contentVersion === undefined) return undefined;
    const [batch] = await tx
      .select()
      .from(contentBatches)
      .where(
        and(
          eq(contentBatches.id, batchId),
          eq(contentBatches.held, true),
          isNull(contentBatches.reviewedAt),
        ),
      )
      .for('update');
    const edition = editions.find(found.editionId);
    if (batch === undefined || edition === undefined) return undefined;
    return { batch, edition, contentVersion };
  }

  /**
   * Publishes the ticked Drafts of a held batch, in its order, each through
   * the ordinary save, as one content version (ADR 0220). A Draft whose
   * record changed since it was written, or which the checks now refuse, is
   * skipped; the unticked ones return to the Агент, and the batch closes.
   */
  async function publishBatch(
    email: string,
    batchId: string,
    ticked: readonly { readonly kind: RecordKind; readonly id: string }[],
    reason: string,
  ) {
    const chosen = new Set(ticked.map(({ kind, id }) => `${kind} ${id}`));
    const result = await db.transaction(async (tx) => {
      const opened = await openHeldBatch(tx, batchId);
      if (opened === undefined) return { ok: false } as const;
      const { batch, edition, contentVersion } = opened;
      const { editionId } = batch;
      const now = clock.now();
      const published = contentVersion + 1;
      const agent = { kind: 'agent' as const, name: batch.changedBy.replace(/^agent:/, '') };
      let records = await recordsAt(tx, editionId, contentVersion);
      const outcome = {
        published: [] as string[],
        skipped: [] as string[],
        returned: [] as string[],
      };
      for (const draft of await heldDrafts(tx, batchId)) {
        const { kind, id } = draft;
        if (!chosen.has(`${kind} ${id}`)) {
          outcome.returned.push(id);
          continue;
        }
        try {
          records = await tx.transaction(async (savepoint) => {
            const [live] = await readersOf(savepoint, editionId, id)[kind]();
            const stale =
              draft.op === 'create'
                ? live !== undefined
                : live?.recordVersion !== draft.baseVersion;
            if (stale) throw new Refused(staleAt(live?.recordVersion ?? 0));
            const change = changeOf(draft);
            const prepared = await prepare(savepoint, {
              edition,
              editionId,
              kind,
              change,
              current: live,
              records,
              id,
              now,
            });
            const recordVersion = (live?.recordVersion ?? 0) + 1;
            await save(savepoint, prepared, {
              editionId,
              recordVersion,
              contentVersion: published,
              changedBy: batch.changedBy,
              changedAt: now,
              batchId,
            });
            await savepoint.insert(actionLog).values({
              who: agent,
              at: now,
              ...writeLogged(kind, draft.op, live, {
                recordVersion,
                fields: prepared.record.entry,
              }),
              reason,
              editionId,
              batchId,
            });
            return withSaved(records, prepared.record, recordVersion);
          });
          outcome.published.push(id);
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          outcome.skipped.push(id);
        }
      }
      const changed = outcome.published.length > 0;
      if (changed) await publishContentVersion(tx, editionId, published, now);
      await closeBatch(tx, batchId, now, outcome);
      await tx.insert(actionLog).values({
        who: { kind: 'admin-user', email },
        at: now,
        what: 'content.batch.publish',
        before: { batchId },
        after: outcome,
        reason,
        editionId,
        batchId,
      });
      return {
        ok: true,
        editionId,
        records,
        contentVersion: changed ? published : contentVersion,
        ...outcome,
      } as const;
    });
    if (!result.ok) return result;
    const { editionId, records, ...answer } = result;
    // Kept once committed: a version rolled back is never kept as published.
    kept.set(editionId, { contentVersion: answer.contentVersion, records });
    return answer;
  }

  /** Marks what became of a batch's Drafts and closes it. */
  async function closeBatch(
    tx: Tx,
    batchId: string,
    now: Date,
    outcome: Readonly<Record<'published' | 'skipped' | 'returned', readonly string[]>>,
  ) {
    for (const kept of DRAFT_OUTCOMES) {
      const ids = outcome[kept];
      if (ids.length === 0) continue;
      await tx
        .update(contentDrafts)
        .set({ outcome: kept })
        .where(
          and(
            eq(contentDrafts.batchId, batchId),
            isNull(contentDrafts.outcome),
            inArray(contentDrafts.id, [...ids]),
          ),
        );
    }
    await tx.update(contentBatches).set({ reviewedAt: now }).where(eq(contentBatches.id, batchId));
  }

  /** Returns every Draft of a held batch to the Агент and closes it. */
  async function rejectBatch(email: string, batchId: string, reason: string) {
    return db.transaction(async (tx) => {
      const opened = await openHeldBatch(tx, batchId);
      if (opened === undefined) return { ok: false } as const;
      const now = clock.now();
      const returned = (await heldDrafts(tx, batchId)).map(({ id }) => id);
      await closeBatch(tx, batchId, now, { published: [], skipped: [], returned });
      await tx.insert(actionLog).values({
        who: { kind: 'admin-user', email },
        at: now,
        what: 'content.batch.reject',
        before: { batchId },
        after: { returned },
        reason,
        editionId: opened.batch.editionId,
        batchId,
      });
      return { ok: true, returned } as const;
    });
  }

  /**
   * Replaces the fields of a held batch's Draft, checked as a write against
   * the live content with the batch's other Drafts; it stays unpublished.
   */
  async function editDraft(
    email: string,
    batchId: string,
    kind: RecordKind,
    id: string,
    fields: Readonly<Record<string, unknown>>,
  ): Promise<{ ok: true } | WriteRefusal> {
    try {
      return await db.transaction(async (tx): Promise<{ ok: true } | WriteRefusal> => {
        const opened = await openHeldBatch(tx, batchId);
        if (opened === undefined) return { ok: false, reason: 'not-found' };
        const { batch, edition, contentVersion } = opened;
        const { editionId } = batch;
        const drafts = await heldDrafts(tx, batchId);
        const draft = drafts.find((found) => found.kind === kind && found.id === id);
        if (draft === undefined) return { ok: false, reason: 'not-found' };
        const now = clock.now();
        const [live] = await readersOf(tx, editionId, id)[kind]();
        const records = withDrafts(await recordsAt(tx, editionId, contentVersion), drafts, {
          kind,
          id,
        });
        const change = changeOf({ ...draft, fields: { ...fields } });
        const prepared = await prepare(tx, {
          edition,
          editionId,
          kind,
          change,
          current: live,
          records,
          id,
          now,
        });
        await trySave(tx, prepared, {
          editionId,
          recordVersion: (live?.recordVersion ?? 0) + 1,
          contentVersion: contentVersion + 1,
          changedBy: batch.changedBy,
          changedAt: now,
          batchId,
        });
        await tx
          .update(contentDrafts)
          .set({ fields: { ...prepared.record.entry }, changedAt: now })
          .where(draftKey(batchId, kind, id));
        await tx.insert(actionLog).values({
          who: { kind: 'admin-user', email },
          at: now,
          what: 'content.draft.edit',
          before: toJson({ batchId, kind, id, fields: draft.fields }),
          after: toJson({ batchId, kind, id, fields: prepared.record.entry }),
          reason: null,
          editionId,
          batchId,
        });
        return { ok: true };
      });
    } catch (error) {
      if (error instanceof Refused) return error.refusal;
      throw error;
    }
  }

  /** Flags a record for the Content queue: an Action log row, no change of the content. */
  async function flag(
    writer: Writer,
    {
      editionId,
      kind,
      id,
      batchId,
      reason,
    }: {
      editionId: string;
      kind: Exclude<RecordKind, 'crosswordDay'>;
      id: string;
      batchId: string;
      reason: string;
    },
  ): Promise<{ ok: true } | WriteRefusal> {
    if (editions.find(editionId) === undefined) return { ok: false, reason: 'not-found' };
    return db.transaction(async (tx): Promise<{ ok: true } | WriteRefusal> => {
      if ((await holdContentVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' };
      }
      if (!(await ownBatch(tx, writer, editionId, batchId))) {
        return { ok: false, reason: 'not-found' };
      }
      const [current] = (await recordsOf(tx, editionId, id))[kind];
      if (current === undefined) return { ok: false, reason: 'not-found' };
      await tx.insert(actionLog).values({
        who: whoOf(writer),
        at: clock.now(),
        what: `content.${kind}.flag`,
        before: null,
        after: { id },
        reason,
        editionId,
        batchId,
      });
      return { ok: true };
    });
  }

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
    openBatch,
    write,
    publishBatch,
    rejectBatch,
    editDraft,
    flag,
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
