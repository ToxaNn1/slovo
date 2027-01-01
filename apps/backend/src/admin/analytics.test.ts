import { randomInt } from 'node:crypto';

import { POSTHOG_FRESH_FOR_MS } from '@slovo/server-core';
import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { createDatabase } from '../database/database';
import {
  contentWordsOf,
  createTestDatabase,
  importedDatabases,
  passTime,
  signedInAdmin,
  silentLogger,
  testApp,
  testDatabaseUrl,
  testEditions,
} from '../test-support';

/** An Edition id no other test of the file uses, since they share a database. */
const newEditionId = () => `an${randomInt(2 ** 40).toString(36)}`;
const PERIOD = { from: '2026-11-01', to: '2026-11-07' };

/** A backend serving two Editions of their own, and an Адмін signed in to it. */
async function analyticsBackend() {
  const ids = [newEditionId(), newEditionId()] as const;
  const app = testApp({ editions: testEditions(ids).read() });
  // The admin is on once a Власник exists; an Адмін reads the Аналітика.
  await signedInAdmin(app, 'owner');
  const { client } = await signedInAdmin(app, 'admin');
  return { app, client, ids };
}

/** The rows of each day of `PERIOD`, the day of the month to its count, 0 for any other. */
const periodRows = (counts: Readonly<Record<number, number>>) =>
  [1, 2, 3, 4, 5, 6, 7].map((day) => ({ key: `2026-11-0${String(day)}`, count: counts[day] ?? 0 }));

/** The reads of the tabs fed by PostHog, each over an Edition and a period. */
const postHogTabs = (client: Awaited<ReturnType<typeof analyticsBackend>>['client']) => [
  client.admin.analyticsOverview,
  client.admin.analyticsAudience,
  client.admin.analyticsGames,
  client.admin.analyticsScreens,
];

