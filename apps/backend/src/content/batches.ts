import { parseRecord, recordFileOf, type RecordKind } from '@slovo/content-rules';
import {
  ALERT_THRESHOLD_DEFAULTS,
  type Actor,
  type Clock,
  type Edition,
  type EditionRegistry,
} from '@slovo/server-core';
import { and, asc, eq, inArray, isNull, like, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import {
  actionLog,
  contentBatches,
  contentDrafts,
  type ContentAuthor,
  type DraftOutcome,
} from '../database/schema';
import {
  holdContentVersion,
  logged,
  loggedWrite,
  publishContentVersion,
  saveRecord,
  TABLES,
  toJson,
  type WriteOp,
} from './content-records';
import {
  labelOf,
  lineOf,
  Refused,
  staleAt,
  type ContentWrite,
  type StoredRecord,
  type Writer,
  type WriteRefusal,
  type WriteResult,
} from './content-writes';

type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];
type LoggedFields = Readonly<Record<string, unknown>>;
/** A Draft of a held Batch, as its row keeps it. */
export type Draft = typeof contentDrafts.$inferSelect;

/**
 * The record write path a Batch writes through (ADR 0090), in a transaction
 * that holds the Edition's content version.
 */
export interface RecordWrites {
  /** The live record of the kind by its id. */
  live(tx: Tx, editionId: string, kind: RecordKind, id: string): Promise<StoredRecord | undefined>;
  /**
   * Checks a write as its save would, against the content at `contentVersion`
   * with the `drafts` applied, and writes nothing but a new record's id. A
   * refusal is thrown as `Refused`.
   */
  check(
    tx: Tx,
    write: {
      readonly edition: Edition;
      readonly editionId: string;
      readonly kind: RecordKind;
      readonly change: ContentWrite;
      readonly current: StoredRecord | undefined;
      readonly id?: string | undefined;
      readonly recordVersion: number;
      readonly contentVersion: number;
      readonly drafts: readonly Draft[];
      readonly changedBy: ContentAuthor;
      readonly batchId: string;
      readonly now: Date;
    },
  ): Promise<{ readonly id: string; readonly fields: Record<string, unknown> }>;
  /** Saves writes as the Edition's next content version. */
  publication(
    tx: Tx,
    at: {
      readonly edition: Edition;
      readonly editionId: string;
      readonly contentVersion: number;
      readonly now: Date;
    },
  ): Promise<Publication>;
}

/** The writes of one content version, saved one by one. */
export interface Publication {
  /** Saves one write with its Action log row; a refusal is thrown as `Refused` and saves nothing. */
  save(write: {
    readonly kind: RecordKind;
    readonly change: ContentWrite;
    readonly current: StoredRecord | undefined;
    readonly id?: string | undefined;
    readonly op: WriteOp;
    readonly changedBy: ContentAuthor;
    readonly batchId: string;
    readonly who: Actor;
    readonly reason: string | null;
  }): Promise<{
    readonly id: string;
    readonly recordVersion: number;
    readonly needsNewRecording: boolean;
  }>;
  /**
   * Publishes the content version when a write was saved; `keep` once the
   * transaction commits keeps the Edition's records at it.
   */
  end(): Promise<{ readonly contentVersion: number; readonly keep: () => void }>;
}

/** What a write held as a Draft answers: the version it will publish at, the content version it left. */
export interface Held {
  readonly id: string;
  readonly recordVersion: number;
  readonly contentVersion: number;
  readonly batchId: string;
}

const DRAFT_OUTCOMES = ['published', 'skipped', 'returned'] as const satisfies DraftOutcome[];
type Outcome = Readonly<Record<(typeof DRAFT_OUTCOMES)[number], readonly string[]>>;

/** A Batch takes writes until it ends: published, rejected, reviewed or rolled back. */
const open = isNull(contentBatches.reviewedAt);
/** The Batches in the Content queue: an Агент's, still open (ADR 0090, 0220). */
const queued = and(like(contentBatches.changedBy, 'agent:%'), open);

