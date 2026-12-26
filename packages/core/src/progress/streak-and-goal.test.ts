import { describe, expect, it } from 'vitest';

import { openComposition, type FeatureSwitch } from '../index';
import { SEEN_DWELL_MS } from '../feed/feed';
import { createMemoryContentPort } from '../testing';
import { fakeClock, seededRandom, settle, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { countersShownOf } from '../settings/counters-shown';
import { createSettings } from '../settings/settings';
import { deriveStreak } from './streak';
import { foldXpLog } from './xp-log-fold';
import { XpRecordSchema, type XpRecord } from './records';

// Owner's plan point 9, ADR 0244: the Weekly Goal, the Streak return and «Показувати серію».

const words = Array.from({ length: 30 }, (_, index) => word(`w_${String(index).padStart(2, '0')}`));
const content = createMemoryContentPort({ words });

const ON: readonly FeatureSwitch[] = ['xpLog', 'dailyGoal', 'seenWordXp', 'analytics'];

/** One app run over the records, at nine in the morning in Kyiv on the date. */
async function run(records: Map<string, string>, date: string, on: readonly FeatureSwitch[] = ON) {
  const time = fakeClock(`${date}T09:00:00+03:00`);
  const app = await openComposition({
    content,
    edition: testEdition({ isFeatureEnabled: (feature) => on.includes(feature) }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: time.clock,
    random: seededRandom(3),
  });
  await settle();
  return { app, time };
}

/** `amount` XP from a Game Round on each local date, as the Game writes it. */
function earned(records: Map<string, string>, amount: number, ...dates: string[]) {
  for (const date of dates) {
    records.set(
      `xp.seed-${date}`,
      JSON.stringify({
        kind: 'xp',
        date,
        at: `${date}T07:00:00.000Z`,
        source: 'game-round',
        amount,
      }),
    );
  }
  return records;
}

/** The local dates from `first` to `last` of October 2026, both in. */
const october = (first: number, last: number) =>
  Array.from(
    { length: last - first + 1 },
    (_, index) => `2026-10-${String(first + index).padStart(2, '0')}`,
  );

/** Words in History, each Seen at its instant. */
function seen(records: Map<string, string>, ...entries: readonly [id: string, at: string][]) {
  for (const [id, at] of entries) {
    records.set(`history.${id}`, JSON.stringify({ seenAt: at, wordOfTheDay: false }));
  }
  return records;
}

/** Shows the last Feed card for the dwell time and takes it off screen: one more Entry Seen. */
async function look(
  app: Awaited<ReturnType<typeof run>>['app'],
  time: ReturnType<typeof fakeClock>,
) {
  await app.feed.show(app.feed.cards.length - 1);
  time.advance(SEEN_DWELL_MS);
  await app.feed.show(undefined);
}

/** The XP log's records as kept, by key. */
const xpRecords = (records: ReadonlyMap<string, string>) =>
  [...records]
    .filter(([key]) => key.startsWith('xp.'))
    .map(([key, value]) => [key, JSON.parse(value) as { kind: string; date: string }] as const);

describe('the Weekly Goal', () => {
  it('writes a Daily Goal of none beside it at one instant, and counts the Words Seen since Monday', async () => {
    const records = seen(
      new Map(),
      ['w_00', '2026-10-11T10:00:00.000Z'], // Sunday, the week before
      ['w_01', '2026-10-12T10:00:00.000Z'], // Monday
      ['w_02', '2026-10-13T10:00:00.000Z'],
    );
    const { app } = await run(records, '2026-10-14');

    await app.xpLog.setWeeklyGoal(50);

    expect(app.xpLog.state.dailyGoal).toBeNull();
    expect(app.xpLog.state.weeklyGoal).toEqual({ goal: 50, seen: 2, met: false });
    const goals = xpRecords(records)
      .map(([, record]) => record)
      .filter(({ kind }) => kind === 'word-goal' || kind === 'week-goal');
    expect(goals).toEqual([
      expect.objectContaining({ kind: 'word-goal', goal: null }),
      expect.objectContaining({ kind: 'week-goal', goal: 50 }),
    ]);
    const [one, other] = goals as unknown as [{ at: string }, { at: string }];
    expect(one.at).toBe(other.at);
  });

  it('is met once the week’s Words reach it, and starts again on Monday', async () => {
    const records = seen(
      new Map(),
      ['w_01', '2026-10-12T10:00:00.000Z'],
      ['w_02', '2026-10-13T10:00:00.000Z'],
    );
    const { app } = await run(records, '2026-10-14');
    await app.xpLog.setWeeklyGoal(2);
    expect(app.xpLog.state.weeklyGoal).toEqual({ goal: 2, seen: 2, met: true });

    const monday = await run(records, '2026-10-19');
    expect(monday.app.xpLog.state.weeklyGoal).toEqual({ goal: 2, seen: 0, met: false });
  });

  it('gives way to a Daily Goal set later, and «Без цілі» turns both off', async () => {
    const records = new Map<string, string>();
    const { app, time } = await run(records, '2026-10-14');
    await app.xpLog.setWeeklyGoal(50);
    time.advance(1000);
    await app.xpLog.setDailyGoal(10);
    expect(app.xpLog.state.weeklyGoal).toBeNull();
    expect(app.xpLog.state.dailyGoal).toMatchObject({ goal: 10 });

    time.advance(1000);
    await app.xpLog.setWeeklyGoal(30);
    time.advance(1000);
    await app.xpLog.setDailyGoal(null);
    expect(app.xpLog.state.weeklyGoal).toBeNull();
    expect(app.xpLog.state.dailyGoal).toBeNull();
  });

  it('makes a day with 5 XP an Active Day, whatever few Words it had', async () => {
    const records = earned(new Map(), 5, ...october(10, 13));
    const { app } = await run(records, '2026-10-10');
    await app.xpLog.setWeeklyGoal(350);

    const later = await run(records, '2026-10-14');
    expect(later.app.progress.state.streak).toBe(4);
  });

  it('earns Seen-Word XP for the first 5 new Words of a day past the week’s goal, so they keep the Streak', async () => {
    const records = new Map<string, string>();
    const { app, time } = await run(records, '2026-10-14');
    await app.xpLog.setWeeklyGoal(2);
    for (let count = 0; count < 7; count += 1) await look(app, time);

    // The first 5 earn (the week's goal is 2, today's Words that make 5 XP are 5); the rest none.
    expect(app.xpLog.state.today).toBe(5);
    expect(app.xpLog.days.active.has('2026-10-14')).toBe(true);
  });

  it('is written again after a Progress reset', async () => {
    const records = new Map<string, string>();
    const { app } = await run(records, '2026-10-14', [...ON, 'progressReset']);
    await app.xpLog.setWeeklyGoal(40);
    await app.xpLog.reset();

    expect(app.xpLog.state.weeklyGoal).toMatchObject({ goal: 40 });
  });

  it('leaves an app that knows no Weekly Goal with the same Active Days: it reads a day with no goal', async () => {
    const records = earned(new Map(), 5, ...october(10, 13));
    const { app } = await run(records, '2026-10-10');
    await app.xpLog.setWeeklyGoal(350);
    const kept: [string, XpRecord][] = xpRecords(records).flatMap(([key, value]) => {
      const parsed = XpRecordSchema.safeParse(value);
      return parsed.success ? [[key, parsed.data]] : [];
    });
    const rules = { reviewDailyCap: 10, dailyGoal: true };
    const withWeek = foldXpLog(kept, rules);
    // An older app's schema has no `week-goal`: the record does not parse there and is left out.
    const withoutWeek = foldXpLog(
      kept.filter(([, record]) => record.kind !== 'week-goal'),
      rules,
    );

    expect([...withoutWeek.active].sort()).toEqual([...withWeek.active].sort());
    expect(withoutWeek.goalOf('2026-10-13')).toBeUndefined();
  });
});

/** The Active Days of a Streak of `days` ending the day before yesterday of `today`, 5 XP each. */
const streakUpTo = (records: Map<string, string>, first: number, last: number) =>
  earned(records, 5, ...october(first, last));

describe('the Streak return', () => {
  it('offers a Streak of 3 or more that one missed day broke, the next day only', async () => {
    const records = streakUpTo(new Map(), 1, 23); // 23 days, then the 24th missed
    const { app } = await run(records, '2026-10-25');

    expect(app.progress.state.streak).toBe(0);
    expect(app.streakReturn.offer).toEqual({ streak: 23, missed: '2026-10-24' });

    const dayAfter = await run(records, '2026-10-26');
    expect(dayAfter.app.streakReturn.available).toBeUndefined();
  });

  it('brings the Streak back with a freeze record of the missed day under a return id, and no XP or Active Day for it', async () => {
    const records = streakUpTo(new Map(), 1, 23);
    const { app } = await run(records, '2026-10-25');

    expect(await app.streakReturn.accept()).toBe('returned');

    expect(app.progress.state.streak).toBe(23);
    expect(records.get('xp.streak-return-2026-10-24')).toBeDefined();
    expect(JSON.parse(records.get('xp.streak-return-2026-10-24') ?? '')).toMatchObject({
      kind: 'freeze',
      date: '2026-10-24',
    });
    expect(app.xpLog.dayOf('2026-10-24').xp).toBe(0);
    expect(app.xpLog.days.active.has('2026-10-24')).toBe(false);
    expect(app.streakReturn.available).toBeUndefined();
    // A day kept today adds to it.
    const later = await run(earned(records, 5, '2026-10-25'), '2026-10-25');
    expect(later.app.progress.state.streak).toBe(24);
  });

  it('offers nothing for a Streak under 3, for two missed days, or with the XP log off', async () => {
    expect((await run(streakUpTo(new Map(), 1, 2), '2026-10-04')).app.streakReturn.offer).toBe(
      undefined,
    );
    expect((await run(streakUpTo(new Map(), 1, 10), '2026-10-13')).app.streakReturn.offer).toBe(
      undefined,
    );
    const off = await run(streakUpTo(new Map(), 1, 10), '2026-10-12', ['dailyGoal']);
    expect(off.app.streakReturn.offer).toBeUndefined();
    expect(await off.app.streakReturn.accept()).toBe('refused');
  });

  it('returns at most once in any 30 days', async () => {
    const records = streakUpTo(new Map(), 1, 5);
    const first = await run(records, '2026-10-07');
    expect(await first.app.streakReturn.accept()).toBe('returned');
    // Kept again from the 7th, then a miss on the 20th, 14 days after the first missed day.
    earned(records, 5, ...october(7, 19));
    const second = await run(records, '2026-10-21');
    expect(second.app.streakReturn.available).toBeUndefined();
    expect(await second.app.streakReturn.accept()).toBe('refused');

    // A miss 30 days after the first missed day is offered again.
    const records2 = streakUpTo(new Map(), 1, 5);
    expect(await (await run(records2, '2026-10-07')).app.streakReturn.accept()).toBe('returned');
    earned(
      records2,
      5,
      ...october(7, 30),
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
    );
    const month = await run(records2, '2026-11-06');
    expect(month.app.streakReturn.available).toMatchObject({ missed: '2026-11-05' });
  });

  it('never offers one over a Break: a Break day keeps the Streak', async () => {
    const records = streakUpTo(new Map(), 1, 10);
    records.set(
      'xp.break-2026-10-11',
      JSON.stringify({
        kind: 'break',
        date: '2026-10-11',
        at: '2026-10-11T07:00:00.000Z',
        days: 1,
      }),
    );
    const { app } = await run(records, '2026-10-12', [...ON, 'streakBreak']);

    expect(app.progress.state.streak).toBe(10);
    expect(app.streakReturn.available).toBeUndefined();
  });

  it('shows the offer once on a device', async () => {
    const records = streakUpTo(new Map(), 1, 5);
    const { app } = await run(records, '2026-10-07');
    await app.streakReturn.shown('2026-10-06');

    expect(app.streakReturn.offer).toBeUndefined();
    expect(app.streakReturn.available).toMatchObject({ streak: 5 });
    expect((await run(records, '2026-10-07')).app.streakReturn.offer).toBeUndefined();
  });

  it('folds the returns of two devices into one record, by the id of the missed day', async () => {
    const phone = streakUpTo(new Map(), 1, 5);
    const tablet = new Map(phone);
    await (await run(phone, '2026-10-07')).app.streakReturn.accept();
    await (await run(tablet, '2026-10-07')).app.streakReturn.accept();
    // Sync merges the XP log as a union by key.
    const merged = new Map([...phone, ...tablet]);

    const returns = xpRecords(merged).filter(([key]) => key.includes('streak-return'));
    expect(returns).toHaveLength(1);
    expect((await run(merged, '2026-10-07')).app.progress.state.streak).toBe(5);
  });

  it('keeps the same Streak in an app that knows no Streak return: it reads a freeze of the missed day', () => {
    const active = new Set(october(1, 5));
    const frozen = new Set(['2026-10-06']);
    const breaks = new Map<string, number>();
    // The derivation of 1.0.1 is this one: a freeze record covers its day, with freezes off too.
    expect(
      deriveStreak({ activeDays: active, frozen, breaks, today: '2026-10-07', freezes: false }),
    ).toMatchObject({ streak: 5, freezesUsed: 0 });
  });
});

describe('«Показувати серію»', () => {
  const edition = testEdition({ isFeatureEnabled: () => true });

  it('hides the Streak everywhere and leaves every other counter, while the Streak keeps counting', () => {
    const hidden = countersShownOf({ edition, noCounters: false, streakShown: false });
    expect(hidden).toMatchObject({
      streak: false,
      statisticsStreak: false,
      widgetStreak: false,
      streakWarning: false,
      xpBar: true,
      widget: true,
      eveningNotifications: true,
      celebrations: true,
    });
  });

  it('is apart from «Без лічильників», which still hides the Streak with the rest', () => {
    expect(countersShownOf({ edition, noCounters: true, streakShown: true })).toMatchObject({
      streak: false,
      statisticsStreak: false,
      widgetStreak: false,
      streakWarning: false,
      xpBar: false,
    });
  });

  it('is on until the reader turns it off, and the setting is kept', async () => {
    const records = new Map<string, string>();
    const settings = createSettings({
      userState: await openUserState({ port: createMemoryUserStatePort(records) }),
      defaults: { theme: 'system', textSize: 'system', vibration: true, narratorVoice: 'anna' },
    });
    expect((await settings.read()).streakShown).toBe(true);

    await settings.update({ streakShown: false });
    expect((await settings.read()).streakShown).toBe(false);
    expect(records.get('settings.streakShown')).toBe('false');
  });
});
