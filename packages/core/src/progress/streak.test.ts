import { describe, expect, it } from 'vitest';

import {
  openComposition,
  type AnalyticsPort,
  type Composition,
  type FeatureSwitch,
} from '../index';
import { createMemoryContentPort } from '../testing';
import { fakeClock, seededRandom, settle, testEdition, word, analyticsInto } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

// Spec #1358 stories 25-28 and 85, ticket #1370, ADR 0066: the Active Day at
// 5 XP, the Streak and Best Streak derived by local date, and Streak freezes.

const content = createMemoryContentPort({ words: [word('w_one'), word('w_two')] });

const ALL_ON: readonly FeatureSwitch[] = ['xpLog', 'streakFreezes', 'analytics'];

/** One app run over the records, opened at nine in the morning in Kyiv on the date. */
async function run({
  records,
  on = ALL_ON,
  time = fakeClock('2026-10-14T09:00:00+03:00'),
}: {
  records: Map<string, string>;
  on?: readonly FeatureSwitch[];
  time?: ReturnType<typeof fakeClock>;
}) {
  const events: unknown[][] = [];
  const analytics: AnalyticsPort = {
    // The onboarding, which opens on a fresh user state, has events of its own.
    track: (event, properties) => {
      if (!event.startsWith('onboarding')) events.push([event, properties]);
    },
    stop: () => undefined,
  };
  const app = await openComposition({
    content,
    edition: testEdition({ isFeatureEnabled: (feature) => on.includes(feature) }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: time.clock,
    random: seededRandom(3),
    analytics: analyticsInto(analytics),
  });
  await settle();
  return { app, events, time };
}

const openOn = (records: Map<string, string>, date: string, on?: readonly FeatureSwitch[]) =>
  run({ records, time: fakeClock(`${date}T09:00:00+03:00`), ...(on === undefined ? {} : { on }) });

/** The XP log records of `amount` XP from a Game Round on each local date. */
function earned(records: Map<string, string>, amount: number, ...dates: string[]) {
  for (const date of dates) {
    records.set(
      `xp.seed-${date}`,
      JSON.stringify({
        kind: 'xp',
        date,
        at: `${date}T09:00:00.000Z`,
        source: 'game-round',
        amount,
      }),
    );
  }
  return records;
}

/** The local dates from `first` to `last`, both in, in October 2026. */
const october = (first: number, last: number) =>
  Array.from(
    { length: last - first + 1 },
    (_, index) => `2026-10-${String(first + index).padStart(2, '0')}`,
  );

/** Earns XP by answering Game Rounds right, 1 XP each, written as the Game writes them. */
async function earnRounds(app: Composition, rounds: number, records: Map<string, string>) {
  for (let round = 0; round < rounds; round += 1) {
    const award = app.xpLog.award({ source: 'game-round', mode: 'test', rarity: undefined });
    for (const [key, value] of award.changes) if (value !== undefined) records.set(key, value);
    award.commit();
  }
  await settle();
}

/** The local dates the freeze-consumed records of the XP log cover. */
const frozenDays = (records: ReadonlyMap<string, string>) =>
  [...records]
    .filter(([key]) => key.startsWith('xp.'))
    .map(([, value]) => JSON.parse(value) as { kind: string; date: string })
    .filter(({ kind }) => kind === 'freeze')
    .map(({ date }) => date)
    .sort();

describe('the Active Day', () => {
  it('needs exactly 5 XP on a local date: 4 make none, the 5th makes it', async () => {
    const records = new Map<string, string>();
    const { app } = await run({ records });
    expect(app.progress.state.streak).toBe(0);

    await earnRounds(app, 4, records);
    expect(app.progress.state.streak).toBe(0);

    await earnRounds(app, 1, records);
    expect(app.progress.state).toMatchObject({ streak: 1, bestStreak: 1 });
  });

  it('counts the XP of each side of midnight on its own local date', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-14T23:58:00+03:00');
    const { app } = await run({ records, time });
    await earnRounds(app, 4, records);

    time.set('2026-10-15T00:01:00+03:00');
    await app.resume();
    await earnRounds(app, 4, records);
    expect(app.progress.state.streak).toBe(0);

    await earnRounds(app, 1, records);
    expect(app.progress.state).toMatchObject({ streak: 1, bestStreak: 1 });
  });

  it('keeps the local date of the time zone the XP was earned in', async () => {
    const records = new Map<string, string>();
    // 01:00 on 2026-10-15 in Kyiv is still 18:00 on 2026-10-14 in New York.
    const time = fakeClock('2026-10-15T01:00:00+03:00', 'America/New_York');
    const { app } = await run({ records, time });
    await earnRounds(app, 5, records);

    expect(app.progress.state.streak).toBe(1);
    const xp = [...records].filter(([key]) => key.startsWith('xp.'));
    expect(xp.map(([, value]) => (JSON.parse(value) as { date: string }).date)).toEqual(
      Array.from({ length: 5 }, () => '2026-10-14'),
    );
  });

  it('keeps the Active Days recorded before 1.0, and opening the app records none', async () => {
    const records = new Map([
      ['activeDays.2026-10-12', 'true'],
      ['activeDays.2026-10-13', 'true'],
    ]);
    const { app } = await run({ records });
    expect(app.progress.state.streak).toBe(2);
    expect(records.has('activeDays.2026-10-14')).toBe(false);

    await earnRounds(app, 5, records);
    expect(app.progress.state).toMatchObject({ streak: 3, bestStreak: 3 });
  });
});