/** Lets the queries waiting in the queue start. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('the Аналітика reads', () => {
  it('answer the PostHog aggregates of the Edition and period, with when they were read', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('activeByDay', [{ key: '2026-11-01', count: 12 }]);
    app.posthog.answer('visitsByDay', [{ key: '2026-11-01', count: 30 }]);
    app.posthog.answer('visitSeconds', [{ key: 'median', count: 184.4 }]);
    app.posthog.answer('devices', [
      { key: 'ios', count: 8 },
      { key: 'android', count: 4 },
    ]);
    app.posthog.answer('appVersions', [{ key: '1.4.0', count: 12 }]);

    const overview = await client.admin.analyticsOverview({ editionId: ids[0], ...PERIOD });
    const audience = await client.admin.analyticsAudience({ editionId: ids[0], ...PERIOD });

    expect(overview).toEqual({
      activeByDay: periodRows({ 1: 12 }),
      visitsByDay: periodRows({ 1: 30 }),
      medianVisitSeconds: 184,
      minutesByDay: [],
      minutesPerReader: null,
      retention: [],
      entriesPerVisit: null,
      entriesPerVisitByDay: [],
      openings: [],
      fetchedAt: new Date().toISOString(),
    });
    expect(audience).toMatchObject({
      devices: [
        { key: 'ios', count: 8 },
        { key: 'android', count: 4 },
      ],
      appVersions: [{ key: '1.4.0', count: 12 }],
      fetchedAt: new Date().toISOString(),
    });
    expect(app.posthog.asked).toContainEqual({
      kind: 'activeByDay',
      editionIds: [ids[0]],
      period: PERIOD,
      readers: 'all',
      platform: 'all',
    });
  });

  it('answer the time in the app by day and per active reader, from the seconds of the ended Відвідини', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('activeByDay', [
      { key: '2026-11-01', count: 3 },
      { key: '2026-11-02', count: 1 },
    ]);
    app.posthog.answer('secondsByDay', [
      { key: '2026-11-01', count: 750 },
      { key: '2026-11-02', count: 290 },
    ]);

    const { minutesByDay, minutesPerReader } = await client.admin.analyticsOverview({
      editionId: ids[0],
      ...PERIOD,
    });

    expect(minutesByDay).toEqual(periodRows({ 1: 13, 2: 5 }));
    // 1040 seconds over 4 reader-days: 4.33 minutes.
    expect(minutesPerReader).toBe(4.3);
  });

  it('answer the retention of each first-Visit week: its readers and the share active on day 1, 7 and 30', async () => {
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('retention', [
      { key: '2026-10-26 0', count: 20 },
      { key: '2026-10-26 1', count: 10 },
      { key: '2026-10-26 7', count: 5 },
      { key: '2026-11-02 0', count: 8 },
      { key: '2026-11-02 1', count: 3 },
      { key: '2026-11-02 30', count: 1 },
    ]);

    const { retention } = await client.admin.analyticsOverview({ editionId: ids[0], ...PERIOD });

    expect(retention).toEqual([
      { week: '2026-10-26', readers: 20, day1: 50, day7: 25, day30: 0 },
      { week: '2026-11-02', readers: 8, day1: 38, day7: 0, day30: 13 },
    ]);
  });

  it('answer an empty share for a day of a first-Visit week not reached yet', async () => {
    const { app, client, ids } = await analyticsBackend();
    // Yesterday, the last full Kyiv day, is 7 November. Inside the period, the
    // week of 26 October holds 1 November alone, so its day 7 is the 8th; the
    // week of 2 November ends on the 7th, so its day 1 is the 8th.
    vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
    app.posthog.answer('retention', [
      { key: '2026-10-26 0', count: 4 },
      { key: '2026-10-26 1', count: 2 },
      { key: '2026-11-02 0', count: 6 },
    ]);

    const { retention } = await client.admin.analyticsOverview({ editionId: ids[0], ...PERIOD });

    expect(retention).toEqual([
      { week: '2026-10-26', readers: 4, day1: 50, day7: null, day30: null },
      { week: '2026-11-02', readers: 6, day1: null, day7: null, day30: null },
    ]);
  });

  it('answer the Entries seen in one Visit on average, by day and for the period', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('visitsByDay', [
      { key: '2026-11-01', count: 4 },
      { key: '2026-11-02', count: 2 },
    ]);
    app.posthog.answer('seenByDay', [
      { key: '2026-11-01', count: 30 },
      { key: '2026-11-02', count: 5 },
    ]);

    const { entriesPerVisit, entriesPerVisitByDay } = await client.admin.analyticsOverview({
      editionId: ids[0],
      ...PERIOD,
    });

    // 35 Entries seen over 6 Відвідини.
    expect(entriesPerVisit).toBe(5.8);
    expect(entriesPerVisitByDay).toEqual(
      periodRows({}).map(({ key }) => ({
        key,
        average: ({ '2026-11-01': 7.5, '2026-11-02': 2.5 } as Record<string, number>)[key] ?? 0,
      })),
    );
  });

  it('answer no retention and no Entries per Visit while their events never came in the period', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('visitsByDay', [{ key: '2026-11-01', count: 4 }]);

    const overview = await client.admin.analyticsOverview({ editionId: ids[0], ...PERIOD });

    expect(overview.retention).toEqual([]);
    expect(overview.entriesPerVisit).toBeNull();
    expect(overview.entriesPerVisitByDay).toEqual([]);
  });

  it('answer the openings of the app by entry point, the most first, and none while the event never came', async () => {
    const { app, client, ids } = await analyticsBackend();
    const over = { editionId: ids[0], ...PERIOD };
    const before = await client.admin.analyticsOverview(over);
    app.posthog.answer('appOpenings', [
      { key: 'collectionLink', count: 1 },
      { key: 'icon', count: 30 },
      { key: 'notification', count: 12 },
      { key: 'widget', count: 7 },
    ]);

    const overview = await client.admin.analyticsOverview({ editionId: ids[1], ...PERIOD });

    expect(before.openings).toEqual([]);
    expect(overview.openings).toEqual([
      { key: 'icon', count: 30 },
      { key: 'notification', count: 12 },
      { key: 'widget', count: 7 },
      { key: 'collectionLink', count: 1 },
    ]);
    expect(app.posthog.asked).toContainEqual({
      kind: 'appOpenings',
      editionIds: [ids[1]],
      period: PERIOD,
      readers: 'all',
      platform: 'all',
    });
  });

  it('answer every day of the period on a chart by day, a day PostHog has no row for as 0, and no day while it has none', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('activeByDay', [
      { key: '2026-11-06', count: 4 },
      { key: '2026-11-02', count: 9 },
    ]);
    app.posthog.answer('secondsByDay', [{ key: '2026-11-03', count: 120 }]);

    const overview = await client.admin.analyticsOverview({ editionId: ids[0], ...PERIOD });

    expect(overview.activeByDay).toEqual(periodRows({ 2: 9, 6: 4 }));
    expect(overview.minutesByDay).toEqual(periodRows({ 3: 2 }));
    expect(overview.visitsByDay).toEqual([]);
  });

  it('answer the Games of each mode, the most started first, and no share or median for a mode none finished', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('gamesStarted', [
      { key: 'stress', count: 4 },
      { key: 'pairs', count: 10 },
      { key: 'timed', count: 2 },
    ]);
    app.posthog.answer('gamesFinished', [
      { key: 'pairs', count: 8 },
      { key: 'stress', count: 3 },
    ]);
    app.posthog.answer('gamesWon', [{ key: 'pairs', count: 6 }]);
    app.posthog.answer('gameMedianSeconds', [
      { key: 'pairs', count: 95.6 },
      { key: 'stress', count: 40 },
    ]);
    app.posthog.answer('gameTotalSeconds', [
      { key: 'pairs', count: 812 },
      { key: 'stress', count: 130 },
    ]);
    app.posthog.answer('gameAbandonedSeconds', [
      { key: 'pairs', count: 60.4 },
      { key: 'timed', count: 75 },
    ]);

    const { games } = await client.admin.analyticsGames({ editionId: ids[0], ...PERIOD });

    expect(games).toEqual([
      {
        mode: 'pairs',
        started: 10,
        finished: 8,
        unfinished: 2,
        wonPercent: 75,
        medianSeconds: 96,
        totalSeconds: 872,
        abandonedSeconds: 60,
      },
      {
        mode: 'stress',
        started: 4,
        finished: 3,
        unfinished: 1,
        wonPercent: 0,
        medianSeconds: 40,
        totalSeconds: 130,
        abandonedSeconds: 0,
      },
      {
        mode: 'timed',
        started: 2,
        finished: 0,
        unfinished: 2,
        wonPercent: null,
        medianSeconds: null,
        totalSeconds: 75,
        abandonedSeconds: 75,
      },
    ]);
  });

  it('answer the most tapped controls of each screen, the screens with the most taps first', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('taps', [
      { key: '/(tabs)/games game-mode-pairs', count: 4 },
      { key: '/(tabs)/feed feed-search', count: 9 },
      { key: '/(tabs)/games tab-feed', count: 7 },
      { key: '/(tabs)/feed feed-settings', count: 2 },
      ...Array.from({ length: 8 }, (_, index) => ({
        key: `/(tabs)/feed feed-control-${'x'.repeat(index + 1)}`,
        count: 1,
      })),
      // A row with no control in it is no tap.
      { key: '/(tabs)/feed', count: 50 },
    ]);

    const { taps } = await client.admin.analyticsScreens({ editionId: ids[0], ...PERIOD });

    expect(taps.map(({ screen }) => screen)).toEqual(['/(tabs)/feed', '/(tabs)/games']);
    expect(taps[0]?.count).toBe(19);
    expect(taps[0]?.controls).toHaveLength(5);
    expect(taps[0]?.controls.slice(0, 2)).toEqual([
      { key: 'feed-search', count: 9 },
      { key: 'feed-settings', count: 2 },
    ]);
    expect(taps[1]).toEqual({
      screen: '/(tabs)/games',
      count: 11,
      controls: [
        { key: 'tab-feed', count: 7 },
        { key: 'game-mode-pairs', count: 4 },
      ],
    });
  });

  it('answer the 15 most viewed screens and the 15 most used features, the most first', async () => {
    const { app, client, ids } = await analyticsBackend();
    const many = (prefix: string) =>
      Array.from({ length: 20 }, (_, index) => ({
        key: `${prefix}${String(index)}`,
        count: index,
      }));
    app.posthog.answer('screens', many('/screen-'));
    app.posthog.answer('features', many('feature'));

    const { screens, features } = await client.admin.analyticsScreens({
      editionId: ids[0],
      ...PERIOD,
    });

    expect(screens).toHaveLength(15);
    expect(screens[0]).toEqual({ key: '/screen-19', count: 19 });
    expect(screens.at(-1)).toEqual({ key: '/screen-5', count: 5 });
    expect(features).toHaveLength(15);
    expect(features[0]).toEqual({ key: 'feature19', count: 19 });
  });

  it('read every Edition served for `all`', async () => {
    const { app, client, ids } = await analyticsBackend();
    await client.admin.analyticsOverview({ editionId: 'all', ...PERIOD });
    expect(app.posthog.asked.map(({ editionIds }) => [...editionIds].sort())).toContainEqual(
      [...ids].sort(),
    );
  });

  it('run at most 3 PostHog queries at once: a fourth waits for one to end', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.hold();

    const read = client.admin.analyticsOverview({ editionId: ids[0], ...PERIOD });
    await vi.waitFor(() => {
      expect(app.posthog.asked).toHaveLength(3);
    });
    await settle();
    expect(app.posthog.asked).toHaveLength(3);

    app.posthog.release();
    await vi.waitFor(() => {
      expect(app.posthog.asked).toHaveLength(4);
    });
    expect(app.posthog.running()).toBe(3);

    app.posthog.releaseAll();
    await read;
    // «Огляд» reads 7 queries.
    expect(app.posthog.asked).toHaveLength(7);
  });

  it('refuse a caller with 60 PostHog reads running, and answer another caller meanwhile', async () => {
    const { app, client, ids } = await analyticsBackend();
    const other = await signedInAdmin(app, 'admin');
    app.posthog.hold();
    // One read for each A/B feature, as the Екрани tab sends them.
    const read = (by: typeof client, feature: number) =>
      by.admin.variantResults({ editionId: ids[0], feature: `feature${String(feature)}` });
    const refused: unknown[] = [];
    const reads = Array.from({ length: 62 }, (_, index) =>
      read(client, index).catch((error: unknown) => refused.push(error)),
    );
    await vi.waitFor(() => {
      expect(refused).toHaveLength(2);
    });
    for (const error of refused) expect(error).toMatchObject({ code: 'ANALYTICS_UNAVAILABLE' });

    const others = read(other.client, 62);
    app.posthog.releaseAll();

    await expect(others).resolves.toMatchObject({ variants: [] });
    await Promise.all(reads);
    expect(refused).toHaveLength(2);
    await expect(read(client, 63)).resolves.toMatchObject({ variants: [] });
  });

  it('take a period of 1 to 400 days, its first day no later than its last', async () => {
    const { client, ids } = await analyticsBackend();
    const read = (from: string, to: string) => {
      const input = { editionId: ids[0], from, to };
      return [
        client.admin.analyticsHabits(input),
        client.admin.analyticsContent(input),
        client.admin.landingVisits({ from, to }),
      ];
    };

    await Promise.all([...read('2026-11-07', '2026-11-07'), ...read('2025-10-04', '2026-11-07')]);
    const answers = await Promise.allSettled([
      ...read('2025-10-03', '2026-11-07'),
      ...read('2026-11-08', '2026-11-07'),
      ...read('2026-12-01', '9999-12-31'),
    ]);
    for (const answer of answers) {
      expect(answer).toMatchObject({ status: 'rejected', reason: { code: 'BAD_REQUEST' } });
    }
  });

  it('end a chart by day on the last day of the calendar', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('dailyGoalsMetByDay', [{ key: '9999-12-31', count: 2 }]);

    const { dailyGoalsMetByDay } = await client.admin.analyticsHabits({
      editionId: ids[0],
      from: '9999-12-30',
      to: '9999-12-31',
    });

    expect(dailyGoalsMetByDay).toEqual([
      { key: '9999-12-30', count: 0 },
      { key: '9999-12-31', count: 2 },
    ]);
  });

  it('count a time zone named as what every object inherits under its own name and «Інші»', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('timeZones', [
      { key: 'constructor', count: 2 },
      { key: '__proto__', count: 1 },
    ]);

    const audience = await client.admin.analyticsAudience({ editionId: ids[0], ...PERIOD });

    expect(audience.timeZones).toEqual([
      { key: 'constructor', count: 2 },
      { key: '__proto__', count: 1 },
    ]);
    expect(audience.countries).toEqual([{ key: 'Інші', count: 3 }]);
  });

  it('answer the cache within the freshness, and read PostHog again after it', async () => {
    const { app, client, ids } = await analyticsBackend();
    const read = () => client.admin.analyticsGames({ editionId: ids[0], ...PERIOD });
    const first = await read();
    const asked = app.posthog.asked.length;

    passTime(POSTHOG_FRESH_FOR_MS - 1000);
    const cached = await read();
    expect(app.posthog.asked).toHaveLength(asked);
    expect(cached.fetchedAt).toBe(first.fetchedAt);

    passTime(2000);
    const fresh = await read();
    expect(app.posthog.asked).toHaveLength(asked * 2);
    expect(fresh.fetchedAt).toBe(new Date().toISOString());
  });

  it('answer «PostHog недоступний» while PostHog can not answer, each tab', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.down(true);
    for (const read of postHogTabs(client)) {
      await expect(read({ editionId: ids[0], ...PERIOD })).rejects.toMatchObject({
        code: 'ANALYTICS_UNAVAILABLE',
        status: 503,
      });
    }
  });

  it('ask PostHog, for each tab, only the queries of its own cards', async () => {
    const { app, client, ids } = await analyticsBackend();
    const kindsOf = async (read: () => Promise<unknown>) => {
      const before = app.posthog.asked.length;
      await read();
      return app.posthog.asked
        .slice(before)
        .map(({ kind }) => kind)
        .sort();
    };
    const over = { editionId: ids[0], ...PERIOD };

    expect(await kindsOf(() => client.admin.analyticsOverview(over))).toEqual([
      'activeByDay',
      'appOpenings',
      'retention',
      'secondsByDay',
      'seenByDay',
      'visitSeconds',
      'visitsByDay',
    ]);
    expect(await kindsOf(() => client.admin.analyticsAudience(over))).toEqual([
      'appVersions',
      'devices',
      'languages',
      'notificationPermission',
      'notificationsOpened',
      'osVersions',
      'screenSizes',
      'signIns',
      'timeZones',
    ]);
    expect(await kindsOf(() => client.admin.analyticsGames(over))).toEqual([
      'gameAbandonedSeconds',
      'gameMedianSeconds',
      'gameTotalSeconds',
      'gamesFinished',
      'gamesStarted',
      'gamesWon',
    ]);
    expect(await kindsOf(() => client.admin.analyticsScreens(over))).toEqual([
      'features',
      'screens',
      'taps',
    ]);
    expect(
      await kindsOf(() => client.admin.analyticsContent({ editionId: ids[0], ...PERIOD })),
    ).toEqual([]);
    expect(
      await kindsOf(() => client.admin.analyticsOnboarding({ editionId: ids[0], ...PERIOD })),
    ).toEqual([]);
  });

  it('answer the people of each Variant of an A/B switch', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('variants', [
      { key: 'a', count: 40 },
      { key: 'b', count: 38 },
    ]);
    const result = await client.admin.variantResults({ editionId: ids[0], feature: 'dailyGoal' });
    expect(result).toEqual({
      variants: [
        { key: 'a', count: 40 },
        { key: 'b', count: 38 },
      ],
      fetchedAt: new Date().toISOString(),
    });
    expect(app.posthog.asked).toEqual([
      {
        kind: 'variants',
        editionIds: [ids[0]],
        readers: 'all',
        platform: 'all',
        feature: 'dailyGoal',
      },
    ]);
  });

  it('answer 404 for an Edition the backend does not serve, each tab', async () => {
    const { client } = await analyticsBackend();
    for (const read of postHogTabs(client)) {
      await expect(read({ editionId: 'nowhere', ...PERIOD })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
    for (const read of [client.admin.analyticsContent, client.admin.analyticsOnboarding]) {
      await expect(read({ editionId: 'nowhere', ...PERIOD })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
  });
});

describe('the readers filter', () => {
  /** A tab of each kind of card: by day, most first, by Game Mode, bands, funnel and marks. */
  const tabsOfEachKind = (client: Awaited<ReturnType<typeof analyticsBackend>>['client']) => [
    ...postHogTabs(client),
    client.admin.analyticsHabits,
    client.admin.analyticsSnapshots,
    client.admin.analyticsContentUse,
    client.admin.analyticsOnboardingChoices,
  ];

  it('ask every query of every PostHog tab over the readers chosen, and over every reader without one', async () => {
    const { app, client, ids } = await analyticsBackend();
    for (const readers of ['all', 'signedIn', 'signedOut'] as const) {
      for (const read of tabsOfEachKind(client)) {
        const before = app.posthog.asked.length;
        await read({ editionId: ids[0], ...PERIOD, readers });
        const asked = app.posthog.asked.slice(before);
        expect(asked.length).toBeGreaterThan(0);
        expect(asked.map((query) => ('readers' in query ? query.readers : 'none'))).toEqual(
          asked.map(() => readers),
        );
      }
    }
    for (const read of tabsOfEachKind(client)) {
      const before = app.posthog.asked.length;
      await read({ editionId: ids[1], ...PERIOD });
      const asked = app.posthog.asked.slice(before);
      expect(asked.map((query) => ('readers' in query ? query.readers : 'none'))).toEqual(
        asked.map(() => 'all'),
      );
    }
  });

  it('answer each value its own readers: the signed-in, the rest, and every one of them for «Усі»', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('activeByDay', [{ key: '2026-11-01', count: 12 }]);
    app.posthog.answer('activeByDay', [{ key: '2026-11-01', count: 5 }], 'signedIn');
    app.posthog.answer('activeByDay', [{ key: '2026-11-01', count: 4 }], 'signedOut');
    app.posthog.answer('screens', [{ key: '/today', count: 9 }]);
    app.posthog.answer('screens', [{ key: '/today', count: 2 }], 'signedIn');
    const overview = (readers?: 'all' | 'signedIn' | 'signedOut') =>
      client.admin.analyticsOverview({ editionId: ids[0], ...PERIOD, readers });
    const screens = (readers?: 'all' | 'signedIn' | 'signedOut') =>
      client.admin.analyticsScreens({ editionId: ids[0], ...PERIOD, readers });

    expect((await overview()).activeByDay).toEqual(periodRows({ 1: 12 }));
    expect((await overview('all')).activeByDay).toEqual(periodRows({ 1: 12 }));
    expect((await overview('signedIn')).activeByDay).toEqual(periodRows({ 1: 5 }));
    expect((await overview('signedOut')).activeByDay).toEqual(periodRows({ 1: 4 }));
    expect((await screens('signedIn')).screens).toEqual([{ key: '/today', count: 2 }]);
    // No event sent signed out: the card has no row, never a 0.
    expect((await screens('signedOut')).screens).toEqual([]);
  });

  it('ask every query of every PostHog tab over the platform chosen, and over every platform without one', async () => {
    const { app, client, ids } = await analyticsBackend();
    for (const platform of ['all', 'ios', 'android'] as const) {
      for (const read of tabsOfEachKind(client)) {
        const before = app.posthog.asked.length;
        await read({ editionId: ids[0], ...PERIOD, platform });
        const asked = app.posthog.asked.slice(before);
        expect(asked.length).toBeGreaterThan(0);
        expect(asked.map((query) => ('platform' in query ? query.platform : 'none'))).toEqual(
          asked.map(() => platform),
        );
      }
    }
    for (const read of tabsOfEachKind(client)) {
      const before = app.posthog.asked.length;
      await read({ editionId: ids[1], ...PERIOD });
      const asked = app.posthog.asked.slice(before);
      expect(asked.map((query) => ('platform' in query ? query.platform : 'none'))).toEqual(
        asked.map(() => 'all'),
      );
    }
  });

  it('answer each platform its own numbers, and both of them for «Усі»', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('activeByDay', [{ key: '2026-11-01', count: 12 }]);
    app.posthog.answer('activeByDay', [{ key: '2026-11-01', count: 9 }], 'all', 'ios');
    app.posthog.answer('activeByDay', [{ key: '2026-11-01', count: 3 }], 'all', 'android');
    app.posthog.answer('activeByDay', [{ key: '2026-11-01', count: 2 }], 'signedIn', 'android');
    const active = async (platform?: 'all' | 'ios' | 'android', readers?: 'signedIn') =>
      (await client.admin.analyticsOverview({ editionId: ids[0], ...PERIOD, platform, readers }))
        .activeByDay;

    expect(await active()).toEqual(periodRows({ 1: 12 }));
    expect(await active('ios')).toEqual(periodRows({ 1: 9 }));
    expect(await active('android')).toEqual(periodRows({ 1: 3 }));
    expect(await active('android', 'signedIn')).toEqual(periodRows({ 1: 2 }));
  });

  it('keep the three values apart in the cache', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('gamesStarted', [{ key: 'quiz', count: 10 }]);
    app.posthog.answer('gamesStarted', [{ key: 'quiz', count: 3 }], 'signedIn');
    const started = async (readers: 'all' | 'signedIn' | 'signedOut') =>
      (await client.admin.analyticsGames({ editionId: ids[0], ...PERIOD, readers })).games.map(
        ({ mode, started }) => [mode, started],
      );

    expect(await started('all')).toEqual([['quiz', 10]]);
    expect(await started('signedIn')).toEqual([['quiz', 3]]);
    expect(await started('signedOut')).toEqual([]);
    expect(await started('all')).toEqual([['quiz', 10]]);
  });

  it('answer the people of each Variant over the readers chosen', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('variants', [{ key: 'a', count: 40 }]);
    app.posthog.answer('variants', [{ key: 'a', count: 7 }], 'signedIn');
    const variants = (readers?: 'all' | 'signedIn' | 'signedOut') =>
      client.admin.variantResults({ editionId: ids[0], feature: 'dailyGoal', readers });

    expect((await variants()).variants).toEqual([{ key: 'a', count: 40 }]);
    expect((await variants('signedIn')).variants).toEqual([{ key: 'a', count: 7 }]);
    expect((await variants('signedOut')).variants).toEqual([]);
  });
});

