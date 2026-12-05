import { COUNTER_LIMITS, SIGN_IN_LIMITS, type CountedLimit } from '@slovo/contracts/admin-api';
import type { SignInCounts, SignInEvent } from '@slovo/server-core';
import { gte, sql } from 'drizzle-orm';
import type { Logger } from 'pino';

import type { Database } from '../database/database';
import { signInCounts } from '../database/schema';

const countedOf = (event: SignInEvent) => (event.kind === 'code-sent' ? 'code-sent' : event.limit);

const isLimit = (counted: string): counted is CountedLimit =>
  [...SIGN_IN_LIMITS, ...COUNTER_LIMITS].some((limit) => limit === counted);

/** The event a row counts; none for a name the table's check would refuse. */
function eventOf(counted: string): SignInEvent | undefined {
  if (counted === 'code-sent') return { kind: 'code-sent' };
  return isLimit(counted) ? { kind: 'refused', limit: counted } : undefined;
}

/**
 * The Sign-in counts in the `sign_in_counts` table, totals per Kyiv day. A
 * write that fails is logged and lost: it never fails the request it counts.
 */
export function createSignInCounts({ db }: Database, logger: Logger): SignInCounts {
  return {
    async add(event, day) {
      try {
        await db
          .insert(signInCounts)
          .values({ day, counted: countedOf(event), count: 1 })
          .onConflictDoUpdate({
            target: [signInCounts.day, signInCounts.counted],
            set: { count: sql`${signInCounts.count} + 1` },
          });
      } catch (error) {
        logger.warn({ err: error }, 'a Sign-in count was not written');
      }
    },

    async since(from) {
      const rows = await db.select().from(signInCounts).where(gte(signInCounts.day, from));
      return rows.flatMap(({ day, counted, count }) => {
        const event = eventOf(counted);
        return event === undefined ? [] : [{ date: day, event, count }];
      });
    },
  };
}
