import type { LandingVisits } from '@slovo/contracts/admin-api';
import { createSourceCache, type Clock } from '@slovo/server-core';
import { z } from 'zod';

/** The days of a landing read, `YYYY-MM-DD`, both included. */
export interface LandingPeriod {
  readonly from: string;
  readonly to: string;
}

/** A count of one key: a day, a path, a referrer's host, a country. */
interface LandingCount {
  readonly key: string;
  readonly count: number;
}

/** The landing site's visits over a period, bots left out. */
export interface LandingTotals {
  readonly visits: number;
  readonly pageViews: number;
  readonly visitsByDay: readonly LandingCount[];
  /** Page views by path, the most first. */
  readonly pages: readonly LandingCount[];
  /** Visits by the referrer's host, the most first; the empty host is a direct visit. */
  readonly referrers: readonly LandingCount[];
  /** Visits by country (ISO 3166), the most first. */
  readonly countries: readonly LandingCount[];
}

/** Where the landing site's visits are read: Cloudflare Web Analytics, or a fake in tests. */
export interface WebAnalyticsPort {
  read(period: LandingPeriod): Promise<{ ok: true; value: LandingTotals } | { ok: false }>;
}

/** The API token (Account > Account Analytics > Read) and the account the landing site's Web Analytics is in. */
export interface WebAnalyticsSettings {
  readonly token: string;
  readonly accountId: string;
}

/** How long a read is kept: Cloudflare is asked at most once a period in this time. */
export const WEB_ANALYTICS_FRESH_FOR_MS = 15 * 60_000;

/** How many pages, referrers and countries a read lists. */
const TOP = 10;

/** One query of Cloudflare's GraphQL Analytics API for the account's Web Analytics page loads, bots left out. */
const QUERY = `query ($accountTag: string!, $from: Date!, $to: Date!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      total: rumPageloadEventsAdaptiveGroups(limit: 1, filter: { date_geq: $from, date_leq: $to, bot: 0 }) {
        count
        sum { visits }
      }
      byDay: rumPageloadEventsAdaptiveGroups(limit: 400, filter: { date_geq: $from, date_leq: $to, bot: 0 }, orderBy: [date_ASC]) {
        count
        sum { visits }
        dimensions { date }
      }
      pages: rumPageloadEventsAdaptiveGroups(limit: ${String(TOP)}, filter: { date_geq: $from, date_leq: $to, bot: 0 }, orderBy: [count_DESC]) {
        count
        sum { visits }
        dimensions { requestPath }
      }
      referrers: rumPageloadEventsAdaptiveGroups(limit: ${String(TOP)}, filter: { date_geq: $from, date_leq: $to, bot: 0 }, orderBy: [sum_visits_DESC]) {
        count
        sum { visits }
        dimensions { refererHost }
      }
      countries: rumPageloadEventsAdaptiveGroups(limit: ${String(TOP)}, filter: { date_geq: $from, date_leq: $to, bot: 0 }, orderBy: [sum_visits_DESC]) {
        count
        sum { visits }
        dimensions { countryName }
      }
    }
  }
}`;

const CountSchema = z.number().int().min(0);
/** A group of page loads: how many, and how many visits they began. */
const groupOf = <Dimensions extends z.ZodType>(dimensions: Dimensions) =>
  z.array(z.object({ count: CountSchema, sum: z.object({ visits: CountSchema }), dimensions }));

/** Cloudflare's answer, parsed once here: an unknown account answers no account. */
const AnswerSchema = z.object({
  data: z.object({
    viewer: z.object({
      accounts: z.tuple([
        z.object({
          total: z.array(z.object({ count: CountSchema, sum: z.object({ visits: CountSchema }) })),
          byDay: groupOf(z.object({ date: z.string() })),
          pages: groupOf(z.object({ requestPath: z.string() })),
          referrers: groupOf(z.object({ refererHost: z.string() })),
          countries: groupOf(z.object({ countryName: z.string() })),
        }),
      ]),
    }),
  }),
});

/**
 * Reads the landing site's visits from Cloudflare's GraphQL Analytics API,
 * one request a read, server side only: the token never leaves the backend.
 * It answers that it can't when Cloudflare refuses, errs or is unreachable.
 */
export function createWebAnalyticsClient(
  { token, accountId }: WebAnalyticsSettings,
  fetch: typeof globalThis.fetch = globalThis.fetch,
): WebAnalyticsPort {
  return {
    async read(period) {
      try {
        const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            query: QUERY,
            variables: { accountTag: accountId, from: period.from, to: period.to },
          }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) return { ok: false };
        const parsed = AnswerSchema.safeParse(await response.json());
        if (!parsed.success) return { ok: false };
        const [account] = parsed.data.data.viewer.accounts;
        const [total] = account.total;
        return {
          ok: true,
          value: {
            visits: total?.sum.visits ?? 0,
            pageViews: total?.count ?? 0,
            visitsByDay: account.byDay.map(({ sum, dimensions }) => ({
              key: dimensions.date,
              count: sum.visits,
            })),
            pages: account.pages.map(({ count, dimensions }) => ({
              key: dimensions.requestPath,
              count,
            })),
            // A click inside the site is a page view of its own host with no visit.
            referrers: account.referrers
              .filter(({ sum }) => sum.visits > 0)
              .map(({ sum, dimensions }) => ({
                key: dimensions.refererHost,
                count: sum.visits,
              })),
            countries: account.countries.map(({ sum, dimensions }) => ({
              key: dimensions.countryName,
              count: sum.visits,
            })),
          },
        };
      } catch {
        return { ok: false };
      }
    },
  };
}

/** Cloudflare could not answer: thrown inside the cache, so a failure is not kept. */
class Unavailable extends Error {}

/** The landing visits of the admin's Аналітика. */
export interface LandingVisitsReader {
  read(period: LandingPeriod): Promise<LandingVisits>;
}

/**
 * The landing visits through a cache of 15 minutes per period: `off` without
 * a source, `unavailable` while it can't answer.
 */
export function createLandingVisits({
  source,
  clock,
}: {
  readonly source: WebAnalyticsPort | undefined;
  readonly clock: Clock;
}): LandingVisitsReader {
  const cache = createSourceCache<LandingTotals>({
    clock,
    freshForMs: WEB_ANALYTICS_FRESH_FOR_MS,
  });
  return {
    async read(period) {
      if (source === undefined) return { state: 'off' };
      try {
        const { value, fetchedAt } = await cache.read(`${period.from}/${period.to}`, async () => {
          const answer = await source.read(period);
          if (!answer.ok) throw new Unavailable();
          return answer.value;
        });
        return {
          state: 'ready',
          visits: value.visits,
          pageViews: value.pageViews,
          visitsByDay: [...value.visitsByDay],
          pages: [...value.pages],
          referrers: [...value.referrers],
          countries: [...value.countries],
          fetchedAt: fetchedAt.toISOString(),
        };
      } catch (error) {
        if (error instanceof Unavailable) return { state: 'unavailable' };
        throw error;
      }
    },
  };
}