describe('the Якість read', () => {
  it('answers 404 for an Edition the backend does not serve, and asks Sentry nothing', async () => {
    const { app, client, ids } = await analyticsBackend();

    await expect(
      client.admin.quality({ editionId: 'nowhere', period: '7d' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(app.sentry.asked).toEqual([]);
    await expect(client.admin.quality({ editionId: ids[0], period: '7d' })).resolves.toMatchObject({
      capped: false,
    });
    expect(app.sentry.asked).not.toEqual([]);
  });
});

/** Every key of the value, at any depth. */
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
}

/** Every string of the value, at any depth. */
function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(stringsOf);
}

describe('no Аналітика read', () => {
  it('answers a list of people or any identifier', async () => {
    const { app, client, ids } = await analyticsBackend();
    for (const kind of [
      'activeByDay',
      'visitsByDay',
      'devices',
      'appVersions',
      'variants',
      'secondsByDay',
      'gamesStarted',
      'gamesFinished',
      'gamesWon',
      'gameMedianSeconds',
      'gameTotalSeconds',
      'gameAbandonedSeconds',
      'taps',
      'screens',
      'features',
      'languages',
      'timeZones',
      'osVersions',
      'screenSizes',
      'signIns',
      'notificationPermission',
      'notificationsOpened',
      'retention',
      'seenByDay',
      'appOpenings',
    ] as const) {
      app.posthog.answer(kind, [{ key: 'k', count: 1 }]);
    }
    await client.counters.questionnaire({
      editionId: ids[0],
      question: 'level',
      answer: 'only-starting',
    });
    const answers = [
      await client.admin.analyticsOverview({ editionId: 'all', ...PERIOD }),
      await client.admin.analyticsAudience({ editionId: 'all', ...PERIOD }),
      await client.admin.analyticsGames({ editionId: 'all', ...PERIOD }),
      await client.admin.analyticsScreens({ editionId: 'all', ...PERIOD }),
      await client.admin.variantResults({ editionId: 'all', feature: 'dailyGoal' }),
      await client.admin.analyticsContent({ editionId: 'all', ...PERIOD }),
      await client.admin.analyticsOnboarding({ editionId: 'all', ...PERIOD }),
      await client.admin.readerCounts({ editionId: 'all', ...PERIOD }),
    ];
    const allowed = new Set([
      'activeByDay',
      'visitsByDay',
      'medianVisitSeconds',
      'devices',
      'appVersions',
      'minutesByDay',
      'minutesPerReader',
      'games',
      'mode',
      'started',
      'finished',
      'unfinished',
      'wonPercent',
      'medianSeconds',
      'totalSeconds',
      'abandonedSeconds',
      'screens',
      'features',
      'taps',
      'screen',
      'controls',
      'fetchedAt',
      'variants',
      'key',
      'count',
      'known',
      'unknown',
      'saved',
      'answers',
      'question',
      'answer',
      'top',
      'entryId',
      'lemma',
      'countedFrom',
      'registered',
      'unregisteredAtLeast',
      'statisticsOff',
      'syncing',
      'languages',
      'timeZones',
      'countries',
      'osVersions',
      'screenSizes',
      'signIns',
      'notificationPermission',
      'allowed',
      'answered',
      'notificationsOpened',
      'retention',
      'week',
      'readers',
      'day1',
      'day7',
      'day30',
      'entriesPerVisit',
      'entriesPerVisitByDay',
      'average',
      // The Entries most used and the hardest Words of «Вміст», totals per Entry only.
      'entries',
      'seen',
      'listened',
      'shared',
      'label',
      'hardest',
      'right',
      'wrong',
      'rightPercent',
      'openings',
      // The people active yesterday on each platform, counted only.
      'activeByPlatform',
      'ios',
      'android',
    ]);
    expect(keysOf(answers).filter((key) => !allowed.has(key))).toEqual([]);
    const people = stringsOf(answers).filter((text) => /@|^[0-9a-f-]{32,}$|^ins_/i.test(text));
    expect(people).toEqual([]);
  });
});

describe('«Аудиторія»', () => {
  it('answers the readers by language, time zone, OS version and screen size, the most first, of the Edition and period', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('languages', [
      { key: 'en-US', count: 2 },
      { key: 'uk-UA', count: 9 },
    ]);
    app.posthog.answer('timeZones', [
      { key: 'Europe/Kyiv', count: 9 },
      { key: 'Europe/Warsaw', count: 3 },
    ]);
    app.posthog.answer('osVersions', [
      { key: 'Android 15', count: 1 },
      { key: 'iOS 18.1', count: 7 },
    ]);
    app.posthog.answer('screenSizes', [{ key: '393×852', count: 6 }]);

    const audience = await client.admin.analyticsAudience({ editionId: ids[0], ...PERIOD });

    expect(audience).toMatchObject({
      languages: [
        { key: 'uk-UA', count: 9 },
        { key: 'en-US', count: 2 },
      ],
      timeZones: [
        { key: 'Europe/Kyiv', count: 9 },
        { key: 'Europe/Warsaw', count: 3 },
      ],
      osVersions: [
        { key: 'iOS 18.1', count: 7 },
        { key: 'Android 15', count: 1 },
      ],
      screenSizes: [{ key: '393×852', count: 6 }],
    });
    for (const kind of ['languages', 'timeZones', 'osVersions', 'screenSizes'] as const) {
      expect(app.posthog.asked).toContainEqual({
        kind,
        editionIds: [ids[0]],
        period: PERIOD,
        readers: 'all',
        platform: 'all',
      });
    }
  });

  it('answers the countries from the time zones, a legacy name by its country, a time zone of no known country under «Інші»', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('timeZones', [
      { key: 'Europe/Kyiv', count: 5 },
      { key: 'Europe/Kiev', count: 2 },
      { key: 'Europe/Warsaw', count: 3 },
      { key: 'America/New_York', count: 1 },
      { key: 'US/Pacific', count: 2 },
      { key: 'Etc/UTC', count: 1 },
      { key: 'Mars/Olympus', count: 1 },
    ]);

    const { countries } = await client.admin.analyticsAudience({ editionId: ids[0], ...PERIOD });

    expect(countries).toEqual([
      { key: 'Україна', count: 7 },
      { key: 'Польща', count: 3 },
      { key: 'США', count: 3 },
      { key: 'Інші', count: 2 },
    ]);
  });

  it('answers each time zone once, by its current IANA name', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('timeZones', [
      { key: 'Europe/Kyiv', count: 5 },
      { key: 'Europe/Kiev', count: 2 },
      { key: 'US/Pacific', count: 2 },
      { key: 'America/Los_Angeles', count: 1 },
      { key: 'Mars/Olympus', count: 1 },
    ]);

    const { timeZones } = await client.admin.analyticsAudience({ editionId: ids[0], ...PERIOD });

    expect(timeZones).toEqual([
      { key: 'Europe/Kyiv', count: 7 },
      { key: 'America/Los_Angeles', count: 3 },
      { key: 'Mars/Olympus', count: 1 },
    ]);
  });

  it('answers the sign-ins by Sign-in method, the share who allowed notifications among those who answered, and the opened ones by kind', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('signIns', [
      { key: 'apple', count: 2 },
      { key: 'email', count: 5 },
    ]);
    app.posthog.answer('notificationPermission', [
      { key: 'true', count: 3 },
      { key: 'false', count: 1 },
    ]);
    app.posthog.answer('notificationsOpened', [
      { key: 'evening', count: 4 },
      { key: 'word', count: 10 },
    ]);

    const audience = await client.admin.analyticsAudience({ editionId: ids[0], ...PERIOD });

    expect(audience).toMatchObject({
      signIns: [
        { key: 'email', count: 5 },
        { key: 'apple', count: 2 },
      ],
      notificationPermission: { allowed: 3, answered: 4 },
      notificationsOpened: [
        { key: 'word', count: 10 },
        { key: 'evening', count: 4 },
      ],
    });
  });

  it('answers no rows and no permission share for the events that never came in the period', async () => {
    const { client, ids } = await analyticsBackend();

    const audience = await client.admin.analyticsAudience({ editionId: ids[0], ...PERIOD });

    expect(audience).toMatchObject({
      languages: [],
      timeZones: [],
      countries: [],
      osVersions: [],
      screenSizes: [],
      signIns: [],
      notificationPermission: null,
      notificationsOpened: [],
    });
  });
});

