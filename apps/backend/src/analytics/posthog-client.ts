import type { AnalyticsReaders } from '@slovo/contracts/admin-api';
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
/**
 * The events of the readers an Аналітика read counts, by the event's
 * `signedIn`: an event sent before it existed is only among every reader's.
 */
const OF_READERS: Readonly<Record<AnalyticsReaders, string>> = {
  all: 'true',
  signedIn: "toString(properties.signedIn) = 'true'",
  signedOut: "toString(properties.signedIn) = 'false'",
};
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
) => `SELECT concat(toString(toStartOfWeek(first, 1)), ' ', toString(after)) AS key, count(DISTINCT person) FROM (
  SELECT f.person AS person, f.first AS first, dateDiff('day', f.first, a.day) AS after
  FROM (SELECT person_id AS person, min(${KYIV_DATE}) AS first FROM events WHERE event = 'sessionStarted' AND properties.edition IN {editions} AND ${readers} GROUP BY person) AS f
  INNER JOIN (SELECT DISTINCT person_id AS person, ${KYIV_DATE} AS day FROM events WHERE properties.edition IN {editions} AND ${readers}) AS a ON a.person = f.person
  WHERE f.first >= toDate({from}) AND f.first <= toDate({to}) AND after IN (0, 1, 7, 30)
) GROUP BY key ORDER BY key`;

/** The events of one reader: the Install id is a value, never the query's text. */
const OF_READER = 'distinct_id = {installId} AND properties.edition IN {editions}';

