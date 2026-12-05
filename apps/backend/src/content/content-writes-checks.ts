import type { RecordKind } from '@slovo/content-rules';
import type { Actor, Clock, EditionRegistry } from '@slovo/server-core';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { actionLog } from '../database/schema';
import { holdContentVersion, TABLES } from './content-records';
import { importedVersion, READ_ONLY } from './content-writes-records';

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
 * «Перегляд»: the live records not checked at their record version, and an
 * Admin user's check of one of them or of them all, each with an Action log row.
 */
export function createContentChecks({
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
    }, READ_ONLY);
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

  return { unchecked, check, checkAll };
}