/**
 * A backend on a database of its own, so it counts only the Accounts of the
 * test, serving two Editions, with an Адмін signed in and a way to give a
 * reader an Account.
 */
async function readersBackend() {
  const own = await createTestDatabase(testDatabaseUrl());
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
  onTestFinished(() => database.close());
  const ids = [newEditionId(), newEditionId()] as const;
  const app = testApp({ database, editions: testEditions(ids).read() });
  await signedInAdmin(app, 'owner');
  const { client } = await signedInAdmin(app, 'admin');
  /** Gives the email an Account; the client of a device signed in to it. */
  const register = async (email: string) => {
    await app.client.account.requestCode({ email, editionId: ids[0] });
    const { token } = await app.client.account.verifyCode({
      email,
      code: app.mailer.codeSentTo(email),
    });
    return app.clientOf(token);
  };
  return { app, client, ids, register };
}

describe('the reader counts', () => {
  it('count the Accounts, whatever the Edition filter, and the people active yesterday, the last full Kyiv day, beyond them', async () => {
    // 01:30 on 8 November in Kyiv: today has barely begun, yesterday is 7 November.
    vi.setSystemTime(new Date('2026-11-07T23:30:00Z'));
    const { app, client, ids, register } = await readersBackend();
    await register('anna@example.com');
    await register('boris@example.com');
    app.posthog.answer('activeByDay', [
      { key: '2026-11-07', count: 7 },
      { key: '2026-11-08', count: 3 },
    ]);

    const counts = await client.admin.readerCounts({
      editionId: ids[1],
      from: '2026-11-01',
      to: '2026-11-08',
    });

    expect(counts).toEqual({
      registered: 2,
      unregisteredAtLeast: 5,
      activeByPlatform: { ios: 0, android: 0 },
      statisticsOff: 0,
      syncing: 0,
    });
    expect(app.posthog.asked).toContainEqual({
      kind: 'activeByDay',
      editionIds: [ids[1]],
      period: { from: '2026-11-07', to: '2026-11-07' },
      readers: 'all',
      platform: 'all',
    });
    await expect(client.admin.readerCounts({ editionId: 'all', ...PERIOD })).resolves.toMatchObject(
      { registered: 2 },
    );
  });

  it('count the people active yesterday on iOS and on Android apart', async () => {
    vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
    const { app, client, ids } = await readersBackend();
    app.posthog.answer('activeByDay', [{ key: '2026-11-07', count: 10 }]);
    app.posthog.answer('activeByDay', [{ key: '2026-11-07', count: 7 }], 'all', 'ios');
    app.posthog.answer('activeByDay', [{ key: '2026-11-07', count: 3 }], 'all', 'android');

    const counts = await client.admin.readerCounts({ editionId: ids[0], ...PERIOD });

    expect(counts.activeByPlatform).toEqual({ ios: 7, android: 3 });
    expect(counts.unregisteredAtLeast).toBe(10);
  });

  it('never estimate fewer than 0 unregistered readers', async () => {
    vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
    const { app, client, ids, register } = await readersBackend();
    await register('anna@example.com');
    await register('boris@example.com');
    app.posthog.answer('activeByDay', [{ key: '2026-11-07', count: 1 }]);

    await expect(client.admin.readerCounts({ editionId: ids[0], ...PERIOD })).resolves.toEqual({
      registered: 2,
      unregisteredAtLeast: 0,
      activeByPlatform: { ios: 0, android: 0 },
      statisticsOff: 0,
      syncing: 0,
    });
  });

  it('answer no estimate while PostHog can not answer, and the other counts still', async () => {
    const { app, client, ids, register } = await readersBackend();
    await register('anna@example.com');
    app.posthog.down(true);

    await expect(client.admin.readerCounts({ editionId: ids[0], ...PERIOD })).resolves.toEqual({
      registered: 1,
      unregisteredAtLeast: null,
      activeByPlatform: null,
      statisticsOff: 0,
      syncing: 0,
    });
  });

  it('sum the switch-offs of the Edition filter over the period', async () => {
    const { app, client, ids } = await readersBackend();
    const switchOffOn = async (day: string, editionId: string) => {
      vi.setSystemTime(new Date(`${day}T12:00:00Z`));
      await app.client.counters.statisticsOff({ editionId });
    };
    await switchOffOn('2026-10-31', ids[0]);
    await switchOffOn('2026-11-01', ids[0]);
    await switchOffOn('2026-11-07', ids[0]);
    await switchOffOn('2026-11-07', ids[0]);
    await switchOffOn('2026-11-08', ids[0]);
    await switchOffOn('2026-11-03', ids[1]);

    const switchOffs = async (editionId: string) =>
      (await client.admin.readerCounts({ editionId, ...PERIOD })).statisticsOff;
    await expect(switchOffs(ids[0])).resolves.toBe(3);
    await expect(switchOffs(ids[1])).resolves.toBe(1);
    await expect(switchOffs('all')).resolves.toBe(4);
  });

  it('estimate the unregistered readers from yesterday, a day with no row as none active', async () => {
    vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
    const { app, client, ids, register } = await readersBackend();
    await register('anna@example.com');
    const unregistered = async () =>
      (await client.admin.readerCounts({ editionId: ids[0], ...PERIOD })).unregisteredAtLeast;
    app.posthog.answer('activeByDay', [
      { key: '2026-11-07', count: 9 },
      { key: '2026-11-06', count: 40 },
    ]);
    await expect(unregistered()).resolves.toBe(8);

    passTime(POSTHOG_FRESH_FOR_MS + 1);
    app.posthog.answer('activeByDay', [{ key: '2026-11-06', count: 40 }]);
    await expect(unregistered()).resolves.toBe(0);
  });

  it('read the readers active yesterday once for «Огляд» over that day and for the unregistered readers', async () => {
    vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
    const { app, client, ids } = await readersBackend();
    await client.admin.analyticsOverview({
      editionId: ids[0],
      from: '2026-11-07',
      to: '2026-11-07',
    });
    await client.admin.readerCounts({ editionId: ids[0], ...PERIOD });

    // The read of every platform is shared; iOS and Android each have one of their own.
    const platforms = app.posthog.asked.flatMap((query) =>
      query.kind === 'activeByDay' && 'platform' in query ? [query.platform] : [],
    );
    expect(platforms.toSorted()).toEqual(['all', 'android', 'ios']);
  });

  it('count the Accounts with Sync records in the Edition filter, a tombstone alone not one', async () => {
    const { client, ids, register } = await readersBackend();
    // Long past, so the server's own time never caps it.
    const at = Date.parse('2026-01-01T00:00:00.000Z');
    const anna = await register('anna@example.com');
    await anna.sync.push({
      editionId: ids[0],
      changes: [{ key: 'favorites.w_a1', value: '2026-11-01T10:00:00.000Z', changedAt: at }],
    });
    const boris = await register('boris@example.com');
    await boris.sync.push({
      editionId: ids[0],
      changes: [{ key: 'favorites.w_a1', value: '2026-11-01T10:00:00.000Z', changedAt: at }],
    });
    await boris.sync.push({
      editionId: ids[1],
      changes: [{ key: 'favorites.w_a1', value: '2026-11-01T10:00:00.000Z', changedAt: at }],
    });
    const clara = await register('clara@example.com');
    await clara.sync.push({
      editionId: ids[1],
      changes: [{ key: 'hidden.w_c3', value: null, changedAt: at }],
    });
    await register('dmytro@example.com');

    const syncing = async (editionId: string) =>
      (await client.admin.readerCounts({ editionId, ...PERIOD })).syncing;
    await expect(syncing(ids[0])).resolves.toBe(2);
    await expect(syncing(ids[1])).resolves.toBe(1);
    await expect(syncing('all')).resolves.toBe(2);
  });
});

