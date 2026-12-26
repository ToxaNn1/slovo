import { FEEDBACK_PAGE_SIZE, type KeptFeedback } from '@slovo/contracts/admin-api';
import type { FeedbackStore } from '@slovo/server-core';
import { and, count, desc, eq, isNull, type SQL } from 'drizzle-orm';

import type { Database } from '../database/database';
import { feedback } from '../database/schema';

/** Which Feedbacks «Побажання» lists. */
export interface FeedbackFilter {
  /** Only this Edition's; none for every Edition. */
  readonly editionId?: string | undefined;
  /** Only the unread ones. */
  readonly unread?: boolean | undefined;
}

/** «Побажання»: the kept Feedbacks as the Власник reads them, and their read mark. */
export interface FeedbackList {
  /** The page, from 1, newest first, with how many the filter keeps and how many of the Edition are unread. */
  list(
    filter: FeedbackFilter,
    page: number,
  ): Promise<{ feedback: KeptFeedback[]; total: number; unread: number }>;
  /** Marks the Feedback read at the time, or unread with none; none when no Feedback has the id. */
  mark(id: string, readAt: Date | null): Promise<{ readAt: Date | null } | undefined>;
}

/** The Feedbacks, kept in the `feedback` table. */
export function createFeedbackStore({ db }: Database): FeedbackStore & FeedbackList {
  return {
    async keep(sent) {
      await db.insert(feedback).values({
        editionId: sent.editionId,
        kind: sent.kind,
        text: sent.text,
        replyEmail: sent.replyEmail,
        appVersion: sent.appVersion,
        deviceModel: sent.deviceModel,
        supportCode: sent.supportCode,
        receivedAt: sent.receivedAt,
        accountId: sent.accountId,
      });
    },

    async list(filter, page) {
      const ofEdition: SQL[] =
        filter.editionId === undefined ? [] : [eq(feedback.editionId, filter.editionId)];
      const unreadOnly = [...ofEdition, isNull(feedback.readAt)];
      const kept = and(...(filter.unread === true ? unreadOnly : ofEdition));
      const [rows, [all], [unread]] = await Promise.all([
        db
          .select()
          .from(feedback)
          .where(kept)
          .orderBy(desc(feedback.receivedAt), desc(feedback.id))
          .limit(FEEDBACK_PAGE_SIZE)
          .offset((page - 1) * FEEDBACK_PAGE_SIZE),
        db.select({ count: count() }).from(feedback).where(kept),
        db
          .select({ count: count() })
          .from(feedback)
          .where(and(...unreadOnly)),
      ]);
      return {
        feedback: rows.map((row) => ({
          id: row.id,
          editionId: row.editionId,
          kind: row.kind,
          text: row.text,
          replyEmail: row.replyEmail,
          appVersion: row.appVersion,
          deviceModel: row.deviceModel,
          supportCode: row.supportCode,
          receivedAt: row.receivedAt.toISOString(),
          readAt: row.readAt?.toISOString() ?? null,
        })),
        total: all?.count ?? 0,
        unread: unread?.count ?? 0,
      };
    },

    async mark(id, readAt) {
      const [row] = await db
        .update(feedback)
        .set({ readAt })
        .where(eq(feedback.id, id))
        .returning({ readAt: feedback.readAt });
      return row;
    },
  };
}