describe('the Streak and its freezes', () => {
  it('starts a new reader with 2 freezes', async () => {
    const { app } = await run({ records: new Map() });

    expect(app.progress.state).toMatchObject({ streak: 0, bestStreak: 0, freezesHeld: 2 });
  });

  it('emits «freeze used» for each of two missed days with the freezes held after that one', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 12));
    const { app, events } = await openOn(records, '2026-10-15');

    expect(app.progress.state).toMatchObject({ streak: 3, freezesHeld: 0 });
    expect(frozenDays(records)).toEqual(['2026-10-13', '2026-10-14']);
    expect(events).toEqual([
      ['freezeUsed', { freezesHeld: 1 }],
      ['freezeUsed', { freezesHeld: 0 }],
    ]);
  });

  it('covers a missed day with a held freeze, appends its record and emits «freeze used»', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 12));
    const { app, events } = await openOn(records, '2026-10-14');

    expect(app.progress.state).toMatchObject({ streak: 3, bestStreak: 3, freezesHeld: 1 });
    expect(frozenDays(records)).toEqual(['2026-10-13']);
    expect(events).toEqual([['freezeUsed', { freezesHeld: 1 }]]);

    // Today's 5 XP adds to the Streak the freeze kept.
    const today = await openOn(records, '2026-10-14');
    await earnRounds(today.app, 5, records);
    expect(today.app.progress.state).toMatchObject({ streak: 4, freezesHeld: 1 });
    expect(today.events).toEqual([]);
  });

  it('counts the days freezes saved in the current Streak', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(8, 9));
    await openOn(records, '2026-10-11');
    earned(records, 5, ...october(11, 12));
    const { app } = await openOn(records, '2026-10-14');

    // 2026-10-10 and 2026-10-13 were each covered by a freeze.
    expect(app.progress.state).toMatchObject({ streak: 4, freezesHeld: 0, freezesUsed: 2 });
    const again = await openOn(records, '2026-10-14');
    expect(again.app.progress.state).toMatchObject({ freezesUsed: 2 });
  });

  it('counts no day a freeze saved before the Streak broke', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(1, 3), ...october(10, 13));
    records.set(
      'xp.freeze-2026-10-04',
      JSON.stringify({ kind: 'freeze', date: '2026-10-04', at: '2026-10-04T07:00:00.000Z' }),
    );
    const { app } = await openOn(records, '2026-10-14');

    expect(app.progress.state).toMatchObject({ streak: 4, freezesUsed: 0 });
  });

  it('counts no saved day with the freezes off, though a recorded freeze keeps the Streak', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 12));
    records.set(
      'xp.freeze-2026-10-13',
      JSON.stringify({ kind: 'freeze', date: '2026-10-13', at: '2026-10-13T07:00:00.000Z' }),
    );
    const { app } = await openOn(records, '2026-10-14', ['xpLog']);

    expect(app.progress.state).toMatchObject({ streak: 3, freezesHeld: 0, freezesUsed: 0 });
  });

  it('covers two missed days with the 2 freezes of the start', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 11));
    const { app } = await openOn(records, '2026-10-14');

    expect(app.progress.state).toMatchObject({ streak: 2, freezesHeld: 0 });
    expect(frozenDays(records)).toEqual(['2026-10-12', '2026-10-13']);
  });

  it('adds a freeze for every 7 Streak days and holds at most 2', async () => {
    // A freeze covers 2026-10-04; the 7th Streak day, 2026-10-08, gives it back.
    const records = earned(new Map<string, string>(), 5, ...october(1, 3));
    await openOn(records, '2026-10-05');
    expect(frozenDays(records)).toEqual(['2026-10-04']);
    earned(records, 5, ...october(5, 8));
    expect((await openOn(records, '2026-10-09')).app.progress.state).toMatchObject({
      streak: 7,
      freezesHeld: 2,
    });

    // The 14th Streak day adds none above 2: three missed days are more than the freezes held.
    earned(records, 5, ...october(9, 15));
    expect((await openOn(records, '2026-10-16')).app.progress.state).toMatchObject({
      streak: 14,
      freezesHeld: 2,
    });
    const { app, events } = await openOn(records, '2026-10-19');
    expect(app.progress.state).toMatchObject({ streak: 0, bestStreak: 14, freezesHeld: 2 });
    expect(frozenDays(records)).toEqual(['2026-10-04']);
    expect(events).toEqual([['streakBroken', { streak: 14 }]]);
  });

  it('resets the Streak on a missed day with no freeze, with no repair, and reports it once', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(1, 3));
    await openOn(records, '2026-10-06'); // 2026-10-04 and 05: both freezes.
    earned(records, 5, '2026-10-06');
    const { app, events } = await openOn(records, '2026-10-08'); // 2026-10-07: none left.

    expect(app.progress.state).toMatchObject({ streak: 0, bestStreak: 4, freezesHeld: 0 });
    expect(events).toEqual([['streakBroken', { streak: 4 }]]);

    const again = await openOn(records, '2026-10-08');
    expect(again.events).toEqual([]);
    await earnRounds(again.app, 5, records);
    expect(again.app.progress.state).toMatchObject({ streak: 1, bestStreak: 4 });
  });

  it('resets on a missed day and holds none with the streakFreezes switch off', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 12));
    const { app } = await openOn(records, '2026-10-14', ['xpLog', 'analytics']);

    expect(app.progress.state).toMatchObject({ streak: 0, bestStreak: 3, freezesHeld: 0 });
    expect(frozenDays(records)).toEqual([]);
  });

  it('emits no event with «Ділитися анонімною статистикою» off', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 12));
    records.set('settings.shareCounters', 'false');
    const { app, events } = await openOn(records, '2026-10-14');

    expect(app.progress.state.freezesHeld).toBe(1);
    expect(events).toEqual([]);
  });
});

