import { ID_PREFIX, checkWrite, contentSetOf, type RecordKind } from '@slovo/content-rules';
import type { PrefixedRecordKind } from '@slovo/contracts';
import { editionDateOf, type Clock, type Edition, type Random } from '@slovo/server-core';

import { actionLog, contentIds } from '../database/schema';
import type { RecordWrites } from './batches';
import { publishContentVersion, saveRecord, writeLogged } from './content-records';
import { Refused, type ContentWrite, type StoredRecord } from './content-write';
import { datedRefusal, replacedByRefusal } from './content-writes-refusals';
import {
  readersOf,
  withDrafts,
  withSaved,
  type Kept,
  type KeptRecords,
  type Tx,
} from './content-writes-records';

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const ID_LENGTH = 6;

/** Thrown to undo a save run only for its checks. */
class Undone extends Error {}

/**
 * The record write path a Batch writes through (ADR 0090): each write is
 * checked against the content it is made on, through the shared content
 * rules, and saved through the ordinary save.
 */
export function createRecordWrites({
  clock,
  random,
  kept,
}: {
  clock: Clock;
  random: Random;
  kept: KeptRecords;
}): RecordWrites {
  /** A new id of the kind that the Edition never gave, registered at once. */
  async function newId(tx: Tx, editionId: string, kind: PrefixedRecordKind) {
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

  return {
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
      const records = withDrafts(await kept.recordsAt(tx, editionId, contentVersion), drafts);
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
      let records = await kept.recordsAt(tx, editionId, contentVersion);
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
            keep: () => {
              kept.keep(editionId, at, final);
            },
          };
        },
      };
    },
  };
}