describe('the Counters read', () => {
  it('sums the Community Counters on «Вміст» and the questionnaire answers on «Онбординг і налаштування», per Edition and for all', async () => {
    vi.setSystemTime(new Date('2026-11-03T12:00:00Z'));
    const { app, client, ids } = await analyticsBackend();
    // A Community Counter counts only live Entries of its Edition.
    await contentWordsOf(app.database, ids[0], ['w_a', 'w_b']);
    await contentWordsOf(app.database, ids[1], ['w_c']);
    const event = (entryId: string, change: { known?: 1; unknown?: 1; saved?: 1 }) =>
      ({ entryId, known: 0, unknown: 0, saved: 0, ...change }) as const;
    await client.counters.send({
      editionId: ids[0],
      events: [event('w_a', { known: 1, saved: 1 }), event('w_b', { unknown: 1 })],
    });
    await client.counters.send({ editionId: ids[0], events: [event('w_a', { known: 1 })] });
    await client.counters.send({ editionId: ids[1], events: [event('w_c', { saved: 1 })] });
    await client.counters.questionnaire({
      editionId: ids[0],
      question: 'level',
      answer: 'only-starting',
    });
    await client.counters.questionnaire({
      editionId: ids[1],
      question: 'level',
      answer: 'only-starting',
    });

    expect(await client.admin.analyticsContent({ editionId: ids[0], ...PERIOD })).toEqual({
      known: 2,
      unknown: 1,
      saved: 1,
      countedFrom: '2026-11-03',
      top: {
        known: [{ entryId: 'w_a', lemma: 'w_a', count: 2 }],
        unknown: [{ entryId: 'w_b', lemma: 'w_b', count: 1 }],
        saved: [{ entryId: 'w_a', lemma: 'w_a', count: 1 }],
      },
      entries: { seen: [], listened: [], shared: [] },
      hardest: [],
    });
    expect(await client.admin.analyticsOnboarding({ editionId: ids[0], ...PERIOD })).toEqual({
      answers: [{ question: 'level', answer: 'only-starting', count: 1 }],
      countedFrom: '2026-11-03',
    });
    expect(await client.admin.analyticsContent({ editionId: 'all', ...PERIOD })).toMatchObject({
      known: 2,
      unknown: 1,
      saved: 2,
    });
    expect(await client.admin.analyticsOnboarding({ editionId: 'all', ...PERIOD })).toMatchObject({
      answers: [{ question: 'level', answer: 'only-starting', count: 2 }],
    });
  });

  it('count each delta and answer on its Kyiv day, the first and the last day of the period in', async () => {
    const { app, client, ids } = await analyticsBackend();
    await contentWordsOf(app.database, ids[0], ['w_a', 'w_b']);
    const at = async (time: string, send: () => Promise<unknown>) => {
      vi.setSystemTime(new Date(time));
      await send();
    };
    const known = (entryId: string, delta: 1 | -1) => () =>
      client.counters.send({
        editionId: ids[0],
        events: [{ entryId, known: delta, unknown: 0, saved: 0 }],
      });
    const answer = (answer: string) => () =>
      client.counters.questionnaire({ editionId: ids[0], question: 'level', answer });
    // 31.10 in Kyiv, the day before the period.
    await at('2026-10-31T12:00:00Z', known('w_b', 1));
    await at('2026-10-31T12:00:00Z', answer('only-starting'));
    // 01.11 at 01:30 in Kyiv, still 31.10 in UTC: the first day of the period.
    await at('2026-10-31T23:30:00Z', known('w_a', 1));
    await at('2026-10-31T23:30:00Z', answer('only-starting'));
    await at('2026-11-04T12:00:00Z', known('w_a', 1));
    // 07.11 at 23:30 in Kyiv: the last day of the period.
    await at('2026-11-07T21:30:00Z', answer('only-starting'));
    // 08.11 at 00:30 in Kyiv, still 07.11 in UTC: after the period.
    await at('2026-11-07T22:30:00Z', known('w_b', 1));
    await at('2026-11-07T22:30:00Z', answer('only-starting'));
    // A mark taken off in the period takes its count off the period.
    await at('2026-11-05T12:00:00Z', known('w_b', -1));

    const content = await client.admin.analyticsContent({ editionId: ids[0], ...PERIOD });
    expect(content).toMatchObject({ known: 2, unknown: 0, saved: 0, countedFrom: '2026-10-31' });
    expect(content.top.known).toEqual([{ entryId: 'w_a', lemma: 'w_a', count: 2 }]);
    expect(await client.admin.analyticsOnboarding({ editionId: ids[0], ...PERIOD })).toEqual({
      answers: [{ question: 'level', answer: 'only-starting', count: 2 }],
      countedFrom: '2026-10-31',
    });
    // The Community Counters the app reads stay the totals of all time.
    expect((await client.counters.read({ edition: ids[0], entries: 'w_a,w_b' })).counters).toEqual([
      { entryId: 'w_a', known: 2, unknown: 0, saved: 0 },
      { entryId: 'w_b', known: 1, unknown: 0, saved: 0 },
    ]);
  });

  it('answer nothing counted for a period with no count, and no first day before any count', async () => {
    const { app, client, ids } = await analyticsBackend();
    const empty = {
      known: 0,
      unknown: 0,
      saved: 0,
      top: { known: [], unknown: [], saved: [] },
      entries: { seen: [], listened: [], shared: [] },
      hardest: [],
    };
    expect(await client.admin.analyticsContent({ editionId: ids[0], ...PERIOD })).toEqual({
      ...empty,
      countedFrom: null,
    });
    expect(await client.admin.analyticsOnboarding({ editionId: ids[0], ...PERIOD })).toEqual({
      answers: [],
      countedFrom: null,
    });

    await contentWordsOf(app.database, ids[0], ['w_a']);
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    await client.counters.send({
      editionId: ids[0],
      events: [{ entryId: 'w_a', known: 1, unknown: 0, saved: 0 }],
    });
    await client.counters.questionnaire({
      editionId: ids[0],
      question: 'level',
      answer: 'only-starting',
    });
    expect(await client.admin.analyticsContent({ editionId: ids[0], ...PERIOD })).toEqual({
      ...empty,
      countedFrom: '2026-11-10',
    });
    expect(await client.admin.analyticsOnboarding({ editionId: ids[0], ...PERIOD })).toEqual({
      answers: [],
      countedFrom: '2026-11-10',
    });
  });

  it('leave a delta and an answer counted for the app when their day fails to be written', async () => {
    const own = await createTestDatabase(testDatabaseUrl());
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    const [editionId] = [newEditionId()];
    const app = testApp({ database, editions: testEditions([editionId]).read() });
    await contentWordsOf(app.database, editionId, ['w_a']);
    await database.db.execute(sql`drop table community_counter_days`);
    await database.db.execute(sql`drop table questionnaire_answer_days`);

    await expect(
      app.client.counters.send({
        editionId,
        events: [{ entryId: 'w_a', known: 1, unknown: 0, saved: 0 }],
      }),
    ).resolves.toBeUndefined();
    await expect(
      app.client.counters.questionnaire({ editionId, question: 'level', answer: 'only-starting' }),
    ).resolves.toBeUndefined();
    expect(
      (await app.client.counters.read({ edition: editionId, entries: 'w_a' })).counters,
    ).toEqual([{ entryId: 'w_a', known: 1, unknown: 0, saved: 0 }]);
  });
});