const authorOf = (writer: Writer): ContentAuthor =>
  writer.kind === 'agent' ? `agent:${writer.name}` : `admin:${writer.email}`;

/** The Action log's name for the writer. */
const whoOf = (writer: Writer): Actor =>
  writer.kind === 'agent'
    ? { kind: 'agent', name: writer.name }
    : { kind: 'admin-user', email: writer.email };

const adminActor = (email: string): Actor => ({ kind: 'admin-user', email });

/** A Batch's Draft of a record. */
const draftKey = (batchId: string, kind: RecordKind, id: string) =>
  and(eq(contentDrafts.batchId, batchId), eq(contentDrafts.kind, kind), eq(contentDrafts.id, id));

/**
 * The write a Draft publishes: a new record, or its fields replacing the
 * record's from the version the Draft was written from. A retire's fields
 * hold `retired` and the Word that replaces it already.
 */
function draftChange(draft: {
  readonly op: 'create' | 'edit' | 'retire';
  readonly id: string;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly baseVersion: number | null;
}): ContentWrite {
  return draft.op === 'create'
    ? { op: 'create', fields: draft.fields }
    : { op: 'edit', id: draft.id, recordVersion: draft.baseVersion ?? 1, fields: draft.fields };
}

/** Makes a Batch: the one insert of its row, for a write, an import or a rollback. */
export async function newBatch(
  tx: Pick<Database['db'], 'insert'>,
  values: typeof contentBatches.$inferInsert,
): Promise<string> {
  const [batch] = await tx
    .insert(contentBatches)
    .values(values)
    .returning({ id: contentBatches.id });
  if (batch === undefined) throw new Error('the batch was not written');
  return batch.id;
}

/** The kinds the Drafts are of, each once. */
function kindsOf(drafts: readonly { readonly kind: RecordKind }[]) {
  return [...new Set(drafts.map(({ kind }) => kind))];
}

/**
 * The open Batches of the Content queue, oldest first, with their counts:
 * the one read of the queue that needs no write path, for the alert's cron.
 */
export function batchList({ db }: Database) {
  /**
   * By batch, the records each wrote and those of them its first write of
   * created, counted in the database: the list of batches and the alert read
   * two numbers a batch, not the fields its writes logged.
   */
  async function countsOf(batchIds: readonly string[]) {
    if (batchIds.length === 0) return new Map<string, { records: number; added: number }>();
    const { kind, id } = logged;
    const firsts = db
      .selectDistinctOn([actionLog.batchId, kind, id], {
        batchId: actionLog.batchId,
        op: logged.op.as('op'),
      })
      .from(actionLog)
      .where(and(inArray(actionLog.batchId, [...batchIds]), logged.isWrite))
      .orderBy(actionLog.batchId, kind, id, asc(actionLog.id))
      .as('firsts');
    const rows = await db
      .select({
        batchId: firsts.batchId,
        records: sql<number>`count(*)::int`,
        added: sql<number>`(count(*) filter (where ${firsts.op} = 'create'))::int`,
      })
      .from(firsts)
      .groupBy(firsts.batchId);
    return new Map(
      rows.flatMap(({ batchId, records, added }) =>
        batchId === null ? [] : [[batchId, { records, added }] as const],
      ),
    );
  }

  /** By held batch, its Drafts still held and those of them that create a record. */
  async function draftCountsOf(batchIds: readonly string[]) {
    if (batchIds.length === 0) return new Map<string, { records: number; added: number }>();
    const rows = await db
      .select({
        batchId: contentDrafts.batchId,
        records: sql<number>`count(*)::int`,
        added: sql<number>`(count(*) filter (where ${contentDrafts.op} = 'create'))::int`,
      })
      .from(contentDrafts)
      .where(and(inArray(contentDrafts.batchId, [...batchIds]), isNull(contentDrafts.outcome)))
      .groupBy(contentDrafts.batchId);
    return new Map(rows.map(({ batchId, records, added }) => [batchId, { records, added }]));
  }

  /**
   * The open batches, oldest first, with the records each added and changed:
   * a held batch's Drafts (ADR 0220), a batch published before it by its
   * Action log rows. One whose records exceed `limit` is over the alert limit.
   */
  async function batches(editionId?: string, limit = ALERT_THRESHOLD_DEFAULTS.batchRecords) {
    const open = await db
      .select()
      .from(contentBatches)
      .where(
        editionId === undefined ? queued : and(queued, eq(contentBatches.editionId, editionId)),
      )
      .orderBy(asc(contentBatches.createdAt));
    const drafts = await draftCountsOf(open.filter(({ held }) => held).map(({ id }) => id));
    const counts = await countsOf(open.filter(({ held }) => !held).map(({ id }) => id));
    return open.map((batch) => {
      const { records, added } = (batch.held ? drafts : counts).get(batch.id) ?? {
        records: 0,
        added: 0,
      };
      return {
        id: batch.id,
        editionId: batch.editionId,
        author: batch.changedBy.replace(/^agent:/, ''),
        createdAt: batch.createdAt.toISOString(),
        state: batch.held ? ('held' as const) : ('published-unreviewed' as const),
        description: batch.description,
        added,
        changed: records - added,
        overLimit: records > limit,
      };
    });
  }
  return batches;
}

