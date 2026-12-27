import {
  ANALYTICS_EVENT as E,
  ANALYTICS_PROPERTY as P,
  ANALYTICS_VARIANT_PREFIX,
  type AnalyticsEventName,
  type AnalyticsPropertyName,
} from '@slovo/contracts';
import type { AnalyticsPlatform, AnalyticsReaders } from '@slovo/contracts/admin-api';
import {
  LONGEST_SECONDS,
  markKey,
  notificationHourKey,
  pickChoiceKey,
  pickModeKey,
  pickOptionKey,
  retentionKey,
  settingKey,
  type AnalyticsQuery,
  type AnalyticsRow,
  type PostHogPort,
} from '@slovo/server-core';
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
const IN_PERIOD = `properties.${P.edition} IN {editions} AND ${DAY} >= {from} AND ${DAY} <= {to}`;
/**
 * The events of the readers an Аналітика read counts, by the event's
 * `signedIn`: an event sent before it existed is only among every reader's.
 */
const OF_READERS: Readonly<Record<AnalyticsReaders, string>> = {
  all: 'true',
  signedIn: `toString(properties.${P.signedIn}) = 'true'`,
  signedOut: `toString(properties.${P.signedIn}) = 'false'`,
};
/**
 * An event's platform, `ios` or `android`: its own `platform`, or for an event
 * sent before it existed PostHog's `$os_name` (`iOS`, `Android`), which the
 * React Native SDK sends, or else `$os`, which posthog-js sends.
 */
const PLATFORM_OF_EVENT = `lower(coalesce(nullIf(toString(properties.${P.platform}), ''), nullIf(toString(properties.$os_name), ''), toString(properties.$os)))`;
/** The events of the platform an Аналітика read counts: every event for `all`. */
const OF_PLATFORM: Readonly<Record<AnalyticsPlatform, string>> = {
  all: 'true',
  ios: `${PLATFORM_OF_EVENT} = 'ios'`,
  android: `${PLATFORM_OF_EVENT} = 'android'`,
};
/** An event's duration in seconds; none, which no aggregate counts, for one outside 0 to a day. */
const SECONDS = `if(toFloat(properties.${P.durationSeconds}) >= 0 AND toFloat(properties.${P.durationSeconds}) <= ${String(LONGEST_SECONDS)}, toFloat(properties.${P.durationSeconds}), NULL)`;
/** A Feature Switch's name, so it is safe inside a property's name. */
const FEATURE = /^[a-zA-Z][a-zA-Z0-9]*$/;

/** The most readers the anonymous readers' read answers. */
const ANONYMOUS_READERS_LIMIT = 10_000;

/** An event's Kyiv day, as a date. */
const KYIV_DATE = "toDate(toTimeZone(timestamp, 'Europe/Kyiv'))";
/**
 * The people of each first-Visit week of the period, and of them those active
 * 1, 7 and 30 days after their first Відвідини, counted by PostHog's person.
 */
const retentionOf = (
  readers: string,
) => `SELECT ${retentionKey.hogQl('first', 'after')} AS key, count(DISTINCT person) FROM (
  SELECT f.person AS person, f.first AS first, dateDiff('day', f.first, a.day) AS after
  FROM (SELECT person_id AS person, min(${KYIV_DATE}) AS first FROM events WHERE event = '${E.sessionStarted}' AND properties.${P.edition} IN {editions} AND ${readers} GROUP BY person) AS f
  INNER JOIN (SELECT DISTINCT person_id AS person, ${KYIV_DATE} AS day FROM events WHERE properties.${P.edition} IN {editions} AND ${readers}) AS a ON a.person = f.person
  WHERE f.first >= toDate({from}) AND f.first <= toDate({to}) AND after IN (0, 1, 7, 30)
) GROUP BY key ORDER BY key`;

/** The events of one reader: the Install id is a value, never the query's text. */
const OF_READER = `distinct_id = {installId} AND properties.${P.edition} IN {editions}`;

/** A read of one reader's page, but its Variants. */
type ReaderQuery = Extract<AnalyticsQuery, { readonly limit: number; readonly installId: string }>;

/**
 * A reader's key as `anonymousReaderKey` builds it: the Install id, the
 * Editions, the first and last event, the Відвідини, and the platform of the
 * newest event that names one, by its own `platform` or else PostHog's
 * `$os_name` or `$os` for the events sent before it, lowercased (`ios`,
 * `android`).
 */