const importedDatabase = importedDatabases();

describe('the top Words of the Counters', () => {
  it('names the Words most marked «Не знаю», «Знаю» and kept in Favorites by their Lemma, the most first', async () => {
    const own = await importedDatabase();
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    const app = testApp({ database });
    await signedInAdmin(app, 'owner');
    const { client: admin } = await signedInAdmin(app, 'admin');
    const words = (await app.client.content.snapshot({ editionId: 'uk' })).words;
    const [one, two, three] = words;
    if (one === undefined || two === undefined || three === undefined) {
      throw new Error('too few Words');
    }
    const event = (entryId: string, change: { known?: 1; unknown?: 1; saved?: 1 }) =>
      ({ entryId, known: 0, unknown: 0, saved: 0, ...change }) as const;
    // Each send stands for one reader; an Idiom is counted but is no Word.
    for (const events of [
      [event(one.id, { unknown: 1 }), event(two.id, { unknown: 1, saved: 1 })],
      [event(two.id, { unknown: 1 }), event(three.id, { known: 1 })],
      [event(two.id, { unknown: 1 }), event('i_notaword', { unknown: 1 })],
    ]) {
      await app.client.counters.send({ editionId: 'uk', events });
    }

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());
    const period = { from: today, to: today };
    const { top } = await admin.admin.analyticsContent({ editionId: 'uk', ...period });

    expect(top).toEqual({
      unknown: [
        { entryId: two.id, lemma: two.lemma, count: 3 },
        { entryId: one.id, lemma: one.lemma, count: 1 },
      ],
      known: [{ entryId: three.id, lemma: three.lemma, count: 1 }],
      saved: [{ entryId: two.id, lemma: two.lemma, count: 1 }],
    });
    expect((await admin.admin.analyticsContent({ editionId: 'all', ...period })).top).toEqual(top);
  });
});

