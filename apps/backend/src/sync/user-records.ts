import { mergePush, type UserRecords } from '@slovo/server-core';
import {
  and,
  asc,
  countDistinct,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  sql,
  type Column,
} from 'drizzle-orm';

import type { Database } from '../database/database';
import { accounts, userRecords } from '../database/schema';

/** The bytes of a record's value as Postgres writes its JSON in UTF-8; none for a tombstone. */
const valueBytes = sql<number>`coalesce(octet_length(${userRecords.value}::text), 0)`.mapWith(
  Number,
);

/** The column's value in the row an insert proposed, in its `ON CONFLICT DO UPDATE`. */
const excluded = (column: Column) => sql`excluded.${sql.identifier(column.name)}`;

/** The records Sync keeps, in the `user_records` table. */
export function createUserRecords({ db }: Database): UserRecords {
  return {
    async push(accountId, editionId, changes, limits) {
      if (changes.length === 0) return undefined;
      const ofAccount = and(
        eq(userRecords.accountId, accountId),
        eq(userRecords.editionId, editionId),
      );
      return db.transaction(async (tx) => {
        // The Account's row holds back its other pushes until this one
        // commits: the rows read below are those its last push left, the
        // merge answers on them, and its kept changes take their sequence
        // numbers in the order they become visible, so a pull never passes
        // one still being kept. An Account deleted meanwhile has no row.
        const [account] = await tx
          .select({ syncBytes: accounts.syncBytes })
          .from(accounts)
          .where(eq(accounts.id, accountId))
          .for('no key update');
        if (account === undefined) return undefined;
        // An Account's first push since the bytes were kept counts them.
        let bytes = account.syncBytes;
        if (bytes === null) {
          const [counted] = await tx
            .select({ bytes: sql<number>`coalesce(sum(${valueBytes}), 0)`.mapWith(Number) })
            .from(userRecords)
            .where(eq(userRecords.accountId, accountId));
          bytes = counted?.bytes ?? 0;
        }
        const [held] = await tx
          .select({
            records:
              sql<number>`count(*) filter (where ${userRecords.editionId} = ${editionId} and ${userRecords.value} is not null)`.mapWith(
                Number,
              ),
            keyBytes: sql<number>`coalesce(sum(octet_length(${userRecords.key})), 0)`.mapWith(
              Number,
            ),
          })
          .from(userRecords)
          .where(eq(userRecords.accountId, accountId));
        const kept = await tx
          .select({
            key: userRecords.key,
            changedAt: userRecords.changedAt,
            bytes: sql<number | null>`octet_length(${userRecords.value}::text)`,
          })
          .from(userRecords)
          .where(
            and(
              ofAccount,
              inArray(
                userRecords.key,
                changes.map(({ key }) => key),
              ),
            ),
          );
        // The pushed values' bytes as Postgres would write their JSON.
        const measured = await tx.execute<{ bytes: number }>(sql`
          select octet_length(pushed.value::text) as bytes
          from jsonb_array_elements(${JSON.stringify(changes.map(({ value }) => value))}::jsonb)
            with ordinality as pushed (value, place)
          order by pushed.place`);
        const merged = mergePush({
          kept,
          changes: changes.map((change, place) => ({
            ...change,
            bytes: measured.rows[place]?.bytes ?? 0,
          })),
          before: { records: held?.records ?? 0, bytes, keyBytes: held?.keyBytes ?? 0 },
          limits,
        });
        if (!merged.ok) return merged;
        if (merged.winners.length > 0) {
          await tx
            .insert(userRecords)
            .values(
              merged.winners.map(({ key, value, changedAt }) => ({
                accountId,
                editionId,
                key,
                value,
                changedAt,
              })),
            )
            .onConflictDoUpdate({
              target: [userRecords.accountId, userRecords.editionId, userRecords.key],
              set: {
                value: excluded(userRecords.value),
                changedAt: excluded(userRecords.changedAt),
                sequence: sql`default`,
              },
            });
        }
        if (merged.after.bytes !== account.syncBytes) {
          await tx
            .update(accounts)
            .set({ syncBytes: merged.after.bytes })
            .where(eq(accounts.id, accountId));
        }
        if (merged.tombstonesKept !== undefined) {
          // The latest tombstones stay; the first one past them and all before it go.
          const pastTheKept = tx
            .select({ sequence: userRecords.sequence })
            .from(userRecords)
            .where(and(ofAccount, isNull(userRecords.value)))
            .orderBy(desc(userRecords.sequence))
            .limit(1)
            .offset(merged.tombstonesKept);
          await tx
            .delete(userRecords)
            .where(
              and(
                ofAccount,
                isNull(userRecords.value),
                lte(userRecords.sequence, sql`(${pastTheKept})`),
              ),
            );
        }
        return undefined;
      });
    },

    after(accountId, editionId, sequence, limit) {
      return db
        .select({
          key: userRecords.key,
          value: userRecords.value,
          changedAt: userRecords.changedAt,
          sequence: userRecords.sequence,
        })
        .from(userRecords)
        .where(
          and(
            eq(userRecords.accountId, accountId),
            eq(userRecords.editionId, editionId),
            gt(userRecords.sequence, sequence),
          ),
        )
        .orderBy(asc(userRecords.sequence))
        .limit(limit);
    },

    ofAccount(accountId, maxNodes) {
      // Postgres counts, so the values past the limit never reach the process.
      const text = sql`${userRecords.value}::text`;
      const nodes = sql`1 + length(${text}) - length(translate(${text}, '[{,', ''))`;
      const counted = db
        .select({
          editionId: userRecords.editionId,
          key: userRecords.key,
          value: userRecords.value,
          changedAt: userRecords.changedAt,
          sequence: userRecords.sequence,
          nodes: sql<number>`sum(${nodes}) over (order by ${userRecords.sequence})`.as('nodes'),
        })
        .from(userRecords)
        .where(and(eq(userRecords.accountId, accountId), isNotNull(userRecords.value)))
        .as('counted');
      return db
        .select({
          editionId: counted.editionId,
          key: counted.key,
          value: counted.value,
          changedAt: counted.changedAt,
          sequence: counted.sequence,
        })
        .from(counted)
        .where(lte(counted.nodes, maxNodes))
        .orderBy(asc(counted.sequence));
    },

    async accountsWithRecords(editionIds) {
      if (editionIds.length === 0) return 0;
      const [row] = await db
        .select({ accounts: countDistinct(userRecords.accountId) })
        .from(userRecords)
        .where(and(inArray(userRecords.editionId, [...editionIds]), isNotNull(userRecords.value)));
      return row?.accounts ?? 0;
    },
  };
}
