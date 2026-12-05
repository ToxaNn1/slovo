import type { AnalyticsQuery, AnalyticsRow, PostHogPort } from '@slovo/server-core';
import { z } from 'zod';

/** Where PostHog's query API is, and the personal API key (read-only `query` scope) it takes. */
export interface PostHogSettings {
  readonly apiKey: string;
  readonly projectId: string;
  readonly host: string;
}

/** The days of the Аналітика are Kyiv's. */
const DAY = "toString(toDate(toTimeZone(timestamp, 'Europe/Kyiv')))";
/** An event's Edition and day in the period. */
const IN_PERIOD = `properties.edition IN {editions} AND ${DAY} >= {from} AND ${DAY} <= {to}`;
/** A Feature Switch's name, so it is safe inside a property's name. */
const FEATURE = /^[a-zA-Z][a-zA-Z0-9]*$/;

/**
 * The HogQL of a query and its values. Each answers a key and a count per
 * row: people are only ever counted, never selected.
 */
function hogQlOf(query: AnalyticsQuery): { sql: string; values: Record<string, unknown> } {
  const editions = [...query.editionIds];
  if (query.kind === 'variants') {
    if (!FEATURE.test(query.feature)) throw new Error(`not a Feature Switch: ${query.feature}`);
    const variant = `properties.variant_${query.feature}`;
    return {
      sql: `SELECT toString(${variant}) AS key, count(DISTINCT distinct_id) FROM events WHERE properties.edition IN {editions} AND ${variant} IS NOT NULL GROUP BY key ORDER BY key`,
      values: { editions },
    };
  }
  const values = { editions, from: query.period.from, to: query.period.to };
  const byPeople = (key: string, where = 'true') => ({
    sql: `SELECT toString(${key}) AS key, count(DISTINCT distinct_id) FROM events WHERE ${IN_PERIOD} AND ${where} GROUP BY key ORDER BY key`,
    values,
  });
  /** PostHog's people counted per key, of the events with the key set. */
  const byPerson = (key: string, where = `${key} IS NOT NULL`) => ({
    sql: `SELECT toString(${key}) AS key, count(DISTINCT person_id) FROM events WHERE ${IN_PERIOD} AND ${where} GROUP BY key ORDER BY key`,
    values,
  });
  /** An aggregate of the events of one name per Game Mode. */
  const byMode = (event: string, aggregate: string, where = 'true') => ({
    sql: `SELECT toString(properties.mode) AS key, ${aggregate} FROM events WHERE event = '${event}' AND ${IN_PERIOD} AND ${where} GROUP BY key ORDER BY key`,
    values,
  });
  /** The most frequent values of a property of one event, the most first. */
  const mostOf = (event: string, property: string, limit: number) => ({
    sql: `SELECT toString(${property}) AS key, count() AS times FROM events WHERE event = '${event}' AND ${IN_PERIOD} GROUP BY key ORDER BY times DESC, key LIMIT {limit}`,
    values: { ...values, limit },
  });
  switch (query.kind) {
    case 'activeByDay':
      return byPeople(DAY);
    case 'devices':
      return byPeople('properties.$os');
    case 'appVersions':
      return byPeople('properties.$app_version');
    case 'visitsByDay':
      return {
        sql: `SELECT ${DAY} AS key, count() FROM events WHERE event = 'sessionStarted' AND ${IN_PERIOD} GROUP BY key ORDER BY key`,
        values,
      };
    case 'visitSeconds':
      return {
        sql: `SELECT 'median' AS key, coalesce(median(toFloat(properties.durationSeconds)), 0) FROM events WHERE event = 'sessionEnded' AND ${IN_PERIOD}`,
        values,
      };
    case 'secondsByDay':
      return {
        sql: `SELECT ${DAY} AS key, sum(toFloat(properties.durationSeconds)) FROM events WHERE event = 'sessionEnded' AND ${IN_PERIOD} GROUP BY key ORDER BY key`,
        values,
      };
    case 'gamesStarted':
      return byMode('gameStarted', 'count()');
    case 'gamesFinished':
      return byMode('gameFinished', 'count()');
    case 'gamesWon':
      return byMode('gameFinished', 'count()', "properties.status = 'won'");
    case 'gameMedianSeconds':
      return byMode('gameFinished', 'median(toFloat(properties.durationSeconds))');
    case 'gameTotalSeconds':
      return byMode('gameFinished', 'sum(toFloat(properties.durationSeconds))');
    case 'gameAbandonedSeconds':
      return byMode('gameAbandoned', 'sum(toFloat(properties.durationSeconds))');
    case 'taps':
      return mostOf(
        'controlTapped',
        "concat(toString(properties.screen), ' ', toString(properties.control))",
        query.limit,
      );
    case 'screens':
      return mostOf('screenViewed', 'properties.screen', query.limit);
    case 'features':
      return mostOf('featureUsed', 'properties.feature', query.limit);
    case 'languages':
      return byPerson('properties.$locale');
    case 'timeZones':
      return byPerson('properties.$timezone');
    case 'osVersions':
      return byPerson(
        "concat(toString(properties.$os_name), ' ', toString(properties.$os_version))",
        'properties.$os_version IS NOT NULL',
      );
    case 'screenSizes':
      return byPerson(
        "concat(toString(round(toFloat(properties.$screen_width))), '×', toString(round(toFloat(properties.$screen_height))))",
        'properties.$screen_width IS NOT NULL',
      );
    case 'signIns':
      return byPerson('properties.method', "event = 'signedIn'");
    case 'notificationPermission':
      return {
        sql: `SELECT answer AS key, count() FROM (SELECT person_id, argMax(toString(properties.granted), timestamp) AS answer FROM events WHERE event = 'notificationPermissionAnswered' AND ${IN_PERIOD} GROUP BY person_id) GROUP BY key ORDER BY key`,
        values,
      };
    case 'notificationsOpened':
      return {
        sql: `SELECT toString(properties.kind) AS key, count() FROM events WHERE event = 'notificationOpened' AND ${IN_PERIOD} GROUP BY key ORDER BY key`,
        values,
      };
  }
}

/** PostHog's answer to a HogQL query: its rows, each a key and a count. */
const HogQlAnswerSchema = z.object({
  results: z.array(z.tuple([z.string().nullable(), z.coerce.number()])),
});

/**
 * Reads the aggregates of the Analytics events from PostHog's query API. It
 * answers that it can't when PostHog refuses or is unreachable.
 */
export function createPostHogClient(
  { apiKey, projectId, host }: PostHogSettings,
  fetch: typeof globalThis.fetch = globalThis.fetch,
): PostHogPort {
  return {
    async query(query) {
      const { sql, values } = hogQlOf(query);
      try {
        const response = await fetch(`${host}/api/projects/${projectId}/query/`, {
          method: 'POST',
          headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ query: { kind: 'HogQLQuery', query: sql, values } }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) return { ok: false };
        const parsed = HogQlAnswerSchema.safeParse(await response.json());
        if (!parsed.success) return { ok: false };
        const rows: AnalyticsRow[] = parsed.data.results.map(([key, count]) => ({
          key: key ?? '',
          count: Math.max(0, Math.round(count)),
        }));
        return { ok: true, rows };
      } catch {
        return { ok: false };
      }
    },
  };
}

/** The port while no PostHog key is set: it can't answer. */
export const unavailablePostHog: PostHogPort = { query: () => Promise.resolve({ ok: false }) };
