import type { Clock, NbuRate, UsdRateStore } from '@slovo/server-core';
import { and, desc, eq, like } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '../database/database';
import { sourcingCache } from '../database/schema';

/**
 * The start of every rate's key in the sourcing cache. It is no web address,
 * so no source page the quote check caches is ever read as a rate.
 */
const RATE_KEYS = 'nbu-usd-rate:';
const rateKey = (day: string) => `${RATE_KEYS}${day}`;

/** A kept rate, as the store wrote it. */
const KeptRateSchema = z.object({ uahPerUsd: z.number().positive(), on: z.iso.date() });

/**
 * The NBU reads in the sourcing cache, a row a Kyiv day under a key of the
 * day: a found rate is a 200 with the rate as its body, a failed
 * read a 0 with none.
 */
export function createUsdRateStore(database: Database, clock: Clock): UsdRateStore {
  const { db } = database;
  const rateOf = (body: string): NbuRate => KeptRateSchema.parse(JSON.parse(body));

  return {
    async readOf(day) {
      const [row] = await db
        .select()
        .from(sourcingCache)
        .where(eq(sourcingCache.pageUrl, rateKey(day)));
      if (row === undefined) return undefined;
      return row.httpStatus === 200 ? rateOf(row.body) : 'failed';
    },

    async keep(day, read) {
      const row =
        read === 'failed'
          ? { pageUrl: rateKey(day), httpStatus: 0, body: '', fetchedAt: clock.now() }
          : {
              pageUrl: rateKey(day),
              httpStatus: 200,
              body: JSON.stringify(read),
              fetchedAt: clock.now(),
            };
      await db
        .insert(sourcingCache)
        .values(row)
        .onConflictDoUpdate({ target: sourcingCache.pageUrl, set: row });
    },

    async lastKnown() {
      // A key ends with its day: the latest day with a rate sorts first.
      const [row] = await db
        .select()
        .from(sourcingCache)
        .where(and(like(sourcingCache.pageUrl, `${RATE_KEYS}%`), eq(sourcingCache.httpStatus, 200)))
        .orderBy(desc(sourcingCache.pageUrl))
        .limit(1);
      return row === undefined ? undefined : rateOf(row.body);
    },
  };
}