/**
 * The Batch (ADR 0090, 0220): who may write to it, whether its writes are
 * held as Drafts or published at once, the one lock order (the Edition's
 * content version, then the Batch row), and every way it ends (published,
 * rejected, reviewed, rolled back), each with its Action log row.
 */
export function createBatches({
  database,
  clock,
  editions,
  writes,
}: {
  database: Database;
  clock: Clock;
  editions: EditionRegistry;
  writes: RecordWrites;
}) {
  const { db } = database;

  /** Opens a Batch for the writer: an Агент's writes wait for the owner (ADR 0220). */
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
      const batchId = await newBatch(tx, {
        editionId,
        changedBy: authorOf(writer),
        createdAt: clock.now(),
        held: writer.kind === 'agent',
        description: description ?? null,
      });
      return { ok: true, batchId } as const;
    });
  }

  /**
   * The writer's own open Batch of the Edition, with the Edition's content
   * version held: a Batch that ended takes no more writes.
   */
  async function ownBatch(tx: Tx, writer: Writer, editionId: string, batchId: string) {
    const contentVersion = await holdContentVersion(tx, editionId);
    if (contentVersion === undefined) return { ok: false, reason: 'not-imported' } as const;
    const [batch] = await tx
      .select({ held: contentBatches.held })
      .from(contentBatches)
      .where(
        and(
          eq(contentBatches.id, batchId),
          eq(contentBatches.editionId, editionId),
          eq(contentBatches.changedBy, authorOf(writer)),
          open,
        ),
      );
    if (batch === undefined) return { ok: false, reason: 'not-found' } as const;
    return { ok: true, held: batch.held, contentVersion } as const;
  }

  /**
   * The Content queue's open Batch by id, locked: the Edition's content
   * version first, then the row, in a write's order. A held Batch is
   * published or rejected; one published before ADR 0220 is reviewed or rolled back.
   */
  async function lockedBatch(tx: Tx, batchId: string, held: boolean) {
    const [found] = await tx
      .select({ editionId: contentBatches.editionId })
      .from(contentBatches)
      .where(eq(contentBatches.id, batchId));
    if (found === undefined) return undefined;
    const contentVersion = await holdContentVersion(tx, found.editionId);
    if (contentVersion === undefined) return undefined;
    const [batch] = await tx
      .select()
      .from(contentBatches)
      .where(and(eq(contentBatches.id, batchId), eq(contentBatches.held, held), queued))
      .for('update');
    return batch === undefined ? undefined : { batch, contentVersion };
  }

  /** Ends a Batch: what became of its Drafts, if it held any. */
  async function endBatch(tx: Tx, batchId: string, now: Date, outcome?: Outcome) {
    for (const kept of outcome === undefined ? [] : DRAFT_OUTCOMES) {
      const ids = outcome?.[kept] ?? [];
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

  /** The Batch's Drafts still held, in its order. */
  async function heldDrafts(tx: Tx, batchId: string) {
    return tx
      .select()
      .from(contentDrafts)
      .where(and(eq(contentDrafts.batchId, batchId), isNull(contentDrafts.outcome)))
      .orderBy(asc(contentDrafts.position));
  }

  /**
   * Keeps a checked write as the Batch's Draft of its record (ADR 0220): one
   * per record, a later write replacing it in its place in the Batch's order.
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
      live = await writes.live(tx, editionId, kind, change.id);
      if (draft?.op === 'create') {
        // A record the Batch creates is edited from the version it will publish at.
        if (change.recordVersion !== 1) throw new Refused(staleAt(1));
        current = { id: draft.id, fields: draft.fields, recordVersion: 0 };
      } else {
        if (live === undefined) throw new Refused({ ok: false, reason: 'not-found' });
        if (live.recordVersion !== change.recordVersion)
          throw new Refused(staleAt(live.recordVersion));
        current = draft === undefined ? live : { ...live, fields: draft.fields };
      }
    }
    const recordVersion = (live?.recordVersion ?? 0) + 1;
    const checked = await writes.check(tx, {
      edition,
      editionId,
      kind,
      change,
      current,
      recordVersion,
      contentVersion,
      drafts,
      changedBy,
      batchId,
      now,
    });
    if (draft === undefined) {
      await tx.insert(contentDrafts).values({
        batchId,
        kind,
        id: checked.id,
        position: drafts.length === 0 ? 0 : Math.max(...drafts.map((d) => d.position)) + 1,
        op: change.op,
        fields: checked.fields,
        baseVersion: live?.recordVersion ?? null,
        changedAt: now,
      });
    } else {
      await tx
        .update(contentDrafts)
        .set({
          op: draft.op === 'create' ? 'create' : change.op,
          fields: checked.fields,
          changedAt: now,
        })
        .where(draftKey(batchId, kind, draft.id));
    }
    return { id: checked.id, recordVersion, contentVersion, batchId };
  }

  /**
   * Checks one write into the writer's open Batch by the content rules in one
   * transaction: an Admin user's is published as the next content version
   * with its Action log row, an Агент's is held as a Draft of its Batch (ADR
   * 0220). A refusal writes nothing.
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
      const result = await db.transaction(async (tx) => {
        const batch = await ownBatch(tx, writer, editionId, batchId);
        if (!batch.ok) return batch;
        const { contentVersion } = batch;
        const changedBy = authorOf(writer);
        if (batch.held) {
          const held = await holdDraft(tx, {
            edition,
            editionId,
            batchId,
            kind,
            change,
            contentVersion,
            changedBy,
          });
          return { ok: true, written: { status: 'held', ...held }, keep: undefined } as const;
        }
        let current: StoredRecord | undefined;
        if (change.op !== 'create') {
          current = await writes.live(tx, editionId, kind, change.id);
          if (current === undefined) return { ok: false, reason: 'not-found' } as const;
          if (current.recordVersion !== change.recordVersion) return staleAt(current.recordVersion);
        }
        const now = clock.now();
        const publication = await writes.publication(tx, {
          edition,
          editionId,
          contentVersion,
          now,
        });
        const saved = await publication.save({
          kind,
          change,
          current,
          op: change.op,
          changedBy,
          batchId,
          who: whoOf(writer),
          reason: reason ?? null,
        });
        const published = await publication.end();
        return {
          ok: true,
          written: {
            status: 'published',
            id: saved.id,
            recordVersion: saved.recordVersion,
            contentVersion: published.contentVersion,
            batchId,
            ...(kind === 'word' ? { needsNewRecording: saved.needsNewRecording } : {}),
          },
          keep: published.keep,
        } as const;
      });
      if (!result.ok) return result;
      result.keep?.();
      return { ok: true, written: result.written };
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
      const batch = await ownBatch(tx, writer, editionId, batchId);
      if (!batch.ok) return batch;
      if ((await writes.live(tx, editionId, kind, id)) === undefined) {
        return { ok: false, reason: 'not-found' };
      }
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

  /**
   * Publishes the ticked Drafts of a held Batch, in its order, each through
   * the ordinary save, as one content version (ADR 0220). A Draft whose
   * record changed since it was written, or which the checks now refuse, is
   * skipped; the unticked ones return to the Агент, and the Batch ends.
   */
  async function publishBatch(
    email: string,
    batchId: string,
    ticked: readonly { readonly kind: RecordKind; readonly id: string }[],
    reason: string,
  ) {
    const chosen = new Set(ticked.map(({ kind, id }) => `${kind} ${id}`));
    const result = await db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, true);
      const edition = editions.find(locked?.batch.editionId ?? '');
      if (locked === undefined || edition === undefined) return { ok: false } as const;
      const { batch, contentVersion } = locked;
      const { editionId } = batch;
      const now = clock.now();
      const agent: Actor = { kind: 'agent', name: batch.changedBy.replace(/^agent:/, '') };
      const publication = await writes.publication(tx, { edition, editionId, contentVersion, now });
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
          const live = await writes.live(tx, editionId, kind, id);
          const stale =
            draft.op === 'create' ? live !== undefined : live?.recordVersion !== draft.baseVersion;
          if (stale) throw new Refused(staleAt(live?.recordVersion ?? 0));
          await publication.save({
            kind,
            change: draftChange(draft),
            current: live,
            id,
            op: draft.op,
            changedBy: batch.changedBy,
            batchId,
            who: agent,
            reason,
          });
          outcome.published.push(id);
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          outcome.skipped.push(id);
        }
      }
      const published = await publication.end();
      await endBatch(tx, batchId, now, outcome);
      await tx.insert(actionLog).values({
        who: adminActor(email),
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
        keep: published.keep,
        answer: { ok: true, contentVersion: published.contentVersion, ...outcome } as const,
      } as const;
    });
    if (!result.ok) return result;
    result.keep();
    return result.answer;
  }

  /** Returns every Draft of a held Batch to the Агент and ends it. */
  async function rejectBatch(email: string, batchId: string, reason: string) {
    return db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, true);
      if (locked === undefined || editions.find(locked.batch.editionId) === undefined) {
        return { ok: false } as const;
      }
      const now = clock.now();
      const returned = (await heldDrafts(tx, batchId)).map(({ id }) => id);
      await endBatch(tx, batchId, now, { published: [], skipped: [], returned });
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: now,
        what: 'content.batch.reject',
        before: { batchId },
        after: { returned },
        reason,
        editionId: locked.batch.editionId,
        batchId,
      });
      return { ok: true, returned } as const;
    });
  }

  /**
   * Replaces the fields of a held Batch's Draft, checked as a write against
   * the live content with the Batch's other Drafts; it stays unpublished.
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
        const locked = await lockedBatch(tx, batchId, true);
        const edition = editions.find(locked?.batch.editionId ?? '');
        if (locked === undefined || edition === undefined)
          return { ok: false, reason: 'not-found' };
        const { batch, contentVersion } = locked;
        const { editionId } = batch;
        const drafts = await heldDrafts(tx, batchId);
        const draft = drafts.find((found) => found.kind === kind && found.id === id);
        if (draft === undefined) return { ok: false, reason: 'not-found' };
        const now = clock.now();
        const live = await writes.live(tx, editionId, kind, id);
        const checked = await writes.check(tx, {
          edition,
          editionId,
          kind,
          change: draftChange({ ...draft, fields: { ...fields } }),
          current: live,
          id,
          recordVersion: (live?.recordVersion ?? 0) + 1,
          contentVersion,
          drafts: drafts.filter((other) => other !== draft),
          changedBy: batch.changedBy,
          batchId,
          now,
        });
        await tx
          .update(contentDrafts)
          .set({ fields: checked.fields, changedAt: now })
          .where(draftKey(batchId, kind, id));
        await tx.insert(actionLog).values({
          who: adminActor(email),
          at: now,
          what: 'content.draft.edit',
          before: toJson({ batchId, kind, id, fields: draft.fields }),
          after: toJson({ batchId, kind, id, fields: checked.fields }),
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

  /** Marks a Batch published before ADR 0220 reviewed: it leaves the queue. */
  async function review(email: string, batchId: string, reason: string) {
    return db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, false);
      if (locked === undefined) return { ok: false } as const;
      const now = clock.now();
      await endBatch(tx, batchId, now);
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: now,
        what: 'content.batch.review',
        before: null,
        after: null,
        reason,
        editionId: locked.batch.editionId,
        batchId,
      });
      return { ok: true } as const;
    });
  }

  /**
   * Each record the batch wrote, by kind and id, with the batch's first write
   * of it and the record as it was before that write.
   */
  async function writesOf(tx: Tx, batchId: string) {
    const rows = await tx
      .select({ what: actionLog.what, before: actionLog.before, after: actionLog.after })
      .from(actionLog)
      .where(and(eq(actionLog.batchId, batchId), logged.isWrite))
      .orderBy(asc(actionLog.id));
    const first = new Map<string, NonNullable<ReturnType<typeof loggedWrite>>>();
    for (const row of rows) {
      const write = loggedWrite(row);
      if (write === undefined) continue;
      const key = `${write.kind} ${write.id}`;
      if (!first.has(key)) first.set(key, write);
    }
    return [...first.values()];
  }

  /**
   * Rolls an open batch back as one publish of its own batch, reviewed at once:
   * a record it created is retired, one it changed gets its fields from before
   * the batch, and one changed after it is skipped.
   */
  async function rollback(email: string, batchId: string, reason: string) {
    return db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, false);
      if (locked === undefined) return { ok: false } as const;
      const { contentVersion } = locked;
      const { editionId } = locked.batch;
      const now = clock.now();
      const changedBy = `admin:${email}` as const;
      const own = await newBatch(tx, { editionId, changedBy, createdAt: now, reviewedAt: now });
      const published = contentVersion + 1;
      const retired: string[] = [];
      const restored: string[] = [];
      const skipped: string[] = [];
      for (const write of await writesOf(tx, batchId)) {
        const table = TABLES[write.kind];
        const [current] = await tx
          .select({
            fields: table.fields,
            recordVersion: table.recordVersion,
            batchId: table.batchId,
          })
          .from(table)
          .where(and(eq(table.editionId, editionId), eq(table.id, write.id)));
        if (current === undefined) throw new Error(`no record ${write.id} of the batch`);
        if (current.batchId !== batchId) {
          skipped.push(write.id);
          continue;
        }
        const parsed = parseRecord(
          write.kind,
          recordFileOf(write.kind, write.id),
          write.op === 'create' ? { ...current.fields, retired: true } : write.fieldsBefore(),
        );
        if (!parsed.ok) throw new Error(`the record ${write.id} before the batch does not parse`);
        await saveRecord(
          tx,
          parsed.record,
          {
            editionId,
            recordVersion: current.recordVersion + 1,
            contentVersion: published,
            changedBy,
            changedAt: now,
            batchId: own,
          },
          'restored',
        );
        (write.op === 'create' ? retired : restored).push(write.id);
      }
      const changed = retired.length + restored.length > 0;
      if (changed) {
        await publishContentVersion(tx, editionId, published, now);
      }
      await endBatch(tx, batchId, now);
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: now,
        what: 'content.batch.rollback',
        before: { batchId },
        after: { retired, restored, skipped },
        reason,
        editionId,
        batchId: own,
      });
      return {
        ok: true,
        contentVersion: changed ? published : contentVersion,
        retired,
        restored,
        skipped,
      } as const;
    });
  }

  /** What the batch did to a record: by its first write's op and its fields after the batch. */
  const changeOf = (created: boolean, last: WriteOp, fields: LoggedFields) =>
    created
      ? ('added' as const)
      : last === 'retire' || fields['retired'] === true
        ? ('retired' as const)
        : ('changed' as const);

  /**
   * A held batch's Drafts in its order, kept once it closes, each beside its
   * record's live fields; none for a record the batch creates.
   */
  async function draftRecords(editionId: string, batchId: string) {
    const drafts = await db
      .select()
      .from(contentDrafts)
      .where(eq(contentDrafts.batchId, batchId))
      .orderBy(asc(contentDrafts.position));
    const live = new Map<string, LoggedFields>();
    for (const kind of kindsOf(drafts)) {
      const table = TABLES[kind];
      const ids = drafts.filter((draft) => draft.kind === kind).map(({ id }) => id);
      const rows = await db
        .select({ id: table.id, fields: table.fields })
        .from(table)
        .where(and(eq(table.editionId, editionId), inArray(table.id, ids)));
      for (const row of rows) live.set(`${kind} ${row.id}`, { ...row.fields });
    }
    return drafts.map((draft) => {
      const created = draft.op === 'create';
      return {
        kind: draft.kind,
        id: draft.id,
        label: labelOf(draft.kind, draft.fields),
        line: lineOf(draft.kind, draft.fields),
        fields: draft.fields,
        outcome: draft.outcome ?? ('held' as const),
        change: changeOf(created, draft.op, draft.fields),
        before: created ? null : (live.get(`${draft.kind} ${draft.id}`) ?? null),
      };
    });
  }

  /**
   * The records a batch wrote, in the order it first wrote them: a held
   * batch's Drafts, else from its Action log rows, added when its first write
   * created the record, retired when its last write left it retired, else
   * changed, beside its fields before the batch. The label and line are the
   * record's after the batch's last write of it. With an `owner`, only a batch
   * that owner wrote: an Агент reads its own batches alone.
   */
  async function batchRecords(batchId: string, owner?: ContentAuthor) {
    const [batch] = await db
      .select({
        id: contentBatches.id,
        editionId: contentBatches.editionId,
        held: contentBatches.held,
        changedBy: contentBatches.changedBy,
      })
      .from(contentBatches)
      .where(eq(contentBatches.id, batchId));
    if (batch === undefined) return undefined;
    if (owner !== undefined && batch.changedBy !== owner) return undefined;
    if (batch.held) return draftRecords(batch.editionId, batchId);
    const rows = await db
      .select({ what: actionLog.what, before: actionLog.before, after: actionLog.after })
      .from(actionLog)
      .where(and(eq(actionLog.batchId, batchId), logged.isWrite))
      .orderBy(asc(actionLog.id));
    const records = new Map<
      string,
      {
        kind: RecordKind;
        id: string;
        created: boolean;
        last: WriteOp;
        fields: LoggedFields;
        before: LoggedFields | undefined;
      }
    >();
    for (const row of rows) {
      const write = loggedWrite(row);
      if (write === undefined) continue;
      const key = `${write.kind} ${write.id}`;
      const known = records.get(key);
      records.set(key, {
        kind: write.kind,
        id: write.id,
        created: known === undefined ? write.op === 'create' : known.created,
        last: write.op,
        fields: write.fields,
        before: known === undefined ? write.fieldsBefore() : known.before,
      });
    }
    return [...records.values()].map(({ kind, id, created, last, fields, before }) => ({
      kind,
      id,
      label: labelOf(kind, fields),
      line: lineOf(kind, fields),
      fields: { ...fields },
      outcome: 'published' as const,
      change: changeOf(created, last, fields),
      before: created || before === undefined ? null : { ...before },
    }));
  }

  return {
    open: openBatch,
    write,
    flag,
    list: batchList(database),
    records: batchRecords,
    publish: publishBatch,
    reject: rejectBatch,
    editDraft,
    review,
    rollback,
  };
}

export type Batches = ReturnType<typeof createBatches>;