const READER_KEY = `concat(toString(distinct_id), ' ', arrayStringConcat(arraySort(groupUniqArray(toString(properties.${P.edition}))), ','), ' ', toString(toUnixTimestamp(min(timestamp))), ' ', toString(toUnixTimestamp(max(timestamp))), ' ', toString(countIf(event = '${E.sessionStarted}')), ' ', lower(coalesce(nullIf(argMaxIf(toString(properties.${P.platform}), timestamp, properties.${P.platform} IS NOT NULL), ''), nullIf(argMaxIf(toString(properties.$os_name), timestamp, properties.$os_name IS NOT NULL), ''), nullIf(argMaxIf(toString(properties.$os), timestamp, properties.$os IS NOT NULL), ''), '')))`;

/** The HogQL of a read of one reader's page, each a key and a count per row. */
function readerHogQl(
  { kind }: ReaderQuery,
  values: { editions: string[]; installId: string; limit: number },
): { sql: string; values: Record<string, unknown> } {
  const sql = (select: string, where = 'true', order = 'key') =>
    `SELECT ${select} FROM events WHERE ${OF_READER} AND ${where} GROUP BY key ORDER BY ${order} LIMIT {limit}`;
  switch (kind) {
    case 'readerSeen':
      // The key as `anonymousReaderKey` builds it, as the list's.
      return {
        sql: `SELECT ${READER_KEY} AS key, count() FROM events WHERE ${OF_READER} GROUP BY distinct_id LIMIT {limit}`,
        values,
      };
    case 'readerVisits':
      return {
        sql: sql(
          `concat(toString(toUnixTimestamp(timestamp)), ' ', toString(toInt64(round(${SECONDS})))) AS key, count()`,
          `event = '${E.sessionEnded}' AND properties.${P.durationSeconds} IS NOT NULL`,
          'key DESC',
        ),
        values,
      };
    case 'readerScreens':
      return {
        sql: sql(
          `toString(properties.${P.screen}) AS key, count() AS times`,
          `event = '${E.screenViewed}'`,
          'times DESC, key',
        ),
        values,
      };
    case 'readerTaps':
      return {
        sql: sql(
          `concat(toString(properties.${P.screen}), ' ', toString(properties.${P.control})) AS key, count() AS times`,
          `event = '${E.controlTapped}'`,
          'times DESC, key',
        ),
        values,
      };
    case 'readerGames':
      return {
        sql: sql(
          `concat(toString(properties.${P.mode}), ' ', event, ' ', coalesce(toString(properties.${P.status}), '')) AS key, count()`,
          `event IN ('${E.gameStarted}', '${E.gameFinished}')`,
        ),
        values,
      };
    case 'readerEventsByDay':
      return {
        sql: sql(`concat(${DAY}, ' ', event) AS key, count()`, 'true', 'key DESC'),
        values,
      };
    case 'readerDevice':
      // A row a fact of the newest event, an absent one empty.
      return {
        sql: `SELECT arrayJoin([concat('device ', coalesce(toString(properties.$device_model), '')), concat('os ', coalesce(concat(toString(properties.$os_name), ' ', toString(properties.$os_version)), '')), concat('app ', coalesce(toString(properties.$app_version), '')), concat('language ', coalesce(toString(properties.$locale), '')), concat('timeZone ', coalesce(toString(properties.$timezone), '')), concat('screen ', coalesce(concat(toString(round(toFloat(properties.$screen_width))), '×', toString(round(toFloat(properties.$screen_height)))), ''))]) AS key, 1 FROM (SELECT properties FROM events WHERE ${OF_READER} ORDER BY timestamp DESC LIMIT 1)`,
        values,
      };
  }
}

/**
 * The HogQL of a query and its values. Each answers a key and a count per
 * row: people are only ever counted, never selected.
 */
