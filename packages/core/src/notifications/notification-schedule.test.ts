import { describe, expect, it, vi } from 'vitest';

import type { FeatureSwitch } from '@slovo/contracts';

import {
  openComposition,
  WORD_NOTIFICATIONS_A_DAY_AT_MOST,
  type Composition,
  type PlannedNotification,
} from '../index';
import {
  createFakeNotificationScheduler,
  createMemoryContentPort,
  type FakeNotificationScheduler,
} from '../testing';
import { fakeClock, testEdition, word } from '../test-support';
import type { Clock } from '../ports';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { PENDING_NOTIFICATIONS_AT_MOST } from './notification-plan';
import { evenTimes } from './notification-schedule';

/** A Wednesday morning, before the first time of the day. */
const start = '2026-10-14T08:00:00+03:00';

const manyWords = Array.from({ length: 300 }, (_, index) =>
  word(`w_${String(index).padStart(3, '0')}`),
);

/** The Daily Goal set before the plan, so every evening has the goal not met to say. */
const goalSet: [string, string] = [
  'xp.word-goal-2026-10-01',
  JSON.stringify({
    kind: 'word-goal',
    date: '2026-10-01',
    at: '2026-10-01T06:00:00.000Z',
    goal: 10,
  }),
];

async function run({
  records = new Map<string, string>(),
  politePause = false,
  switchedOff = [],
  clock = fakeClock(start).clock,
  scheduler = createFakeNotificationScheduler(),
}: {
  records?: Map<string, string>;
  politePause?: boolean;
  switchedOff?: readonly FeatureSwitch[];
  clock?: Clock;
  scheduler?: FakeNotificationScheduler;
} = {}) {
  const app: Composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
      words: manyWords,
    }),
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        !switchedOff.includes(feature) && (politePause || feature !== 'politePause'),
      userSettingDefaults: {
        mix: { categoryIds: ['test'] },
        notificationTimes: ['09:00', '19:00'],
      },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock,
    random: { next: () => 0.25 },
    scheduling: {
      scheduler,
      ellipsis: '…',
      titles: ['{word}'],
      farewell: 'Пауза',
      streakWarning: 'Серія',
      goalNotMet: 'Ціль',
      noWordToday: 'Ще без слова',
    },
  });
  const plan = (): readonly PlannedNotification[] => scheduler.plan ?? [];
  const words = () => plan().filter((notification) => notification.kind === 'word');
  return { app, plan, words, records };
}

const at = ({ date, time }: PlannedNotification) => `${date}T${time}`;

/** When the notifications that come at once are of. */
const atOnce = (plan: readonly PlannedNotification[]) =>
  plan.filter((notification) => notification.atOnce).map(at);

describe('the Word times of a day', () => {
  it('split the time from the first to the last evenly, rounded to 5 minutes', () => {
    expect(evenTimes(3, '09:00', '20:30')).toEqual(['09:00', '14:45', '20:30']);
    expect(evenTimes(3, '09:00', '20:07')).toEqual(['09:00', '14:35', '20:07']);
    expect(evenTimes(4, '08:00', '09:00')).toEqual(['08:00', '08:20', '08:40', '09:00']);
  });

  it('are the first alone with one a day, and leave out a time the rounding puts on another', () => {
    expect(evenTimes(1, '09:00', '20:30')).toEqual(['09:00']);
    expect(evenTimes(5, '09:00', '09:10')).toEqual(['09:00', '09:05', '09:10']);
  });
});