describe('the Entries most used and the hardest Words', () => {
  it('name the Entries most seen, listened to and shared as the content database keeps them, the most first, and only those of the period and the Edition', async () => {
    const { app, client, ids } = await analyticsBackend();
    await contentWordsOf(app.database, ids[0], ['w_a', 'w_b', 'w_c']);
    await contentWordsOf(app.database, ids[1], ['w_a']);
    type Events = Parameters<typeof client.counters.send>[0]['events'];
    const at = async (time: string, editionId: string, events: Events) => {
      vi.setSystemTime(new Date(time));
      await client.counters.send({ editionId, events });
    };
    // 31.10 in Kyiv, the day before the period.
    await at('2026-10-31T12:00:00Z', ids[0], [{ entryId: 'w_c', seen: 50, shared: 9 }]);
    await at('2026-11-02T12:00:00Z', ids[0], [
      { entryId: 'w_a', seen: 3, listened: 1 },
      { entryId: 'w_b', seen: 5, shared: 2 },
    ]);
    await at('2026-11-04T12:00:00Z', ids[0], [{ entryId: 'w_a', seen: 4, known: 1 }]);
    await at('2026-11-04T12:00:00Z', ids[1], [{ entryId: 'w_a', seen: 9, listened: 9 }]);

    const { entries } = await client.admin.analyticsContent({ editionId: ids[0], ...PERIOD });

    expect(entries).toEqual({
      seen: [
        { entryId: 'w_a', label: 'w_a', count: 7 },
        { entryId: 'w_b', label: 'w_b', count: 5 },
      ],
      listened: [{ entryId: 'w_a', label: 'w_a', count: 1 }],
      shared: [{ entryId: 'w_b', label: 'w_b', count: 2 }],
    });
    const all = await client.admin.analyticsContent({ editionId: 'all', ...PERIOD });
    expect(all.entries.seen).toEqual([
      { entryId: 'w_a', label: 'w_a', count: 16 },
      { entryId: 'w_b', label: 'w_b', count: 5 },
    ]);
  });

  it('name an Entry of any kind by its text, and rank as hardest the Words with the lowest share of right Game answers among those with at least 10', async () => {
    const own = await importedDatabase();
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    const app = testApp({ database });
    await signedInAdmin(app, 'owner');
    const { client: admin } = await signedInAdmin(app, 'admin');
    const snapshot = await app.client.content.snapshot({ editionId: 'uk' });
    const [easy, hard, few] = snapshot.words;
    const [idiom] = snapshot.idioms;
    if (easy === undefined || hard === undefined || few === undefined || idiom === undefined) {
      throw new Error('too little content');
    }
    await app.client.counters.send({
      editionId: 'uk',
      events: [
        { entryId: easy.id, gameRight: 8, gameWrong: 2 },
        { entryId: hard.id, gameRight: 3, gameWrong: 7, seen: 1 },
        // Fewer than 10 answers: not among the hardest, however wrong.
        { entryId: few.id, gameWrong: 9 },
        // No Word: not among the hardest Words, though it is among the most seen.
        { entryId: idiom.id, gameWrong: 10, seen: 2 },
      ],
    });

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());
    const content = await admin.admin.analyticsContent({ editionId: 'uk', from: today, to: today });

    expect(content.entries.seen).toEqual([
      { entryId: idiom.id, label: idiom.expression, count: 2 },
      { entryId: hard.id, label: hard.lemma, count: 1 },
    ]);
    expect(content.hardest).toEqual([
      { entryId: hard.id, lemma: hard.lemma, right: 3, wrong: 7, rightPercent: 30 },
      { entryId: easy.id, lemma: easy.lemma, right: 8, wrong: 2, rightPercent: 80 },
    ]);
  });
});

