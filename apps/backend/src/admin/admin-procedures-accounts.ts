import { ID_PREFIX } from '@slovo/contracts';
import { PERIOD_DAYS } from '@slovo/contracts/admin-api';
import type { Accounts } from '@slovo/server-core';

import type { ContentQueue } from '../content/content-queue';
import { adminImplementer, writeOf } from './admin-procedures-parts';

/** The kinds of Sync record the Account page names by their Entry; each key ends in the Entry's id. */
const ENTRY_NAMING_KINDS = ['favorites.', 'hidden.', 'knowledge.', 'collectionEntries.'];

/** The Word of the Day archive keeps its Word in the value, under the date. */
const ENTRY_VALUE_KINDS = ['wordOfTheDayArchive.'];

const isEntryId = (id: unknown): id is string =>
  typeof id === 'string' && Object.values(ID_PREFIX).some((prefix) => id.startsWith(prefix));

/** The Entry id a Sync record names, when it is of a kind the Account page names by its Entry. */
function entryIdsOf({ key, value }: { key: string; value: unknown }): readonly string[] {
  if (ENTRY_VALUE_KINDS.some((kind) => key.startsWith(kind)))
    return isEntryId(value) ? [value] : [];
  if (!ENTRY_NAMING_KINDS.some((kind) => key.startsWith(kind))) return [];
  const id = key.slice(key.lastIndexOf('.') + 1);
  return isEntryId(id) ? [id] : [];
}

/** The readers' Accounts, which a Власник finds, reads and deletes. */
export function accountsProcedures({
  accounts,
  contentQueue,
}: {
  readonly accounts: Accounts;
  readonly contentQueue: Pick<ContentQueue, 'entriesOf'>;
}) {
  const os = adminImplementer();
  return {
    // Never logged: reads are not (ADR 0088).
    listAccounts: os.listAccounts.handler(async ({ input }) => {
      const [listed, signupsPerDay, signInMethodCounts] = await Promise.all([
        accounts.list({ page: input.page ?? 1, search: input.search ?? '' }),
        accounts.signupsPerDay(),
        accounts.signInMethodCounts(),
      ]);
      return {
        accounts: listed.accounts.map(({ account, signInMethods }) => ({
          id: account.id,
          email: account.email,
          createdAt: account.createdAt.toISOString(),
          signInMethods: [...signInMethods],
        })),
        total: listed.total,
        signupsPerDay: [...signupsPerDay],
        signInMethodCounts,
      };
    }),

    // Never logged: reads are not (ADR 0088). Totals only, no email or key.
    signInCounts: os.signInCounts.handler(async ({ input }) => {
      const { codesSent, refusals, counterRefusals } = await accounts.signInCountsOver(
        PERIOD_DAYS[input.period],
      );
      return {
        codesSent: [...codesSent],
        refusals: refusals.map(({ limit, perDay }) => ({ limit, perDay: [...perDay] })),
        counterRefusals: { searchNotFoundPerIp: [...counterRefusals.searchNotFoundPerIp] },
      };
    }),

    // Never logged: reads are not (ADR 0088).
    getAccount: os.getAccount.handler(async ({ input }) => {
      const found = await accounts.get(input.accountId);
      if (found === undefined) return { account: null };
      const { account, signInMethods, sessions, editions } = found;
      const entries = await contentQueue.entriesOf(
        editions.flatMap(({ editionId, records }) =>
          records.flatMap((record) =>
            entryIdsOf(record).map((entryId) => ({ editionId, entryId })),
          ),
        ),
      );
      return {
        account: {
          id: account.id,
          email: account.email,
          createdAt: account.createdAt.toISOString(),
          signInMethods: [...signInMethods],
          sessions: sessions.map(({ startedAt, lastUsedAt }) => ({
            startedAt: startedAt.toISOString(),
            lastUsedAt: lastUsedAt.toISOString(),
          })),
          editions: editions.map(({ editionId, records }) => {
            const named = new Set(records.flatMap((record) => entryIdsOf(record)));
            return {
              editionId,
              records: records.map(({ key, value, changedAt }) => ({
                key,
                value,
                changedAt: changedAt.getTime(),
              })),
              entries: [...named].flatMap((id) => {
                const entry = entries.get(`${editionId} ${id}`);
                return entry === undefined ? [] : [{ id, ...entry }];
              }),
            };
          }),
        },
      };
    }),

    // The app's own deletion path: the Account goes as «Видалити SLOVO ID» deletes it.
    deleteAccount: os.deleteAccount.handler(async ({ context, input, errors }) => {
      const { who, reason } = writeOf(context.caller, input.reason);
      // The Action log keeps the deleted Account's id and email (ADR 0204).
      const deleted = await accounts.deleteByEmail(input.email, ({ id, email, createdAt }) => ({
        who,
        what: 'account.delete',
        before: { id, email, createdAt: createdAt.toISOString() },
        after: null,
        reason,
        editionId: null,
        batchId: null,
      }));
      if (deleted === undefined) throw errors.CONFLICT({ data: { refusal: 'unknown' } });
      return { deleted: true as const };
    }),
  };
}