/** A read of one reader's page, but its Variants. */
type ReaderQuery = Extract<AnalyticsQuery, { readonly limit: number; readonly installId: string }>;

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
        sql: `SELECT concat(toString(distinct_id), ' ', arrayStringConcat(arraySort(groupUniqArray(toString(properties.edition))), ','), ' ', toString(toUnixTimestamp(min(timestamp))), ' ', toString(toUnixTimestamp(max(timestamp))), ' ', toString(countIf(event = 'sessionStarted'))) AS key, count() FROM events WHERE ${OF_READER} GROUP BY distinct_id LIMIT {limit}`,
        values,
      };
    case 'readerVisits':
      return {
        sql: sql(
          "concat(toString(toUnixTimestamp(timestamp)), ' ', toString(toInt64(round(toFloat(properties.durationSeconds))))) AS key, count()",
          "event = 'sessionEnded' AND properties.durationSeconds IS NOT NULL",
          'key DESC',
        ),
        values,
      };
    case 'readerScreens':
      return {
        sql: sql(
          'toString(properties.screen) AS key, count() AS times',
          "event = 'screenViewed'",
          'times DESC, key',
        ),
        values,
      };
    case 'readerTaps':
      return {
        sql: sql(
          "concat(toString(properties.screen), ' ', toString(properties.control)) AS key, count() AS times",
          "event = 'controlTapped'",
          'times DESC, key',
        ),
        values,
      };
    case 'readerGames':
      return {
        sql: sql(
          "concat(toString(properties.mode), ' ', event, ' ', coalesce(toString(properties.status), '')) AS key, count()",
          "event IN ('gameStarted', 'gameFinished')",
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
    const variant = `properties.variant_${query.feature}`;
    return {
      sql: `SELECT toString(${variant}) AS key, count(DISTINCT distinct_id) FROM events WHERE properties.edition IN {editions} AND ${OF_READERS[query.readers]} AND ${variant} IS NOT NULL GROUP BY key ORDER BY key`,
      values: { editions },
    };
  }
  if (query.kind === 'anonymousReaders') {
    // Each reader by the Install id, the key built as `anonymousReaderKey`
    // builds it; past the limit, the readers least lately seen are left out.
    return {
      sql: `SELECT concat(toString(distinct_id), ' ', arrayStringConcat(arraySort(groupUniqArray(toString(properties.edition))), ','), ' ', toString(toUnixTimestamp(min(timestamp))), ' ', toString(toUnixTimestamp(max(timestamp))), ' ', toString(countIf(event = 'sessionStarted'))) AS key, count() FROM events WHERE properties.edition IN {editions} GROUP BY distinct_id ORDER BY max(timestamp) DESC LIMIT {limit}`,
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
          `argMaxIf(toString(properties.variant_${feature}), timestamp, properties.variant_${feature} IS NOT NULL) AS v${String(index)}`,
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
  // The one readers filter of every read over a period.
  const readers = OF_READERS[query.readers];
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
  const byMode = (event: string, aggregate: string, where = 'true') => ({
    sql: `SELECT toString(properties.mode) AS key, ${aggregate} FROM events WHERE event = '${event}' AND ${inPeriod} AND ${where} GROUP BY key ORDER BY key`,
    values,
  });
  /** The most frequent values of a property of one event, the most first. */
  const mostOf = (event: string, property: string, limit: number) => ({
    sql: `SELECT toString(${property}) AS key, count() AS times FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY times DESC, key LIMIT {limit}`,
    values: { ...values, limit },
  });
  /** The events of one name on each day. */
  const eventsByDay = (event: string) => ({
    sql: `SELECT ${DAY} AS key, count() FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The events of one name, or the readers (PostHog's persons) who sent it, per value of a key. */
  const eventsOrReadersBy = (event: string, key: string, aggregate: 'count()' | 'readers') => ({
    sql: `SELECT ${key} AS key, ${aggregate === 'readers' ? 'count(DISTINCT person_id)' : 'count()'} FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The readers of one event per value of a property, counted by PostHog's person. */
  const byPerson = (event: string, property: string) => ({
    sql: `SELECT toString(${property}) AS key, count(DISTINCT person_id) FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The Known and Unknown marks by a property of the Entry, the mark and its value one space apart. */
  const marksBy = (property: string) => ({
    sql: `SELECT concat(event, ' ', coalesce(toString(properties.${property}), '')) AS key, count() FROM events WHERE event IN ('known', 'unknown') AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The events of one name by one of their properties, an event without it under an empty key. */
  const eventsBy = (event: string, property: string) => ({
    sql: `SELECT coalesce(toString(properties.${property}), '') AS key, count() FROM events WHERE event = '${event}' AND ${inPeriod} GROUP BY key ORDER BY key`,
    values,
  });
  /** The readers, by PostHog's person, by a number of their newest weekly snapshot in the period. */
  const newestSnapshotBy = (property: string) => ({
    sql: `SELECT toString(value) AS key, count() FROM (SELECT person_id, argMax(properties.${property}, timestamp) AS value FROM events WHERE event = 'weeklySnapshot' AND ${inPeriod} GROUP BY person_id) WHERE value IS NOT NULL GROUP BY key ORDER BY key`,
    values,
  });
  switch (query.kind) {
    case 'snapshotStreak':
      return newestSnapshotBy('streak');
    case 'snapshotLevel':
      return newestSnapshotBy('level');
    case 'snapshotFavorites':
      return newestSnapshotBy('favorites');
    case 'snapshotCollections':
      return newestSnapshotBy('collections');
    case 'snapshotKnown':
      return newestSnapshotBy('known');
    case 'dailyGoalsChosen':
      return eventsOrReadersBy(
        'dailyGoalChanged',
        "coalesce(toString(properties.goal), 'none')",
        'readers',
      );
    case 'dailyGoalsMetByDay':
      return eventsByDay('dailyGoalMet');
    case 'streaksBrokenByDay':
      return eventsByDay('streakBroken');
    case 'freezesUsedByDay':
      return eventsByDay('freezeUsed');
    case 'breaksStartedByDay':
      return eventsByDay('breakStarted');
    case 'levelsReached':
      return eventsOrReadersBy('levelReached', 'toString(properties.level)', 'readers');
    case 'badgesEarned':
      return eventsOrReadersBy('badgeEarned', 'toString(properties.badge)', 'readers');
    case 'dailyCrosswordsByDay':
      return eventsByDay('dailyCrosswordSolved');
    case 'reviewAnswers':
      return eventsOrReadersBy('reviewAnswered', 'toString(properties.mark)', 'count()');
    case 'quickQuestionAnswers':
      return eventsOrReadersBy('quickQuestionAnswered', 'toString(properties.right)', 'count()');
    case 'moodsChosen':
      return eventsOrReadersBy('moodChosen', 'toString(properties.mood)', 'count()');
    case 'moodsUnpickedByDay':
      return eventsByDay('moodUnpicked');
    case 'moodsSkippedByDay':
      return eventsByDay('moodSkipped');
    case 'activeByDay':
      return byPeople(DAY);
    case 'devices':
      return byPeople('properties.$os');
    case 'appVersions':
      return byPeople('properties.$app_version');
    case 'visitsByDay':
      return {
        sql: `SELECT ${DAY} AS key, count() FROM events WHERE event = 'sessionStarted' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'visitSeconds':
      return {
        sql: `SELECT 'median' AS key, coalesce(median(toFloat(properties.durationSeconds)), 0) FROM events WHERE event = 'sessionEnded' AND ${inPeriod}`,
        values,
      };
    case 'secondsByDay':
      return {
        sql: `SELECT ${DAY} AS key, sum(toFloat(properties.durationSeconds)) FROM events WHERE event = 'sessionEnded' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'seenByDay':
      return {
        sql: `SELECT ${DAY} AS key, count() FROM events WHERE event = 'seen' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'retention':
      return { sql: retentionOf(readers), values };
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
      return personsBy('properties.method', "event = 'signedIn'");
    case 'notificationPermission':
      return {
        sql: `SELECT answer AS key, count() FROM (SELECT person_id, argMax(toString(properties.granted), timestamp) AS answer FROM events WHERE event = 'notificationPermissionAnswered' AND ${inPeriod} GROUP BY person_id) GROUP BY key ORDER BY key`,
        values,
      };
    case 'notificationsOpened':
      return {
        sql: `SELECT toString(properties.kind) AS key, count() FROM events WHERE event = 'notificationOpened' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'appOpenings':
      return {
        sql: `SELECT toString(properties.entryPoint) AS key, count() FROM events WHERE event = 'appOpened' AND ${inPeriod} GROUP BY key ORDER BY key`,
        values,
      };
    case 'onboardingSteps':
      return byPerson('onboardingStepViewed', 'properties.step');
    case 'onboardingFinished':
      return byPerson('onboardingFinished', 'properties.skipped');
    case 'settingChoices':
      return mostOf(
        'settingChanged',
        "concat(toString(properties.setting), ' ', toString(properties.value))",
        query.limit,
      );
    case 'npsScores':
      return byPerson('npsAnswered', 'properties.score');
    case 'marksByRarity':
      return marksBy('rarity');
    case 'marksByCategory':
      return marksBy('categoryId');
    case 'marksByEntryKind':
      return marksBy('entryKind');
    case 'pronunciationsByEntryKind':
      return eventsBy('pronunciationPlayed', 'entryKind');
    case 'historyOpensByEntryKind':
      return eventsBy('wordHistoryOpened', 'entryKind');
    case 'favoritesAddedByEntryKind':
      return eventsBy('favoriteAdded', 'entryKind');
    case 'favoritesRemovedByEntryKind':
      return eventsBy('favoriteRemoved', 'entryKind');
    case 'sharesByCard':
      return eventsBy('shareCardShared', 'card');
    case 'searchesWithoutResultByLength':
      return eventsBy('searchNoResult', 'queryLength');
    case 'pronunciationsByNarratorVoice':
      return eventsBy('pronunciationPlayed', 'narratorVoice');
    case 'dailyCrosswordSeconds': {
      // One row per figure of the solves with a Solve time; none while there were none.
      const solved = `FROM events WHERE event = 'dailyCrosswordSolved' AND ${inPeriod} AND properties.durationSeconds IS NOT NULL HAVING count() > 0`;
      const seconds = 'toFloat(properties.durationSeconds)';
      return {
        sql: [
          `SELECT 'solves' AS key, count() ${solved}`,
          `SELECT 'median' AS key, quantile(0.5)(${seconds}) ${solved}`,
          `SELECT 'lower' AS key, quantile(0.25)(${seconds}) ${solved}`,
          `SELECT 'upper' AS key, quantile(0.75)(${seconds}) ${solved}`,
        ].join(' UNION ALL '),
        values,
      };
    }
    case 'notificationHours':
      return {
        sql: `SELECT concat(replaceOne(toString(properties.setting), 'notificationTime.', ''), ' ', toString(properties.value)) AS key, count() FROM events WHERE event = 'settingChanged' AND properties.setting IN ('notificationTime.word', 'notificationTime.reminder') AND ${inPeriod} GROUP BY key ORDER BY key`,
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