// Ticket #1371, ADR 0066: a Break of up to 7 days, once every 30 days, free.
// App pass 06.12, bug 29: the device clock set a day back, by hand or by a flight west.
describe('the clock set back a day', () => {
  it('never shrinks the Best Streak: an Active Day ahead of today still counts in it', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(11, 14));
    expect((await openOn(records, '2026-10-14')).app.progress.state).toMatchObject({
      streak: 4,
      bestStreak: 4,
    });

    const { app } = await openOn(records, '2026-10-13');

    expect(app.progress.state).toMatchObject({ streak: 3, bestStreak: 4 });
  });

  it('counts a Best Streak that lies whole ahead of today, and breaks it at a missed day there', async () => {
    const records = earned(
      new Map<string, string>(),
      5,
      '2026-10-10',
      ...october(13, 15),
      '2026-10-17',
    );

    const { app } = await openOn(records, '2026-10-11');

    expect(app.progress.state).toMatchObject({ bestStreak: 3 });
  });

  it('shows an Active Day ahead of today as an Active Day in the calendar, not as a day still to come', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(11, 14));

    const { app } = await openOn(records, '2026-10-13', [...ALL_ON, 'activeDaysCalendar']);

    expect(
      app.progress
        .lastWeek()
        .map(({ day, state }) => [day, state])
        .slice(-2),
    ).toEqual([
      [12, 'active'],
      [13, 'today'],
    ]);
    const days = app.progress.calendar().flat();
    expect(days.find(({ date }) => date === '2026-10-14')?.state).toBe('active');
    expect(days.find(({ date }) => date === '2026-10-15')?.state).toBe('future');
  });
});