// ADR 0243: «Сповіщення» on one screen.
describe('the schedule of the notifications', () => {
  it("opens a reader's old times unchanged: one Word a day at the first, the Reminder at the last", async () => {
    const records = new Map([['notifications.times', JSON.stringify(['08:15', '21:00'])]]);
    const { app } = await run({ records });

    expect(app.notifications.state.schedule).toEqual({
      count: 1,
      first: '08:15',
      last: '20:30',
      times: ['08:15'],
      days: [1, 2, 3, 4, 5, 6, 7],
      sources: ['new'],
      reminder: { on: true, time: '21:00' },
    });
    expect(app.notifications.state.times).toEqual({ kind: 'on', word: '08:15', reminder: '21:00' });
    // Nothing of the schedule is written until the reader changes it.
    expect(records.get('notifications.times')).toBe(JSON.stringify(['08:15', '21:00']));
    expect(records.has('notifications.schedule')).toBe(false);
  });

  it('brings the Words at every time of the day, and plans again quietly after each change', async () => {
    const { app, words } = await run();

    await app.notifications.keepTime('last', '20:30');
    expect(await app.notifications.setCount(3)).toBeUndefined();

    expect(app.notifications.state.schedule.times).toEqual(['09:00', '14:45', '20:30']);
    expect(words().slice(0, 4).map(at)).toEqual([
      '2026-10-14T09:00',
      '2026-10-14T14:45',
      '2026-10-14T20:30',
      '2026-10-15T09:00',
    ]);
    expect(new Set(words().map((one) => one.wordId)).size).toBe(words().length);
  });

  it('keeps the first before the last while more than one come a day', async () => {
    const { app } = await run();
    await app.notifications.setCount(2);

    expect(await app.notifications.keepTime('last', '08:00')).toBe('order');
    expect(await app.notifications.keepTime('word', '21:00')).toBe('order');
    expect(app.notifications.state.schedule.times).toEqual(['09:00', '20:30']);
  });

  it("stays within the device's 64 pending notifications at the most a day, yet reaches 5 days ahead", async () => {
    for (const politePause of [false, true]) {
      const { app, plan } = await run({ records: new Map([goalSet]), politePause });
      await app.notifications.keepTime('word', '07:00');
      await app.notifications.keepTime('last', '22:00');
      await app.notifications.setCount(WORD_NOTIFICATIONS_A_DAY_AT_MOST);

      expect(plan()).toHaveLength(PENDING_NOTIFICATIONS_AT_MOST);
      expect(plan().filter(({ kind }) => kind === 'evening').length).toBeGreaterThan(0);
      expect(plan().some(({ kind }) => kind === 'farewell')).toBe(politePause);
      const reached = plan()
        .filter(({ kind }) => kind !== 'farewell')
        .map(({ date }) => date)
        .sort()
        .at(-1);
      expect(reached !== undefined && reached >= '2026-10-19').toBe(true);
    }
  });

  it('brings the Word notifications only on the days that are on, and the Reminder every day', async () => {
    const { app, plan, words } = await run({ records: new Map([goalSet]) });
    for (const day of [1, 2, 4, 5, 6, 7] as const) {
      expect(await app.notifications.toggleDay(day)).toBeUndefined();
    }

    expect(app.notifications.state.schedule.days).toEqual([3]);
    expect(await app.notifications.toggleDay(3)).toBe('last');
    expect(new Set(words().map(({ date }) => new Date(`${date}T12:00:00Z`).getUTCDay()))).toEqual(
      new Set([3]),
    );
    const evenings = plan().filter(({ kind }) => kind === 'evening');
    expect(evenings.slice(0, 2).map(at)).toEqual(['2026-10-14T19:00', '2026-10-15T19:00']);
  });

  // The owner picked 15:43 at 15:43 and nothing came (build 1.1.0 (18), 27.12).
  it('brings today a time picked in its own minute, and a time already gone tomorrow', async () => {
    for (const politePause of [false, true]) {
      const clock = fakeClock('2026-10-14T15:43:05+03:00').clock;
      const { app, plan, words } = await run({
        records: new Map([goalSet]),
        politePause,
        clock,
      });

      await app.notifications.keepTime('word', '15:43');
      expect(words().slice(0, 2).map(at)).toEqual(['2026-10-14T15:43', '2026-10-15T15:43']);
      expect(atOnce(plan())).toEqual(['2026-10-14T15:43']);

      await app.notifications.keepTime('word', '15:42');
      expect(words().slice(0, 1).map(at)).toEqual(['2026-10-15T15:42']);

      await app.notifications.keepTime('reminder', '15:43');
      expect(plan().slice(0, 1).map(at)).toEqual(['2026-10-14T15:43']);
      expect(plan()[0]?.kind).toBe('evening');
      expect(atOnce(plan())).toEqual(['2026-10-14T15:43']);
    }
  });

  it('brings a time picked in its own minute as the last of a day', async () => {
    const { app, words } = await run({ clock: fakeClock('2026-10-14T15:43:05+03:00').clock });
    await app.notifications.setCount(5);

    await app.notifications.keepTime('last', '15:43');

    expect(words().slice(0, 2).map(at)).toEqual(['2026-10-14T15:43', '2026-10-15T09:00']);
  });

  it('brings today a time picked just before its minute, though the change waits its turn past it', async () => {
    const time = fakeClock('2026-10-14T15:42:59+03:00');
    const { app, words } = await run({ clock: time.clock });

    const picked = app.notifications.keepTime('word', '15:43');
    time.set('2026-10-14T15:43:01+03:00');
    await picked;

    expect(words().slice(0, 1).map(at)).toEqual(['2026-10-14T15:43']);
  });

  it('brings a time picked in its own minute once: the next plan leaves it out', async () => {
    const { app, words } = await run({ clock: fakeClock('2026-10-14T15:43:05+03:00').clock });
    await app.notifications.keepTime('word', '15:43');

    await app.notifications.setSound(false);

    expect(words().slice(0, 1).map(at)).toEqual(['2026-10-15T15:43']);
  });

  it('brings a time picked a moment before its minute once, though the next plan comes before it too', async () => {
    const time = fakeClock('2026-10-14T15:42:59.300+03:00');
    const { app, plan, words } = await run({ clock: time.clock });

    await app.notifications.keepTime('word', '15:43');
    // Too close to its minute for the device to be told of it in time.
    expect(words().slice(0, 2).map(at)).toEqual(['2026-10-14T15:43', '2026-10-15T15:43']);
    expect(atOnce(plan())).toEqual(['2026-10-14T15:43']);

    time.advance(200);
    await app.notifications.setSound(false);
    expect(words().slice(0, 1).map(at)).toEqual(['2026-10-15T15:43']);
  });

  it('leaves a time picked well before its minute, and one of a plan nobody picked for, to its minute', async () => {
    const time = fakeClock('2026-10-14T15:42:30+03:00');
    const { app, plan, words } = await run({ clock: time.clock });

    await app.notifications.keepTime('word', '15:43');
    expect(words().slice(0, 1).map(at)).toEqual(['2026-10-14T15:43']);
    expect(atOnce(plan())).toEqual([]);

    time.set('2026-10-14T15:42:59.300+03:00');
    await app.notifications.setSound(false);
    expect(words().slice(0, 1).map(at)).toEqual(['2026-10-14T15:43']);
    expect(atOnce(plan())).toEqual([]);
  });

  it('plans again without a Word hidden after a refused time, and after the ask for permission', async () => {
    // Past the first time of the day.
    const { app, words } = await run({ clock: fakeClock('2026-10-14T10:00:00+03:00').clock });
    await app.notifications.setCount(2);
    const changes = [
      () => app.notifications.keepTime('last', '08:00'),
      () => app.notifications.askPermission(),
    ];
    for (const change of changes) {
      const entryId = words()[2]?.wordId ?? '';
      await change();

      await app.hide({ kind: 'entry', entryId });

      expect(words().length).toBeGreaterThan(0);
      expect(words().map(({ wordId }) => wordId)).not.toContain(entryId);
    }
  });

  it('never brings again the Reminder of the minute a Word is picked for', async () => {
    const { app, plan } = await run({
      records: new Map([goalSet]),
      clock: fakeClock('2026-10-14T15:43:05+03:00').clock,
    });
    await app.notifications.setCount(2);
    await app.notifications.keepTime('reminder', '15:43');

    await app.notifications.keepTime('last', '15:43');

    const today = plan().filter(({ date }) => date === '2026-10-14');
    expect(today.map(({ kind, time }) => [kind, time])).toEqual([['word', '15:43']]);
  });

  it('switches the Reminder off and back on at the time it kept', async () => {
    const { app, plan } = await run({ records: new Map([goalSet]) });

    await app.notifications.setReminder(false);
    expect(plan().filter(({ kind }) => kind === 'evening')).toEqual([]);
    expect(app.notifications.state.times).toEqual({
      kind: 'on',
      word: '09:00',
      reminder: undefined,
    });

    await app.notifications.setReminder(true);
    expect(plan().find(({ kind }) => kind === 'evening')?.time).toBe('19:00');
  });

  it('switches the Reminder on after the Word, so the other times stay free to change', async () => {
    const { app, plan } = await run({ records: new Map([goalSet]) });
    // One time, as the onboarding or the App Store version stored it: the Reminder off at 19:00.
    await app.notifications.chooseOnboardingTime('20:00');

    expect(await app.notifications.setReminder(true)).toBeUndefined();

    expect(app.notifications.state.times).toEqual({ kind: 'on', word: '20:00', reminder: '21:00' });
    expect(plan().find(({ kind }) => kind === 'evening')?.time).toBe('21:00');
    expect(await app.notifications.keepTime('last', '22:00')).toBeUndefined();
    expect(await app.notifications.keepTime('word', '19:30')).toBeUndefined();
  });

  it('keeps a Reminder that already comes after the Word at its time', async () => {
    const { app } = await run();
    await app.notifications.chooseOnboardingTime('08:00');

    await app.notifications.setReminder(true);

    expect(app.notifications.state.schedule.reminder).toEqual({ on: true, time: '19:00' });
  });

  it('switches the Reminder on before midnight after a late Word, and refuses when no minute is left', async () => {
    const { app } = await run();
    await app.notifications.chooseOnboardingTime('23:30');

    expect(await app.notifications.setReminder(true)).toBeUndefined();
    expect(app.notifications.state.schedule.reminder).toEqual({ on: true, time: '23:59' });

    await app.notifications.chooseOnboardingTime('23:59');
    expect(app.notifications.state.schedule.reminder.on).toBe(false);
    expect(await app.notifications.setReminder(true)).toBe('order');
    expect(app.notifications.state.times).toEqual({
      kind: 'on',
      word: '23:59',
      reminder: undefined,
    });
  });

  it('lets a reader whose stored Reminder comes before the Word change the other times and mend it', async () => {
    const schedule = {
      count: 2,
      first: '20:00',
      last: '22:00',
      days: [1, 2, 3, 4, 5, 6, 7],
      sources: ['new'],
      reminder: { on: true, time: '19:00' },
    };
    const records = new Map([
      ['notifications.times', JSON.stringify(['19:00', '20:00'])],
      ['notifications.schedule', JSON.stringify(schedule)],
    ]);
    const { app } = await run({ records });

    expect(await app.notifications.keepTime('last', '22:30')).toBeUndefined();
    expect(await app.notifications.setCount(3)).toBeUndefined();
    expect(app.notifications.state.schedule.last).toBe('22:30');
    // The Word's own time still keeps the order with the Reminder, so it moves with it.
    expect(await app.notifications.keepTime('word', '19:30')).toBe('order');
    expect(await app.notifications.keepTime('reminder', '23:00')).toBeUndefined();
    expect(await app.notifications.keepTime('word', '19:30')).toBeUndefined();
  });

  it('takes the Words of the later times from Favorites, then new Words once Favorites run out', async () => {
    const { app, words } = await run();
    await app.notifications.setCount(2);
    await app.favorites.add('w_250');
    await app.favorites.add('w_251');
    await app.notifications.toggleSource('favorite');
    await app.notifications.toggleSource('new');

    expect(app.notifications.state.schedule.sources).toEqual(['favorite']);
    expect(await app.notifications.toggleSource('favorite')).toBe('last');
    const evening = words().filter(({ time }) => time === '20:30');
    const favorite = (wordId: string) => wordId === 'w_250' || wordId === 'w_251';
    expect(
      evening
        .filter(({ wordId }) => favorite(wordId))
        .map(({ wordId }) => wordId)
        .sort(),
    ).toEqual(['w_250', 'w_251']);
    // An empty source never leaves a notification empty: it brings a new Word.
    expect(evening).toHaveLength(14);
    // The mornings stay the Word of the Day's, a new Word.
    const mornings = words().filter(({ time }) => time === '09:00');
    expect(mornings).toHaveLength(14);
    expect(mornings.some(({ wordId }) => favorite(wordId))).toBe(false);
  });

  it('takes a Word due for Review on the day it is due', async () => {
    const { app, words } = await run();
    await app.notifications.setCount(2);
    await app.notifications.toggleSource('due');
    await app.notifications.toggleSource('new');
    await app.knowledge.set('w_280', 'unknown');
    // A mark plans nothing again; the next change of the schedule, an open or a new day does.
    await app.notifications.setReminder(false);

    await vi.waitFor(() => {
      const evening = words().filter(({ time }) => time === '20:30');
      // Unknown today, it is due tomorrow, not today.
      expect(evening.find(({ wordId }) => wordId === 'w_280')?.date).toBe('2026-10-15');
    });
  });

  it('keeps a new Word, the Word of the Day, at the first time of each day with every source on', async () => {
    const { app, words } = await run();
    await app.favorites.add('w_250');
    await app.notifications.setCount(3);
    await app.notifications.toggleSource('favorite');
    await app.notifications.toggleSource('due');

    const mornings = words().filter(({ time }) => time === '09:00');
    expect(mornings).toHaveLength(14);
    expect(mornings.some(({ wordId }) => wordId === 'w_250')).toBe(false);
    expect(words().filter(({ wordId }) => wordId === 'w_250')).toHaveLength(1);
  });

  it('keeps the schedule while off and brings it back on', async () => {
    const records = new Map<string, string>();
    const { app, plan } = await run({ records });
    await app.notifications.setCount(3);
    await app.notifications.setOn(false);

    expect(plan()).toEqual([]);
    expect(await app.notifications.setCount(2)).toBeUndefined();
    expect(app.notifications.state.schedule.count).toBe(3);

    const again = await run({ records });
    await again.app.notifications.setOn(true);
    expect(again.app.notifications.state.schedule.times).toEqual(['09:00', '14:45', '20:30']);
  });

  it("makes the onboarding's time the Word's alone, one a day with no Reminder", async () => {
    const { app } = await run();
    await app.notifications.setCount(3);

    await app.notifications.chooseOnboardingTime('13:00');

    expect(app.notifications.state.schedule).toMatchObject({
      count: 1,
      first: '13:00',
      times: ['13:00'],
      reminder: { on: false, time: '19:00' },
    });
  });

  describe('from the onboarding, with iOS not asked yet', () => {
    /** A new reader, at 15:43 unless `opensAt` says when, whose iOS takes `answerAfter` ms to be answered. */
    async function newReader(answerAfter: number, opensAt = '2026-10-14T15:43:05+03:00') {
      const time = fakeClock(opensAt);
      const inner = createFakeNotificationScheduler({ permission: 'not-asked' });
      const scheduler: FakeNotificationScheduler = {
        ...inner,
        get plan() {
          return inner.plan;
        },
        askPermission() {
          time.advance(answerAfter);
          return inner.askPermission();
        },
      };
      const opened = await run({ records: new Map([goalSet]), clock: time.clock, scheduler });
      const today = () =>
        opened
          .plan()
          .filter(({ date }) => date === '2026-10-14')
          .map(({ kind, time: slot }) => [kind, slot]);
      return { ...opened, today, now: () => time.clock.now(), set: time.set };
    }

    it('brings today a time picked in its own minute, however long iOS waits for its answer', async () => {
      for (const answerAfter of [2_000, 10 * 60_000, 59 * 60_000]) {
        const { app, now, plan, today } = await newReader(answerAfter);

        await app.notifications.chooseOnboardingTime('15:43', undefined, { word: now() });

        expect(today()).toEqual([['word', '15:43']]);
        expect(atOnce(plan())).toEqual(['2026-10-14T15:43']);
      }
    });

    it('brings tomorrow a time picked that passed an hour ago or more', async () => {
      const { app, now, plan, today } = await newReader(60 * 60_000);

      await app.notifications.chooseOnboardingTime('15:43', undefined, { word: now() });

      expect(today()).toEqual([]);
      expect(plan().slice(0, 1).map(at)).toEqual(['2026-10-15T15:43']);
    });

    it('brings a time picked in the last minute of a day, though iOS is answered after midnight', async () => {
      const { app, now, plan, words } = await newReader(15_000, '2026-10-14T23:59:50+03:00');

      await app.notifications.chooseOnboardingTime('23:59', undefined, { word: now() });

      expect(plan().slice(0, 2).map(at)).toEqual(['2026-10-14T23:59', '2026-10-15T23:59']);
      expect(atOnce(plan())).toEqual(['2026-10-14T23:59']);
      expect(new Set(words().map(({ wordId }) => wordId)).size).toBe(words().length);
    });

    it('brings tomorrow a time picked the day before that has passed today', async () => {
      const { app, now, plan, set } = await newReader(2_000, '2026-10-14T20:59:00+03:00');
      const picked = now();
      set('2026-10-15T21:30:00+03:00');

      await app.notifications.chooseOnboardingTime('21:00', undefined, { word: picked });

      expect(plan().slice(0, 1).map(at)).toEqual(['2026-10-16T21:00']);
      expect(atOnce(plan())).toEqual([]);
    });

    it('brings today both times picked that passed while the reader went on', async () => {
      const { app, now, plan, today } = await newReader(5 * 60_000);

      await app.notifications.chooseOnboardingTime('15:43', '15:45', {
        word: now(),
        reminder: now(),
      });

      expect(today()).toEqual([
        ['word', '15:43'],
        ['evening', '15:45'],
      ]);
      expect(atOnce(plan())).toEqual(['2026-10-14T15:43', '2026-10-14T15:45']);
    });

    it('brings tomorrow a time offered and left as it was, and one that had passed when picked', async () => {
      const untouched = await newReader(2_000);
      await untouched.app.notifications.chooseOnboardingTime('15:43');
      expect(untouched.today()).toEqual([]);
      expect(untouched.plan().slice(0, 1).map(at)).toEqual(['2026-10-15T15:43']);

      const passed = await newReader(2_000);
      await passed.app.notifications.chooseOnboardingTime('15:42', undefined, {
        word: passed.now(),
      });
      expect(passed.today()).toEqual([]);
      expect(passed.plan().slice(0, 1).map(at)).toEqual(['2026-10-15T15:42']);
    });
  });

  it('throws on a count of notifications a day outside 1 to the most', async () => {
    const { app } = await run();

    await expect(app.notifications.setCount(0)).rejects.toThrow(RangeError);
    await expect(app.notifications.setCount(WORD_NOTIFICATIONS_A_DAY_AT_MOST + 1)).rejects.toThrow(
      RangeError,
    );
  });
});
