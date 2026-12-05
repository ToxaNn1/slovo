import { ACTION_PAGE_SIZE } from '@slovo/contracts/admin-api';
import type { Action, AdminStore } from '@slovo/server-core';
import { and, count, desc, eq, gte } from 'drizzle-orm';

import type { Database } from '../database/database';
import { actionLog } from '../database/schema';

/** The rows of the Action log of the Edition when one is given. */
const ofEdition = (editionId: string | undefined) =>
  editionId === undefined ? undefined : eq(actionLog.editionId, editionId);

/** A row of the Action log as the store answers it. */
const actionOf = ({
  who,
  at,
  what,
  before,
  after,
  reason,
  editionId,
  batchId,
}: typeof actionLog.$inferSelect): Action => ({
  who,
  at,
  what,
  before: before ?? null,
  after: after ?? null,
  reason,
  editionId,
  batchId,
});

/** The Action log: appended to, read whole, by page, or as moments. */
export function createActionLog({
  db,
}: Database): Pick<AdminStore, 'appendAction' | 'actions' | 'actionPage' | 'actionMoments'> {
  return {
    async appendAction(action) {
      await db.insert(actionLog).values(action);
    },

    async actions(editionId) {
      const rows = await db
        .select()
        .from(actionLog)
        .where(ofEdition(editionId))
        .orderBy(desc(actionLog.id))
        .limit(500);
      return rows.map(actionOf);
    },

    async actionPage(editionId, page) {
      const [rows, [counted]] = await Promise.all([
        db
          .select()
          .from(actionLog)
          .where(ofEdition(editionId))
          .orderBy(desc(actionLog.id))
          .limit(ACTION_PAGE_SIZE)
          .offset((page - 1) * ACTION_PAGE_SIZE),
        db.select({ total: count() }).from(actionLog).where(ofEdition(editionId)),
      ]);
      return { actions: rows.map(actionOf), total: counted?.total ?? 0 };
    },

    actionMoments: (since, editionId) =>
      db
        .select({ at: actionLog.at, who: actionLog.who })
        .from(actionLog)
        .where(and(gte(actionLog.at, since), ofEdition(editionId))),
  };
}