describe('the Break', () => {
  const BREAK_ON: readonly FeatureSwitch[] = [...ALL_ON, 'streakBreak'];

  /** The Break-started records of the XP log: start date and length. */
  const breaks = (records: ReadonlyMap<string, string>) =>
    [...records]
      .filter(([key]) => key.startsWith('xp.'))
      .map(([, value]) => JSON.parse(value) as { kind: string; date: string; days?: number })
      .filter(({ kind }) => kind === 'break')
      .map(({ date, days }) => ({ date, days }));

  it('keeps the Streak through its days and adds none, then counts on', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    const { app, events } = await openOn(records, '2026-10-14', BREAK_ON);
    expect(app.streakBreak.state).toEqual({ kind: 'available', longest: 7 });

    expect(await app.streakBreak.start(7)).toBe('started');
    expect(breaks(records)).toEqual([{ date: '2026-10-14', days: 7 }]);
    expect(app.streakBreak.state).toMatchObject({ kind: 'running', lastDay: '2026-10-20' });
    expect(events).toEqual([['breakStarted', { days: 7 }]]);

    // The 7 Break days, 14 to 20 October, keep the 4 Streak days and add none.
    const after = await openOn(records, '2026-10-21', BREAK_ON);
    expect(after.app.progress.state).toMatchObject({ streak: 4, bestStreak: 4, freezesHeld: 2 });
    expect(frozenDays(records)).toEqual([]);
    expect(after.events).toEqual([]);
    await earnRounds(after.app, 5, records);
    expect(after.app.progress.state).toMatchObject({ streak: 5, bestStreak: 5 });
  });

  it('adds no Active Day inside it and counts on after it', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    const first = await openOn(records, '2026-10-14', BREAK_ON);
    await first.app.streakBreak.start(7);
    await earnRounds(first.app, 5, records);
    expect(first.app.progress.state).toMatchObject({ streak: 4, bestStreak: 4, freezesHeld: 2 });

    const inside = await openOn(records, '2026-10-16', BREAK_ON);
    await earnRounds(inside.app, 5, records);
    expect(inside.app.progress.state).toMatchObject({ streak: 4, bestStreak: 4, freezesHeld: 2 });

    const after = await openOn(records, '2026-10-21', BREAK_ON);
    await earnRounds(after.app, 5, records);
    expect(after.app.progress.state).toMatchObject({ streak: 5, bestStreak: 5 });
  });

  // QA 10.12: a Break started on a day already an Active Day took that day out of the Streak.
  it('keeps its first day in the Streak when that day was an Active Day before it started', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(11, 13));
    const { app, time } = await openOn(records, '2026-10-14', BREAK_ON);
    await earnRounds(app, 5, records);
    expect(app.progress.state).toMatchObject({ streak: 4, bestStreak: 4 });

    time.advance(60_000);
    expect(await app.streakBreak.start(5)).toBe('started');
    expect(app.progress.state).toMatchObject({ streak: 4, bestStreak: 4, freezesHeld: 2 });
    expect(app.progress.lastWeek().at(-1)).toMatchObject({ state: 'today', active: true });
    const state = app.streakBreak.state;
    if (state.kind !== 'running') throw new Error('The Break does not run');
    // QA 10.12: the 5 days chosen run from tomorrow, and the days left count those same days.
    expect(state).toMatchObject({ firstDay: '2026-10-15', lastDay: '2026-10-19', daysLeft: 5 });
    expect(state.strip.slice(-7).map(({ day, state }) => [day, state])).toEqual([
      [14, 'today'],
      [15, 'break'],
      [16, 'break'],
      [17, 'break'],
      [18, 'break'],
      [19, 'break'],
      [20, 'future'],
    ]);

    const inside = await openOn(records, '2026-10-17', BREAK_ON);
    expect(inside.app.streakBreak.state).toMatchObject({
      kind: 'running',
      firstDay: '2026-10-15',
      lastDay: '2026-10-19',
      daysLeft: 3,
      nextStart: '2026-10-20',
    });

    // 15 to 19 October bridge the 4 Streak days of 11 to 14 October and add none.
    const after = await openOn(records, '2026-10-20', BREAK_ON);
    expect(after.app.progress.state).toMatchObject({ streak: 4, bestStreak: 4, freezesHeld: 2 });
    expect(frozenDays(records)).toEqual([]);
    // Its 5 days are what it spends of the 7 in any 30 days.
    expect(after.app.streakBreak.state).toEqual({ kind: 'available', longest: 2 });
  });

  // QA 10.12: the Profile calendar drew the days of a Break just started as days still to come.
  it('tells Progress subscribers once it starts, so the calendar shows its days', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(11, 13));
    const { app, time } = await openOn(records, '2026-10-14', [...BREAK_ON, 'activeDaysCalendar']);
    await earnRounds(app, 5, records);
    time.advance(60_000);
    const before = app.progress.state;
    let told = 0;
    app.progress.subscribe(() => {
      told += 1;
    });

    expect(await app.streakBreak.start(3)).toBe('started');
    expect(told).toBeGreaterThan(0);
    expect(app.progress.state).not.toBe(before);
    const days = app.progress.calendar().flat();
    expect(
      ['2026-10-15', '2026-10-16', '2026-10-17'].map(
        (date) => days.find((day) => day.date === date)?.state,
      ),
    ).toEqual(['break', 'break', 'break']);
  });

  // QA 10.12: the Profile calendar drew today as today, not as a Break day, while the Break screen counted it.
  it('draws today in the calendar as a Break day while it is one, as the Break strip does', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    const { app } = await openOn(records, '2026-10-14', [...BREAK_ON, 'activeDaysCalendar']);
    expect(await app.streakBreak.start(3)).toBe('started');
    const today = () =>
      app.progress
        .calendar()
        .flat()
        .find(({ date }) => date === '2026-10-14');

    expect(app.streakBreak.state).toMatchObject({ kind: 'running', daysLeft: 3 });
    expect(today()?.state).toBe('break');
    expect(app.progress.lastWeek().at(-1)?.state).toBe('break');

    const inside = await openOn(records, '2026-10-15', [...BREAK_ON, 'activeDaysCalendar']);
    expect(
      inside.app.progress
        .calendar()
        .flat()
        .find(({ date }) => date === '2026-10-15')?.state,
    ).toBe('break');
  });

  it('gives both dates and the 14-day strip at once while it runs, across a month', async () => {
    // Active 24 to 26 October, 27 covered by a freeze, then a 5-day Break from 28 October to 1 November.
    const records = earned(new Map<string, string>(), 5, ...october(24, 26));
    const { app } = await openOn(records, '2026-10-28', BREAK_ON);
    await app.streakBreak.start(5);

    const inside = await openOn(records, '2026-10-30', BREAK_ON);
    const state = inside.app.streakBreak.state;
    expect(state).toMatchObject({
      kind: 'running',
      firstDay: '2026-10-28',
      lastDay: '2026-11-01',
      // The day after it: 5 Break days leave 2 in the 30 days.
      nextStart: '2026-11-02',
      // 30 October to 1 November, today included.
      daysLeft: 3,
    });
    if (state.kind !== 'running') throw new Error('The Break does not run');
    // The 14 days ending the day after the Break's last day: 20 October to 2 November.
    expect(state.strip.map(({ day, month, state }) => [month, day, state])).toEqual([
      [10, 20, 'missed'],
      [10, 21, 'missed'],
      [10, 22, 'missed'],
      [10, 23, 'missed'],
      [10, 24, 'active'],
      [10, 25, 'active'],
      [10, 26, 'active'],
      [10, 27, 'frozen'],
      [10, 28, 'break'],
      [10, 29, 'break'],
      [10, 30, 'break'],
      [10, 31, 'break'],
      [11, 1, 'break'],
      [11, 2, 'future'],
    ]);
  });

  it('drops a record of over 7 days from storage or Sync: it bridges nothing and runs not', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    records.set(
      'xp.seed-break',
      JSON.stringify({
        kind: 'break',
        date: '2026-10-14',
        at: '2026-10-14T06:00:00.000Z',
        days: 30,
      }),
    );

    const { app } = await openOn(records, '2026-10-25', BREAK_ON);
    expect(app.progress.state).toMatchObject({ streak: 0, bestStreak: 4 });
    expect(app.streakBreak.state).toEqual({ kind: 'available', longest: 7 });
  });

  it('keeps nothing after its last day: a missed day then takes a freeze or resets', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    await (await openOn(records, '2026-10-14', BREAK_ON)).app.streakBreak.start(2);

    const coveredByFreeze = await openOn(records, '2026-10-17', BREAK_ON);
    expect(coveredByFreeze.app.progress.state).toMatchObject({ streak: 4, freezesHeld: 1 });
    expect(frozenDays(records)).toEqual(['2026-10-16']);

    const reset = await openOn(records, '2026-10-20', BREAK_ON);
    expect(reset.app.progress.state).toMatchObject({ streak: 0, bestStreak: 4 });
  });

  it('refuses a second Break within 30 days once its 7 days are spent and allows one as the first days leave the 30 days', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    await (await openOn(records, '2026-10-14', BREAK_ON)).app.streakBreak.start(3);
    await (await openOn(records, '2026-10-20', BREAK_ON)).app.streakBreak.start(4);

    const within = await openOn(records, '2026-11-12', BREAK_ON);
    expect(within.app.streakBreak.state).toEqual({ kind: 'waiting', nextStart: '2026-11-13' });
    expect(await within.app.streakBreak.start(1)).toBe('refused');
    expect(within.events.filter(([event]) => event === 'breakStarted')).toEqual([]);
    expect(breaks(records)).toEqual([
      { date: '2026-10-14', days: 3 },
      { date: '2026-10-20', days: 4 },
    ]);

    const running = await openOn(records, '2026-10-15', BREAK_ON);
    expect(running.app.streakBreak.state).toMatchObject({ kind: 'running', lastDay: '2026-10-16' });
    expect(await running.app.streakBreak.start(1)).toBe('refused');

    // 14 October has left the 30 days; 15, 16 and 20 to 23 October leave them as a Break of 3 runs.
    const later = await openOn(records, '2026-11-13', BREAK_ON);
    expect(later.app.streakBreak.state).toEqual({ kind: 'available', longest: 3 });
    expect(await later.app.streakBreak.start(4)).toBe('refused');
    expect(await later.app.streakBreak.start(1)).toBe('started');
    expect(breaks(records)).toHaveLength(3);
  });

  it('holds 7 Break days in any 30 days in a row, so a Break across the 30 days from the first one runs no further', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    await (await openOn(records, '2026-10-14', BREAK_ON)).app.streakBreak.start(1);
    // The 30th day from the first Break: 14 October is out of the 30 days that end on the Break's last day.
    const edge = await openOn(records, '2026-11-12', BREAK_ON);
    expect(edge.app.streakBreak.state).toEqual({ kind: 'available', longest: 7 });
    expect(await edge.app.streakBreak.start(6)).toBe('started');

    const running = await openOn(records, '2026-11-13', BREAK_ON);
    // The next Break can start the day after this one, not inside it.
    expect(running.app.streakBreak.state).toMatchObject({
      kind: 'running',
      lastDay: '2026-11-17',
      nextStart: '2026-11-18',
    });

    // 12 to 17 November are 6 of the 30 days that end on 18 November: one day is left.
    const after = await openOn(records, '2026-11-18', BREAK_ON);
    expect(after.app.streakBreak.state).toEqual({ kind: 'available', longest: 1 });
    expect(await after.app.streakBreak.start(2)).toBe('refused');
    expect(await after.app.streakBreak.start(1)).toBe('started');

    const spent = await openOn(records, '2026-11-19', BREAK_ON);
    expect(spent.app.streakBreak.state).toEqual({ kind: 'waiting', nextStart: '2026-12-12' });
  });

  // «Завершити перерву» ends it early and its unused days come back.
  it('ends early: today counts again and the days not used come back for a later Break', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    await (await openOn(records, '2026-10-14', BREAK_ON)).app.streakBreak.start(7);

    const back = await openOn(records, '2026-10-16', BREAK_ON);
    expect(await back.app.streakBreak.end()).toBe('ended');
    // 14 and 15 October were Break days; 5 of the 7 are left in the 30 days.
    expect(back.app.streakBreak.state).toEqual({ kind: 'available', longest: 5 });
    await earnRounds(back.app, 5, records);
    expect(back.app.progress.state).toMatchObject({ streak: 5, freezesHeld: 2 });

    // 17 October is no Break day any more: missing it takes a freeze.
    const later = await openOn(records, '2026-10-19', BREAK_ON);
    expect(later.app.progress.state).toMatchObject({ streak: 5, freezesHeld: 0 });
    expect(frozenDays(records)).toEqual(['2026-10-17', '2026-10-18']);
    expect(await later.app.streakBreak.start(6)).toBe('refused');
    expect(await later.app.streakBreak.start(5)).toBe('started');
    expect(later.app.streakBreak.state).toMatchObject({ kind: 'running', lastDay: '2026-10-23' });
  });

  it('gives all 7 days back when ended on its first day, and can start again that day', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    const { app, time } = await openOn(records, '2026-10-14', BREAK_ON);
    await app.streakBreak.start(3);

    time.advance(60_000);
    expect(await app.streakBreak.end()).toBe('ended');
    expect(app.streakBreak.state).toEqual({ kind: 'available', longest: 7 });
    time.advance(60_000);
    expect(await app.streakBreak.start(2)).toBe('started');
    expect(app.streakBreak.state).toMatchObject({ kind: 'running', lastDay: '2026-10-15' });

    const reopened = await openOn(records, '2026-10-15', BREAK_ON);
    expect(reopened.app.streakBreak.state).toMatchObject({
      kind: 'running',
      lastDay: '2026-10-15',
    });
  });

  it('holds the earlier end of two devices that ended the same Break on different days', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    const at = '2026-10-14T06:00:00.000Z';
    records.set(
      'xp.seed-break',
      JSON.stringify({ kind: 'break', date: '2026-10-14', at, days: 7 }),
    );
    for (const date of ['2026-10-17', '2026-10-16']) {
      records.set(
        `xp.seed-end-${date}`,
        JSON.stringify({
          kind: 'break-end',
          date,
          at: `${date}T06:00:00.000Z`,
          start: '2026-10-14',
          startedAt: at,
        }),
      );
    }

    const { app } = await openOn(records, '2026-10-16', BREAK_ON);
    expect(app.streakBreak.state).toEqual({ kind: 'available', longest: 5 });
  });

  it('refuses to end with no Break running, with nothing written', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    const { app } = await openOn(records, '2026-10-14', BREAK_ON);
    const before = records.size;

    expect(await app.streakBreak.end()).toBe('refused');
    expect(records.size).toBe(before);
  });

  it('refuses a length of none or over 7 days', async () => {
    const records = new Map<string, string>();
    const { app } = await openOn(records, '2026-10-14', BREAK_ON);

    for (const days of [0, 8, 2.5]) expect(await app.streakBreak.start(days)).toBe('refused');
    expect(breaks(records)).toEqual([]);
  });

  it('is off with the streakBreak switch off: none starts and a missed day counts as before', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    const { app } = await openOn(records, '2026-10-14', ALL_ON);
    expect(app.streakBreak.state).toEqual({ kind: 'off' });
    expect(await app.streakBreak.start(3)).toBe('refused');
    expect(breaks(records)).toEqual([]);

    const later = await openOn(records, '2026-10-18', ALL_ON);
    expect(later.app.progress.state).toMatchObject({ streak: 0, bestStreak: 4 });
  });

  it('is off with the XP log off', async () => {
    const { app } = await openOn(new Map(), '2026-10-14', ['streakBreak', 'streakFreezes']);
    expect(app.streakBreak.state).toEqual({ kind: 'off' });
    expect(await app.streakBreak.start(3)).toBe('refused');
  });

  it('emits no event with «Ділитися анонімною статистикою» off', async () => {
    const records = earned(new Map<string, string>(), 5, ...october(10, 13));
    records.set('settings.shareCounters', 'false');
    const { app, events } = await openOn(records, '2026-10-14', BREAK_ON);

    expect(await app.streakBreak.start(2)).toBe('started');
    expect(events).toEqual([]);
  });
});
