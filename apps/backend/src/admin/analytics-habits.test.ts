import { randomInt } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { signedInAdmin, testApp, testEditions } from '../test-support';

/** An Edition id no other test of the file uses, since they share a database. */
const newEditionId = () => `hb${randomInt(2 ** 40).toString(36)}`;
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

/** The query kinds of «Звички й поступ», one per card. */
const HABIT_KINDS = [
  'dailyGoalsChosen',
  'dailyGoalsMetByDay',
  'streaksBrokenByDay',
  'freezesUsedByDay',
  'breaksStartedByDay',
  'levelsReached',
  'badgesEarned',
  'dailyCrosswordsByDay',
  'dailyCrosswordSeconds',
  'reviewAnswers',
  'quickQuestionAnswers',
  'moodsChosen',
  'moodsUnpickedByDay',
  'moodsSkippedByDay',
] as const;

describe('«Звички й поступ»', () => {
  it('answers the Daily Goals readers chose, no goal as its own row first, and the goals met by day', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('dailyGoalsChosen', [
      { key: '50', count: 2 },
      { key: '10', count: 9 },
      { key: 'none', count: 3 },
      { key: '25', count: 5 },
    ]);
    app.posthog.answer('dailyGoalsMetByDay', [
      { key: '2026-11-02', count: 4 },
      { key: '2026-11-05', count: 6 },
    ]);

    const habits = await client.admin.analyticsHabits({ editionId: ids[0], ...PERIOD });

    expect(habits.dailyGoalsChosen).toEqual([
      { key: 'none', count: 3 },
      { key: '10', count: 9 },
      { key: '25', count: 5 },
      { key: '50', count: 2 },
    ]);
    expect(habits.dailyGoalsMetByDay).toEqual(periodRows({ 2: 4, 5: 6 }));
    expect(habits.fetchedAt).toBe(new Date().toISOString());
  });

  it('answers the Streaks broken, the Streak freezes used and the Breaks started by day', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('streaksBrokenByDay', [{ key: '2026-11-03', count: 7 }]);
    app.posthog.answer('freezesUsedByDay', [{ key: '2026-11-01', count: 2 }]);
    app.posthog.answer('breaksStartedByDay', [{ key: '2026-11-07', count: 1 }]);

    const habits = await client.admin.analyticsHabits({ editionId: ids[0], ...PERIOD });

    expect(habits.streaksBrokenByDay).toEqual(periodRows({ 3: 7 }));
    expect(habits.freezesUsedByDay).toEqual(periodRows({ 1: 2 }));
    expect(habits.breaksStartedByDay).toEqual(periodRows({ 7: 1 }));
  });

  it('answers the Levels reached by Level, the Badges earned the most first and the Daily Crosswords solved by day', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('levelsReached', [
      { key: '10', count: 1 },
      { key: '2', count: 8 },
      { key: '1', count: 12 },
    ]);
    app.posthog.answer('badgesEarned', [
      { key: 'streak-7', count: 3 },
      { key: 'first-win', count: 9 },
    ]);
    app.posthog.answer('dailyCrosswordsByDay', [{ key: '2026-11-04', count: 5 }]);

    const habits = await client.admin.analyticsHabits({ editionId: ids[0], ...PERIOD });

    expect(habits.levelsReached).toEqual([
      { key: '1', count: 12 },
      { key: '2', count: 8 },
      { key: '10', count: 1 },
    ]);
    // A Badge by the name the Edition gives it; one it no longer has keeps its id.
    expect(habits.badgesEarned).toEqual([
      { key: 'first-win', count: 9 },
      { key: 'Тиждень поспіль', count: 3 },
    ]);
    expect(habits.dailyCrosswordsByDay).toEqual(periodRows({ 4: 5 }));
  });

  it('answers the Review answers by mark and the Quick Question answers with the share that was right', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('reviewAnswers', [
      { key: 'unknown', count: 4 },
      { key: 'known', count: 16 },
    ]);
    app.posthog.answer('quickQuestionAnswers', [
      { key: 'true', count: 13 },
      { key: 'false', count: 7 },
    ]);

    const habits = await client.admin.analyticsHabits({ editionId: ids[0], ...PERIOD });

    expect(habits.reviewAnswers).toEqual([
      { key: 'known', count: 16 },
      { key: 'unknown', count: 4 },
    ]);
    expect(habits.quickQuestions).toEqual({ answered: 20, rightPercent: 65 });
  });

  it('answers the Moods chosen the most first, and the Moods unpicked and skipped by day', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('moodsChosen', [
      { key: 'calm', count: 4 },
      { key: 'bold', count: 11 },
    ]);
    app.posthog.answer('moodsUnpickedByDay', [{ key: '2026-11-06', count: 2 }]);
    app.posthog.answer('moodsSkippedByDay', [{ key: '2026-11-02', count: 3 }]);

    const habits = await client.admin.analyticsHabits({ editionId: ids[0], ...PERIOD });

    // A Mood by the name the Edition gives it; one it no longer has keeps its id.
    expect(habits.moodsChosen).toEqual([
      { key: 'bold', count: 11 },
      { key: 'Спокійно', count: 4 },
    ]);
    expect(habits.moodsUnpickedByDay).toEqual(periodRows({ 6: 2 }));
    expect(habits.moodsSkippedByDay).toEqual(periodRows({ 2: 3 }));
  });

  it('answers the median Solve time of the Daily Crosswords solved and its spread, the middle half of the solves', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('dailyCrosswordSeconds', [
      { key: 'solves', count: 24 },
      { key: 'median', count: 151.5 },
      { key: 'lower', count: 92.25 },
      { key: 'upper', count: 240 },
    ]);

    const habits = await client.admin.analyticsHabits({ editionId: ids[0], ...PERIOD });

    expect(habits.dailyCrosswordTime).toEqual({
      solves: 24,
      medianSeconds: 152,
      lowerSeconds: 92,
      upperSeconds: 240,
    });
  });

  it('answers no rows, never a 0, for a card whose event never came in the period', async () => {
    const { client, ids } = await analyticsBackend();

    const habits = await client.admin.analyticsHabits({ editionId: ids[0], ...PERIOD });

    expect(habits).toEqual({
      dailyGoalsChosen: [],
      dailyGoalsMetByDay: [],
      streaksBrokenByDay: [],
      freezesUsedByDay: [],
      breaksStartedByDay: [],
      levelsReached: [],
      badgesEarned: [],
      dailyCrosswordsByDay: [],
      dailyCrosswordTime: null,
      reviewAnswers: [],
      quickQuestions: null,
      moodsChosen: [],
      moodsUnpickedByDay: [],
      moodsSkippedByDay: [],
      fetchedAt: new Date().toISOString(),
    });
  });

  it('asks PostHog only the queries of its own cards, over the Edition and the period', async () => {
    const { app, client, ids } = await analyticsBackend();

    await client.admin.analyticsHabits({ editionId: ids[1], ...PERIOD });

    expect(app.posthog.asked.map(({ kind }) => kind).sort()).toEqual([...HABIT_KINDS].sort());
    expect(app.posthog.asked).toContainEqual({
      kind: 'freezesUsedByDay',
      editionIds: [ids[1]],
      period: PERIOD,
      readers: 'all',
      platform: 'all',
    });
  });

  it('reads every Edition served for `all`', async () => {
    const { app, client, ids } = await analyticsBackend();
    await client.admin.analyticsHabits({ editionId: 'all', ...PERIOD });
    expect(app.posthog.asked.map(({ editionIds }) => [...editionIds].sort())).toContainEqual(
      [...ids].sort(),
    );
  });

  it('answers «PostHog недоступний» while PostHog can not answer', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.down(true);
    await expect(
      client.admin.analyticsHabits({ editionId: ids[0], ...PERIOD }),
    ).rejects.toMatchObject({ code: 'ANALYTICS_UNAVAILABLE', status: 503 });
  });

  it('answers 404 for an Edition the backend does not serve', async () => {
    const { client } = await analyticsBackend();
    await expect(
      client.admin.analyticsHabits({ editionId: 'nowhere', ...PERIOD }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('answers no list of people or any identifier', async () => {
    const { app, client } = await analyticsBackend();
    for (const kind of HABIT_KINDS) app.posthog.answer(kind, [{ key: 'k', count: 1 }]);
    const answer = await client.admin.analyticsHabits({ editionId: 'all', ...PERIOD });
    const allowed = new Set([
      'dailyGoalsChosen',
      'dailyGoalsMetByDay',
      'streaksBrokenByDay',
      'freezesUsedByDay',
      'breaksStartedByDay',
      'levelsReached',
      'badgesEarned',
      'dailyCrosswordsByDay',
      'dailyCrosswordTime',
      'solves',
      'medianSeconds',
      'lowerSeconds',
      'upperSeconds',
      'reviewAnswers',
      'quickQuestions',
      'answered',
      'rightPercent',
      'moodsChosen',
      'moodsUnpickedByDay',
      'moodsSkippedByDay',
      'fetchedAt',
      'key',
      'count',
    ]);
    const fields: string[] = [];
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (typeof value === 'object' && value !== null) {
        for (const [field, inner] of Object.entries(value)) {
          fields.push(field);
          walk(inner);
        }
      }
    };
    walk(answer);
    expect(fields.filter((field) => !allowed.has(field))).toEqual([]);
    expect(JSON.stringify(answer)).not.toMatch(/@|installId|accountId/i);
  });
});