describe('the «Вміст» use read', () => {
  /** Every card of the read with no event in the period. */
  const NO_EVENTS = {
    marksByRarity: [],
    marksByCategory: [],
    marksByEntryKind: [],
    pronunciations: [],
    pronunciationsByNarratorVoice: [],
    historyOpens: [],
    favoritesAdded: [],
    favoritesRemoved: [],
    shares: [],
    searchesWithoutResult: [],
  };

  it('answers Known against Unknown by Rarity, by Category name and by Entry kind, each with the share Known', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('marksByRarity', [
      { key: 'known 1', count: 9 },
      { key: 'unknown 1', count: 1 },
      { key: 'unknown 4', count: 6 },
      { key: 'known 4', count: 2 },
      // An Entry without a Rarity.
      { key: 'known ', count: 3 },
    ]);
    app.posthog.answer('marksByCategory', [
      { key: 'known human-body', count: 2 },
      { key: 'unknown emotions-character', count: 4 },
      { key: 'known emotions-character', count: 4 },
      { key: 'unknown gone-category', count: 1 },
      { key: 'known shop', count: 3 },
    ]);
    app.posthog.answer('marksByEntryKind', [
      { key: 'known word', count: 12 },
      { key: 'unknown word', count: 4 },
      { key: 'unknown phrase', count: 1 },
    ]);

    const use = await client.admin.analyticsContentUse({ editionId: ids[0], ...PERIOD });

    expect(use.marksByRarity).toEqual([
      { key: '1', known: 9, unknown: 1, knownPercent: 90 },
      { key: '4', known: 2, unknown: 6, knownPercent: 25 },
      { key: '', known: 3, unknown: 0, knownPercent: 100 },
    ]);
    expect(use.marksByCategory).toEqual([
      { key: 'Емоції та характер', known: 4, unknown: 4, knownPercent: 50 },
      // A Correction Category by its name too.
      { key: 'У магазині', known: 3, unknown: 0, knownPercent: 100 },
      { key: 'Людина і тіло', known: 2, unknown: 0, knownPercent: 100 },
      // A Category the Edition no longer has keeps its id.
      { key: 'gone-category', known: 0, unknown: 1, knownPercent: 0 },
    ]);
    expect(use.marksByEntryKind).toEqual([
      { key: 'word', known: 12, unknown: 4, knownPercent: 75 },
      { key: 'phrase', known: 0, unknown: 1, knownPercent: 0 },
    ]);
    expect(use.fetchedAt).toBe(new Date().toISOString());
  });

  it('answers the uses by Entry kind, the Share Cards by kind and the searches with no result by query length', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('pronunciationsByEntryKind', [
      { key: 'phrase', count: 2 },
      { key: 'word', count: 30 },
    ]);
    app.posthog.answer('historyOpensByEntryKind', [{ key: 'word', count: 5 }]);
    app.posthog.answer('favoritesAddedByEntryKind', [{ key: 'word', count: 7 }]);
    app.posthog.answer('favoritesRemovedByEntryKind', [{ key: 'word', count: 1 }]);
    app.posthog.answer('sharesByCard', [
      { key: 'streak', count: 1 },
      { key: 'entry', count: 6 },
    ]);
    app.posthog.answer('searchesWithoutResultByLength', [
      { key: '12', count: 1 },
      { key: '3', count: 8 },
      { key: '4', count: 2 },
    ]);

    const use = await client.admin.analyticsContentUse({ editionId: ids[0], ...PERIOD });

    expect(use).toMatchObject({
      pronunciations: [
        { key: 'word', count: 30 },
        { key: 'phrase', count: 2 },
      ],
      historyOpens: [{ key: 'word', count: 5 }],
      favoritesAdded: [{ key: 'word', count: 7 }],
      favoritesRemoved: [{ key: 'word', count: 1 }],
      shares: [
        { key: 'entry', count: 6 },
        { key: 'streak', count: 1 },
      ],
      searchesWithoutResult: [
        { key: '3', count: 8 },
        { key: '4', count: 2 },
        { key: '12', count: 1 },
      ],
    });
  });

  it('answers the pronunciation plays by Narrator Voice as the Edition card names it, the most first, a play sent before the voice left out', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('pronunciationsByNarratorVoice', [
      { key: '', count: 40 },
      { key: 'solomiia', count: 3 },
      { key: 'taras', count: 12 },
      { key: 'retired', count: 1 },
    ]);

    const use = await client.admin.analyticsContentUse({ editionId: ids[0], ...PERIOD });

    expect(use.pronunciationsByNarratorVoice).toEqual([
      { key: 'Тарас', count: 12 },
      { key: 'Соломія', count: 3 },
      { key: 'retired', count: 1 },
    ]);
  });

  it('answers no row, never a 0, for a card whose event never came in the period', async () => {
    const { client, ids } = await analyticsBackend();
    const { fetchedAt: _, ...cards } = await client.admin.analyticsContentUse({
      editionId: ids[0],
      ...PERIOD,
    });
    expect(cards).toEqual(NO_EVENTS);
  });

  it('asks PostHog only its own queries, over the Edition filter and the period', async () => {
    const { app, client, ids } = await analyticsBackend();
    await client.admin.analyticsContentUse({ editionId: 'all', ...PERIOD });
    expect(app.posthog.asked.map(({ kind }) => kind).sort()).toEqual([
      'favoritesAddedByEntryKind',
      'favoritesRemovedByEntryKind',
      'historyOpensByEntryKind',
      'marksByCategory',
      'marksByEntryKind',
      'marksByRarity',
      'pronunciationsByEntryKind',
      'pronunciationsByNarratorVoice',
      'searchesWithoutResultByLength',
      'sharesByCard',
    ]);
    for (const query of app.posthog.asked) {
      expect(query).toMatchObject({ period: PERIOD });
      expect([...query.editionIds].sort()).toEqual([...ids].sort());
    }
  });

  it('answers «PostHog недоступний» while PostHog can not answer', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.down(true);
    await expect(
      client.admin.analyticsContentUse({ editionId: ids[0], ...PERIOD }),
    ).rejects.toMatchObject({ code: 'ANALYTICS_UNAVAILABLE', status: 503 });
  });

  it('answers no list of people or any identifier', async () => {
    const { app, client } = await analyticsBackend();
    for (const kind of [
      'marksByRarity',
      'marksByCategory',
      'marksByEntryKind',
      'pronunciationsByEntryKind',
      'historyOpensByEntryKind',
      'favoritesAddedByEntryKind',
      'favoritesRemovedByEntryKind',
      'sharesByCard',
      'searchesWithoutResultByLength',
    ] as const) {
      app.posthog.answer(kind, [{ key: 'known k', count: 1 }]);
    }
    const answer = await client.admin.analyticsContentUse({ editionId: 'all', ...PERIOD });
    const allowed = new Set([
      ...Object.keys(NO_EVENTS),
      'fetchedAt',
      'key',
      'count',
      'known',
      'unknown',
      'knownPercent',
    ]);
    expect(keysOf([answer]).filter((key) => !allowed.has(key))).toEqual([]);
    const people = stringsOf([answer]).filter((text) => /@|^[0-9a-f-]{32,}$|^ins_/i.test(text));
    expect(people).toEqual([]);
  });

  it('answers 404 for an Edition the backend does not serve', async () => {
    const { client } = await analyticsBackend();
    await expect(
      client.admin.analyticsContentUse({ editionId: 'nowhere', ...PERIOD }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('the Words not found by Search', () => {
  it('list the words of the Edition and period with their counts, the most first, and for all', async () => {
    const { app, client, ids } = await analyticsBackend();
    const notFound = async (editionId: string, query: string, times: number) => {
      for (let sent = 0; sent < times; sent++)
        await client.counters.searchNotFound({ editionId, query });
    };
    vi.setSystemTime(new Date('2026-11-03T12:00:00Z'));
    await notFound(ids[0], 'жмут', 2);
    await notFound(ids[0], 'обручик', 3);
    await notFound(ids[1], 'жмут', 2);
    vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
    await notFound(ids[0], 'жмут', 2);
    // A day outside the period.
    vi.setSystemTime(new Date('2026-11-09T12:00:00Z'));
    await notFound(ids[0], 'весна', 1);

    await expect(
      client.admin.analyticsSearchNotFound({ editionId: ids[0], ...PERIOD }),
    ).resolves.toEqual({
      words: [
        { word: 'жмут', count: 4 },
        { word: 'обручик', count: 3 },
      ],
    });
    await expect(
      client.admin.analyticsSearchNotFound({ editionId: ids[1], ...PERIOD }),
    ).resolves.toEqual({ words: [{ word: 'жмут', count: 2 }] });
    await expect(
      client.admin.analyticsSearchNotFound({ editionId: 'all', ...PERIOD }),
    ).resolves.toEqual({
      words: [
        { word: 'жмут', count: 6 },
        { word: 'обручик', count: 3 },
      ],
    });
    await expect(
      client.admin.analyticsSearchNotFound({
        editionId: ids[0],
        from: '2026-12-01',
        to: '2026-12-07',
      }),
    ).resolves.toEqual({ words: [] });
    await expect(
      app.client.admin.analyticsSearchNotFound({ editionId: ids[0], ...PERIOD }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
