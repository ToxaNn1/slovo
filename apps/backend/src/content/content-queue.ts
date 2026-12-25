import { ENTRY_KINDS, ID_PREFIX, type EntryKind } from '@slovo/contracts';
import type { Actor, Clock } from '@slovo/server-core';
import { and, asc, eq, getTableColumns, inArray, like, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '../database/database';
import { accounts, actionLog, mistakeReports } from '../database/schema';
import { batchList } from './batch';
import { RecordKindSchema, TABLES } from './content-records';

// A Crossword day takes no flag.
const FlagKindSchema = RecordKindSchema.exclude(['crosswordDay']);
const FlagWhatSchema = z.templateLiteral(['content.', FlagKindSchema, '.flag']);
const FlagAfterSchema = z.object({ id: z.string() });
const ResolvedSchema = z.object({ flagId: z.number().int() });

/** The most Mistake Reports the Content queue lists at once, oldest first. */
const REPORTS_LISTED = 200;

/** Who the Action log names for an Admin user of the Content queue. */
const adminActor = (email: string): Actor => ({ kind: 'admin-user', email });

/**
 * The Content queue (ADR 0090): the open flags and the Mistake Reports; its
 * Batches are the Batch module's (`batches.ts`). Every write is one
 * transaction with its Action log row.
 */
export function createContentQueue({ database, clock }: { database: Database; clock: Clock }) {
  const { db } = database;

  /** The flags not accepted or rejected yet, oldest first. */
  async function flags(editionId?: string) {
    const byEdition = editionId === undefined ? undefined : eq(actionLog.editionId, editionId);
    const rows = await db
      .select()
      .from(actionLog)
      .where(
        and(
          or(like(actionLog.what, 'content.%.flag'), like(actionLog.what, 'content.flag.%')),
          byEdition,
        ),
      )
      .orderBy(asc(actionLog.id));
    const resolved = new Set(
      rows.flatMap((row) => {
        const before = ResolvedSchema.safeParse(row.before);
        return row.what.startsWith('content.flag.') && before.success ? [before.data.flagId] : [];
      }),
    );
    return rows.flatMap((row) => {
      const what = FlagWhatSchema.safeParse(row.what);
      const after = FlagAfterSchema.safeParse(row.after);
      if (!what.success || !after.success || resolved.has(row.id) || row.editionId === null) {
        return [];
      }
      return [
        {
          id: row.id,
          editionId: row.editionId,
          kind: FlagKindSchema.parse(what.data.split('.')[1]),
          recordId: after.data.id,
          author: row.who.kind === 'command' ? row.who.command : authorName(row.who),
          explanation: row.reason ?? '',
          at: row.at.toISOString(),
        },
      ];
    });
  }

  /** Accepts or rejects an open flag; the content stays as it is. */
  async function resolveFlag(
    email: string,
    flagId: number,
    decision: 'accept' | 'reject',
    reason: string,
  ) {
    return db.transaction(async (tx) => {
      const [flag] = await tx
        .select({ what: actionLog.what, after: actionLog.after, editionId: actionLog.editionId })
        .from(actionLog)
        .where(and(eq(actionLog.id, flagId), like(actionLog.what, 'content.%.flag')));
      if (
        flag === undefined ||
        flag.editionId === null ||
        !FlagWhatSchema.safeParse(flag.what).success ||
        !FlagAfterSchema.safeParse(flag.after).success
      ) {
        return { ok: false } as const;
      }
      // One decision per flag: decisions on the Edition's flags run one at a time.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${flag.editionId}))`);
      const [resolved] = await tx
        .select({ id: actionLog.id })
        .from(actionLog)
        .where(
          and(
            like(actionLog.what, 'content.flag.%'),
            sql`${actionLog.before}->>'flagId' = ${String(flagId)}`,
          ),
        );
      if (resolved !== undefined) return { ok: false } as const;
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: clock.now(),
        what: `content.flag.${decision}`,
        before: { flagId },
        after: null,
        reason,
        editionId: flag.editionId,
        batchId: null,
      });
      return { ok: true } as const;
    });
  }

  /**
   * The Mistake Reports still to check, the oldest `REPORTS_LISTED`, each with the Entry it
   * names as the content database keeps it now and the email of a signed-in
   * reader's Account.
   */
  async function reports(editionId?: string) {
    const { accountId: _accountId, ...columns } = getTableColumns(mistakeReports);
    const rows = await db
      .select({ ...columns, accountEmail: accounts.email })
      .from(mistakeReports)
      .leftJoin(accounts, eq(accounts.id, mistakeReports.accountId))
      .where(editionId === undefined ? undefined : eq(mistakeReports.editionId, editionId))
      .orderBy(asc(mistakeReports.receivedAt))
      // The oldest page: the next comes as these are resolved (bug hunt 25.12, R5).
      .limit(REPORTS_LISTED);
    const entries = await entriesOf(rows);
    return rows.map((row) => ({
      ...row,
      receivedAt: row.receivedAt.toISOString(),
      entry: entries.get(`${row.editionId} ${row.entryId}`) ?? null,
    }));
  }

  /**
   * The Entries the rows name, as the content database keeps them now, by
   * `<Edition> <Entry id>`: one read per kind of Entry named. An id the
   * Edition has no record of is left out.
   */
  async function entriesOf(rows: readonly { editionId: string; entryId: string }[]) {
    const found = new Map<
      string,
      { kind: EntryKind; fields: Readonly<Record<string, unknown>>; retired: boolean }
    >();
    for (const kind of ENTRY_KINDS) {
      const named = new Map<string, string[]>();
      for (const { editionId, entryId } of rows) {
        if (!entryId.startsWith(ID_PREFIX[kind])) continue;
        named.set(editionId, [...(named.get(editionId) ?? []), entryId]);
      }
      if (named.size === 0) continue;
      const table = TABLES[kind];
      const kept = await db
        .select({
          editionId: table.editionId,
          id: table.id,
          fields: table.fields,
          retired: table.retired,
        })
        .from(table)
        .where(
          or(
            ...[...named].map(([editionId, ids]) =>
              and(eq(table.editionId, editionId), inArray(table.id, ids)),
            ),
          ),
        );
      for (const record of kept) {
        found.set(`${record.editionId} ${record.id}`, {
          kind,
          fields: record.fields,
          retired: record.retired,
        });
      }
    }
    return found;
  }

  /** «Вирішено»: deletes the Mistake Report, keeping it in the Action log row. */
  async function resolveReport(email: string, id: string, reason: string) {
    return db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(mistakeReports)
        .where(eq(mistakeReports.id, id))
        .returning();
      if (deleted === undefined) return { ok: false } as const;
      // The Action log keeps what the report said, not who sent it.
      const { accountId: _accountId, ...report } = deleted;
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: clock.now(),
        what: 'report.resolve',
        before: { ...report, receivedAt: report.receivedAt.toISOString() },
        after: null,
        reason,
        editionId: report.editionId,
        batchId: null,
      });
      return { ok: true } as const;
    });
  }

  return {
    /** The open Batches of the queue, read by the alert's cron. */
    batches: batchList(database),
    flags,
    resolveFlag,
    reports,
    resolveReport,
    entriesOf,
  };
}

/** The name an Action log row's author is shown by. */
function authorName(who: Actor) {
  return who.kind === 'agent' ? who.name : who.kind === 'admin-user' ? who.email : who.command;
}

export type ContentQueue = ReturnType<typeof createContentQueue>;