function hogQlOf(query: AnalyticsQuery): { sql: string; values: Record<string, unknown> } {
  const editions = [...query.editionIds];
  if (query.kind === 'variants') {
    if (!FEATURE.test(query.feature)) throw new Error(`not a Feature Switch: ${query.feature}`);
    const variant = `properties.${ANALYTICS_VARIANT_PREFIX}${query.feature}`;
    return {
      sql: `SELECT toString(${variant}) AS key, count(DISTINCT distinct_id) FROM events WHERE properties.${P.edition} IN {editions} AND ${OF_READERS[query.readers]} AND ${OF_PLATFORM[query.platform]} AND ${variant} IS NOT NULL GROUP BY key ORDER BY key`,
      values: { editions },
    };
  }
  if (query.kind === 'anonymousReaders') {
    // Each reader by the Install id, the key built as `anonymousReaderKey`
    // builds it; past the limit, the readers least lately seen are left out.
    return {
      sql: `SELECT ${READER_KEY} AS key, count() FROM events WHERE properties.${P.edition} IN {editions} GROUP BY distinct_id ORDER BY max(timestamp) DESC LIMIT {limit}`,
      values: { editions, limit: ANONYMOUS_READERS_LIMIT },
    };
  }
  if (query.kind === 'readerVariants') {
    // The newest Variant of each feature, the Install id a value.
    for (const feature of query.features) {
      if (!FEATURE.test(feature)) throw new Error(`not a Feature Switch: ${feature}`);
    }
    const newest = query.features
      .map(
        (feature, index) =>
          `argMaxIf(toString(properties.${ANALYTICS_VARIANT_PREFIX}${feature}), timestamp, properties.${ANALYTICS_VARIANT_PREFIX}${feature} IS NOT NULL) AS v${String(index)}`,
      )
      .join(', ');
    const keys = query.features
      .map((feature, index) => `concat('${feature} ', coalesce(v${String(index)}, ''))`)
      .join(', ');
    return {
      sql: `SELECT arrayJoin([${keys}]) AS key, 1 FROM (SELECT ${newest} FROM events WHERE ${OF_READER})`,
      values: { editions, installId: query.installId },
    };
  }
  if ('installId' in query) {
    return readerHogQl(query, { editions, installId: query.installId, limit: query.limit });
  }
  const values = { editions, from: query.period.from, to: query.period.to };
  // The one readers and platform filter of every read over a period.
  const readers = `${OF_READERS[query.readers]} AND ${OF_PLATFORM[query.platform]}`;
  const inPeriod = `${IN_PERIOD} AND ${readers}`;
  const byPeople = (key: string, where = 'true') => ({
    sql: `SELECT toString(${key}) AS key, count(DISTINCT distinct_id) FROM events WHERE ${inPeriod} AND ${where} GROUP BY key ORDER BY key`,
    values,
  });
  /** PostHog's people counted per key, of the events with the key set. */
  const personsBy = (key: string, where = `${key} IS NOT NULL`) => ({
    sql: `SELECT toString(${key}) AS key, count(DISTINCT person_id) FROM events WHERE ${inPeriod} AND ${where} GROUP BY key ORDER BY key`,
    values,
  });
  /** An aggregate of the events of one name per Game Mode. */
  const byMode = (event: AnalyticsEventName, aggregate: string, where = 'true') => ({
    sql: `SELECT toString(properties.${P.mode}) AS key, ${aggregate} FROM events WHERE event = '${event}' AND ${inPeriod} AND ${where} GROUP BY key ORDER BY key`,
    values,
  });
  /** The most frequent values of a property of one event, the most first. */
  const mostOf = (event: AnalyticsEventName, property: string, limit: number) => ({
    sql: `SELECT toString(${property}) AS key, count() AS times FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY times DESC, key LIMIT {limit}`,
    values: { ...values, limit },
  });
  /** The events of one name on each day. */
  const eventsByDay = (event: AnalyticsEventName) => ({
    sql: `SELECT ${DAY} AS key, count() FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The events of one name, or the readers (PostHog's persons) who sent it, per value of a key. */
  const eventsOrReadersBy = (
    event: AnalyticsEventName,
    key: string,
    aggregate: 'count()' | 'readers',
  ) => ({
    sql: `SELECT ${key} AS key, ${aggregate === 'readers' ? 'count(DISTINCT person_id)' : 'count()'} FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The readers of one event per value of a property, counted by PostHog's person. */
  const byPerson = (event: AnalyticsEventName, property: string) => ({
    sql: `SELECT toString(${property}) AS key, count(DISTINCT person_id) FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The Known and Unknown marks by a property of the Entry, the mark and its value one space apart. */
  const marksBy = (property: AnalyticsPropertyName) => ({
    sql: `SELECT ${markKey.hogQl(property)} AS key, count() FROM events WHERE event IN ('${E.known}', '${E.unknown}') AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The events of one name by one of their properties, an event without it under an empty key. */
  const eventsBy = (event: AnalyticsEventName, property: AnalyticsPropertyName) => ({
    sql: `SELECT coalesce(toString(properties.${property}), '') AS key, count() FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The readers, by PostHog's person, by a number of their newest weekly snapshot in the period. */
  const newestSnapshotBy = (property: AnalyticsPropertyName) => ({
    sql: `SELECT toString(value) AS key, count() FROM (SELECT person_id, argMax(properties.${property}, timestamp) AS value FROM events WHERE event = '${E.weeklySnapshot}' AND ${inPeriod} GROUP BY person_id) WHERE value IS NOT NULL GROUP BY key ORDER BY key`,
    values,
  });
  switch (query.kind) {
    case 'snapshotStreak':
      return newestSnapshotBy(P.streak);
    case 'snapshotFavorites':
      return newestSnapshotBy(P.favorites);
    case 'snapshotCollections':
      return newestSnapshotBy(P.collections);
    case 'snapshotKnown':
      return newestSnapshotBy(P.known);
    case 'dailyGoalsChosen':
      return eventsOrReadersBy(
        E.dailyGoalChanged,
        `coalesce(toString(properties.${P.goal}), 'none')`,
        'readers',
      );
    case 'dailyGoalsMetByDay':
      return eventsByDay(E.dailyGoalMet);
    case 'streaksBrokenByDay':
      return eventsByDay(E.streakBroken);
    case 'freezesUsedByDay':
      return eventsByDay(E.freezeUsed);
    case 'breaksStartedByDay':
      return eventsByDay(E.breakStarted);
    case 'levelsReached':
      return eventsOrReadersBy(E.levelReached, `toString(properties.${P.level})`, 'readers');
    case 'badgesEarned':
      return eventsOrReadersBy(E.badgeEarned, `toString(properties.${P.badge})`, 'readers');
    case 'dailyCrosswordsByDay':
      return eventsByDay(E.dailyCrosswordSolved);
    case 'reviewAnswers':
      return eventsOrReadersBy(E.reviewAnswered, `toString(properties.${P.mark})`, 'count()');
    case 'quickQuestionAnswers':
      return eventsOrReadersBy(
        E.quickQuestionAnswered,
        `toString(properties.${P.right})`,
        'count()',
      );
    case 'moodsChosen':
      return eventsOrReadersBy(E.moodChosen, `toString(properties.${P.mood})`, 'count()');
    case 'moodsUnpickedByDay':
      return eventsByDay(E.moodUnpicked);
    case 'moodsSkippedByDay':
      return eventsByDay(E.moodSkipped);
    case 'activeByDay':
      return byPeople(DAY);
    case 'devices':
      return byPeople('properties.$os');
    case 'appVersions':
      return byPeople('properties.$app_version');
    case 'visitsByDay':
      return {
        sql: `SELECT ${DAY} AS key, count() FROM events WHERE event = '${E.sessionStarted}' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'visitSeconds':
      return {
        sql: `SELECT 'median' AS key, coalesce(median(${SECONDS}), 0) FROM events WHERE event = '${E.sessionEnded}' AND ${inPeriod}`,
        values,
      };
    case 'secondsByDay':
      return {
        sql: `SELECT ${DAY} AS key, sum(${SECONDS}) FROM events WHERE event = '${E.sessionEnded}' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'seenByDay':
      return {
        sql: `SELECT ${DAY} AS key, count() FROM events WHERE event = '${E.seen}' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'retention':
      return { sql: retentionOf(readers), values };
    case 'gamesStarted':
      return byMode(E.gameStarted, 'count()');
    case 'gamesFinished':
      return byMode(E.gameFinished, 'count()');
    case 'gamesWon':
      return byMode(E.gameFinished, 'count()', `properties.${P.status} = 'won'`);
    case 'gameMedianSeconds':
      return byMode(E.gameFinished, `median(${SECONDS})`);
    case 'gameTotalSeconds':
      return byMode(E.gameFinished, `sum(${SECONDS})`);
    case 'gameAbandonedSeconds':
      return byMode(E.gameAbandoned, `sum(${SECONDS})`);
    case 'taps':
      return mostOf(
        E.controlTapped,
        `concat(toString(properties.${P.screen}), ' ', toString(properties.${P.control}))`,
        query.limit,
      );
    case 'screens':
      return mostOf(E.screenViewed, `properties.${P.screen}`, query.limit);
    case 'features':
      return mostOf(E.featureUsed, `properties.${P.feature}`, query.limit);
    case 'languages':
      return personsBy('properties.$locale');
    case 'timeZones':
      return personsBy('properties.$timezone');
    case 'osVersions':
      return personsBy(
        "concat(toString(properties.$os_name), ' ', toString(properties.$os_version))",
        'properties.$os_version IS NOT NULL',
      );
    case 'screenSizes':
      return personsBy(
        "concat(toString(round(toFloat(properties.$screen_width))), '×', toString(round(toFloat(properties.$screen_height))))",
        'properties.$screen_width IS NOT NULL',
      );
    case 'signIns':
      return personsBy(`properties.${P.method}`, `event = '${E.signedIn}'`);
    case 'notificationPermission':
      return {
        sql: `SELECT answer AS key, count() FROM (SELECT person_id, argMax(toString(properties.${P.granted}), timestamp) AS answer FROM events WHERE event = '${E.notificationPermissionAnswered}' AND ${inPeriod} GROUP BY person_id) GROUP BY key ORDER BY key`,
        values,
      };
    case 'notificationsOpened':
      return {
        sql: `SELECT toString(properties.${P.kind}) AS key, count() FROM events WHERE event = '${E.notificationOpened}' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'appOpenings':
      return {
        sql: `SELECT toString(properties.${P.entryPoint}) AS key, count() FROM events WHERE event = '${E.appOpened}' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'onboardingSteps':
      return byPerson(E.onboardingStepViewed, `properties.${P.step}`);
    case 'onboardingFinished':
      return byPerson(E.onboardingFinished, `properties.${P.skipped}`);
    case 'settingChoices':
      return mostOf(E.settingChanged, settingKey.hogQl(), query.limit);
    case 'npsScores':
      return byPerson(E.npsAnswered, `properties.${P.score}`);
    case 'marksByRarity':
      return marksBy(P.rarity);
    case 'marksByCategory':
      return marksBy(P.categoryId);
    case 'marksByEntryKind':
      return marksBy(P.entryKind);
    case 'pronunciationsByEntryKind':
      return eventsBy(E.pronunciationPlayed, P.entryKind);
    case 'historyOpensByEntryKind':
      return eventsBy(E.wordHistoryOpened, P.entryKind);
    case 'favoritesAddedByEntryKind':
      return eventsBy(E.favoriteAdded, P.entryKind);
    case 'favoritesRemovedByEntryKind':
      return eventsBy(E.favoriteRemoved, P.entryKind);
    case 'sharesByCard':
      return eventsBy(E.shareCardShared, P.card);
    case 'searchesWithoutResultByLength':
      return eventsBy(E.searchNoResult, P.queryLength);
    case 'pronunciationsByNarratorVoice':
      return eventsBy(E.pronunciationPlayed, P.narratorVoice);
    case 'dailyCrosswordSeconds': {
      // One row per figure of the solves with a Solve time of 0 to a day; none while there were none.
      const solved = `FROM events WHERE event = '${E.dailyCrosswordSolved}' AND ${inPeriod} AND ${SECONDS} IS NOT NULL HAVING count() > 0`;
      return {
        sql: [
          `SELECT 'solves' AS key, count() ${solved}`,
          `SELECT 'median' AS key, quantile(0.5)(${SECONDS}) ${solved}`,
          `SELECT 'lower' AS key, quantile(0.25)(${SECONDS}) ${solved}`,
          `SELECT 'upper' AS key, quantile(0.75)(${SECONDS}) ${solved}`,
        ].join(' UNION ALL '),
        values,
      };
    }
    case 'pickOptionShows':
      // One row per option shown: the event's `options`, a JSON array of keys, joined out.
      return {
        sql: `SELECT ${pickOptionKey.hogQl('option')} AS key, count() AS times FROM events ARRAY JOIN JSONExtract(ifNull(toString(properties.${P.options}), '[]'), 'Array(String)') AS option WHERE event = '${E.pickAnswered}' AND ${inPeriod} GROUP BY key ORDER BY times DESC, key LIMIT {limit}`,
        values: { ...values, limit: query.limit },
      };
    case 'pickChoices':
      return mostOf(E.pickAnswered, pickChoiceKey.hogQl(), query.limit);
    case 'pickRounds':
      return {
        sql: `SELECT ${pickModeKey.hogQl()} AS key, count() FROM events WHERE event = '${E.pickAnswered}' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'notificationHours':
      return {
        sql: `SELECT ${notificationHourKey.hogQl()} AS key, count() FROM events WHERE event = '${E.settingChanged}' AND properties.${P.setting} IN (${notificationHourKey.settings.map((setting) => `'${setting}'`).join(', ')}) AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
  }
}

/** The longest key a row is kept with: every key the app's own events make is far shorter. */
const KEY_LENGTH = 1000;
/** The largest count kept, so sums of many counts stay whole numbers the contract takes. */
const LARGEST_COUNT = 1e11;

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
        const rows: AnalyticsRow[] = parsed.data.results
          .map(([key, count]) => ({
            key: key ?? '',
            count: Math.min(LARGEST_COUNT, Math.max(0, Math.round(count))),
          }))
          .filter(({ key }) => key.length <= KEY_LENGTH);
        return { ok: true, rows };
      } catch {
        return { ok: false };
      }
    },
  };
}

/** The port while no PostHog key is set: it can't answer. */
export const unavailablePostHog: PostHogPort = { query: () => Promise.resolve({ ok: false }) };
