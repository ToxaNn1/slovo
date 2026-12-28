import { describe, expect, it, vi } from 'vitest';

import type { Correction, FeatureSwitch, Word } from '@slovo/contracts';

import {
  openComposition,
  type Clock,
  type Composition,
  type PlannedNotification,
  type Random,
} from '../index';
import { NOTIFICATION_BODY_LENGTH } from './notification-text';
import {
  createFakeNotificationScheduler,
  createMemoryContentPort,
  type FakeNotificationScheduler,
} from '../testing';
import {
  correction,
  countingReads,
  fakeClock,
  settle,
  testEdition,
  titleOf,
  word,
  wordIdOf,
} from '../test-support';
import { createMemoryUserStatePort, openUserState, type UserState } from '../user-state/user-state';

/** The instant these tests start at. */
const start = '2026-10-14T08:00:00+03:00';

/** A hundred Words of the Category in the Mix, more than the plan can hold. */
const manyWords = Array.from({ length: 100 }, (_, index) =>
  word(`w_${String(index).padStart(3, '0')}`),
);

const defaultTimes = ['09:00', '13:00', '19:00'];

/** The Core composition of one app run over the records, with a fake scheduler that records the plan. */
async function run({
  words = manyWords,
  corrections = [],
  records = new Map<string, string>(),
  clock = fakeClock(start).clock,
  scheduler = createFakeNotificationScheduler(),
  notificationSound = 'notification.wav',
  mixCategoryIds = ['test'],
  switchedOff = [],
  politePause = false,
  dailyWallpaper = false,
  titles = ['{word}'],
  editionId = 'test',
  random = { next: () => 0.25 },
}: {
  words?: readonly Word[];
  corrections?: readonly Correction[];
  records?: Map<string, string>;
  clock?: Clock;
  scheduler?: FakeNotificationScheduler;
  /** The Edition's sound file; null for an Edition without one. */
  notificationSound?: string | null;
  mixCategoryIds?: readonly string[];
  /** The Feature Switches whose effective value is off. */
  switchedOff?: readonly FeatureSwitch[] | undefined;
  /** Whether the polite pause is on; off unless a test is about it. */
  politePause?: boolean;
  /** Whether the daily wallpaper is on; off unless a test is about it. */
  dailyWallpaper?: boolean;
  /** The Edition's notification title templates. */
  titles?: readonly string[];
  /** The id of the Edition the app runs as. */
  editionId?: string;
  random?: Random;
} = {}): Promise<{
  app: Composition;
  scheduler: FakeNotificationScheduler;
  records: Map<string, string>;
  /** How many reads of the pack the app made so far. */
  reads: () => number;
  userState: UserState;
}> {
  const { content, reads } = countingReads(
    createMemoryContentPort({
      categories: [
        { id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' },
        { id: 'other', displayName: 'Other', description: 'Other.', tone: 'loud' },
      ],
      words,
      corrections,
    }),
  );
  const userState = await openUserState({ port: createMemoryUserStatePort(records) });
  const app = await openComposition({
    content,
    edition: testEdition({
      id: editionId,
      isFeatureEnabled: (feature) =>
        !switchedOff.includes(feature) &&
        (politePause || feature !== 'politePause') &&
        (dailyWallpaper || feature !== 'dailyWallpaper'),
      userSettingDefaults: {
        mix: { categoryIds: mixCategoryIds },
        notificationTimes: defaultTimes,
      },
      notificationSound: notificationSound ?? undefined,
    }),
    userState,
    clock,
    random,
    scheduling: {
      scheduler,
      ellipsis: '…',
      titles,
      farewell,
      streakWarning,
      goalNotMet,
      noWordToday,
    },
  });
  return { app, scheduler, records, reads, userState };
}

/** The Edition's farewell, the last notification of the polite pause. */
const farewell = 'Ставимо сповіщення на паузу';

/** The Edition's evening texts. */
const streakWarning = 'Серія під загрозою';
const goalNotMet = 'Ціль ще не виконана';
const noWordToday = 'Сьогодні ще не було слова';

/** Ten title templates, each telling its number before the Word. */
const titles = Array.from({ length: 10 }, (_, index) => `Шаблон ${String(index)}: {word}`);

/** The number of the template a title came from. */
const templateOf = (title: string | undefined) => title?.split(':')[0] ?? '';

/** The last plan the scheduler was given; it fails the test when there is none. */
function planOf(scheduler: FakeNotificationScheduler): readonly PlannedNotification[] {
  if (scheduler.plan === undefined) throw new Error('Nothing was planned');
  return scheduler.plan;
}

/** The last plan without its evening notifications, which come beside the Words and have their own tests below. */
const wordsPlanOf = (scheduler: FakeNotificationScheduler) =>
  planOf(scheduler).filter(({ kind }) => kind !== 'evening');

/** Each planned notification as its local date and time, joined with a `T`. */
const slotsOf = (plan: readonly PlannedNotification[]) =>
  plan.map(({ date, time }) => `${date}T${time}`);

/** The Word of each planned notification with one, by its local date and time. */
const wordsBySlot = (plan: readonly PlannedNotification[]) =>
  new Map<string, string>(
    plan.flatMap((notification) =>
      notification.kind === 'word'
        ? [[`${notification.date}T${notification.time}`, notification.wordId]]
        : [],
    ),
  );

/** The local dates from the first to the last, `YYYY-MM-DD`. */
function datesFrom(first: string, count: number): string[] {
  const start = new Date(`${first}T00:00:00Z`).getTime();
  return Array.from({ length: count }, (_, index) =>
    new Date(start + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
}

describe('the notification plan', () => {
  it("plans a Word at the earliest of the Edition's default times for 14 days from the next time ahead", async () => {
    const { scheduler } = await run();

    const plan = wordsPlanOf(scheduler);
    expect(plan).toHaveLength(14);
    expect(slotsOf(plan)).toEqual(datesFrom('2026-10-14', 14).map((date) => `${date}T09:00`));
  });

  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    'plans from one reading of the clock, however its reads straddle midnight (polite pause %s, the first read before midnight %s)',
    async (politePause, beforeFirst) => {
      const midnight = new Date('2026-10-15T00:00:00+03:00').getTime();
      const time = fakeClock(start);
      let straddling = false;
      let reads = 0;
      // Once straddling, every other read is a millisecond before midnight, the rest at midnight.
      const clock: Clock = {
        now: () => {
          if (!straddling) return time.clock.now();
          reads += 1;
          return new Date(reads % 2 === (beforeFirst ? 1 : 0) ? midnight - 1 : midnight);
        },
        timeZone: () => time.clock.timeZone(),
      };
      const { app, scheduler } = await run({ clock, politePause });

      straddling = true;
      await app.notifications.setSound(false);

      // Either instant leaves nothing of 2026-10-14 ahead, so the plan starts on the morning of the 15th.
      expect(slotsOf(planOf(scheduler))[0]).toBe('2026-10-15T09:00');
    },
  );

  it('plans the stored times over the Edition defaults', async () => {
    const records = new Map([['notifications.times', JSON.stringify(['21:30', '07:15'])]]);

    const { scheduler } = await run({ records });

    const plan = wordsPlanOf(scheduler);
    expect(plan).toHaveLength(14);
    expect(slotsOf(plan).slice(0, 2)).toEqual(['2026-10-15T07:15', '2026-10-16T07:15']);
    expect(slotsOf(plan).at(-1)).toBe('2026-10-28T07:15');
  });

  it('starts from the next time still ahead today, and reaches 14 days from it', async () => {
    const { scheduler } = await run({ clock: fakeClock('2026-10-14T10:00:00+03:00').clock });

    const slots = slotsOf(wordsPlanOf(scheduler));
    expect(slots).toHaveLength(14);
    expect(slots[0]).toBe('2026-10-15T09:00');
    expect(slots.at(-1)).toBe('2026-10-28T09:00');
  });

  it('starts tomorrow once every time today has passed, and counts a time due this minute as passed', async () => {
    const { scheduler } = await run({ clock: fakeClock('2026-10-14T19:00:30+03:00').clock });

    const slots = slotsOf(planOf(scheduler));
    expect(slots[0]).toBe('2026-10-15T09:00');
    expect(slots.at(-1)).toBe('2026-10-28T19:00');
  });

  it('never stops the app when the device refuses the plan: the day opens, and the next return plans again', async () => {
    const inner = createFakeNotificationScheduler();
    let refusing = true;
    let refused = 0;
    const scheduler: FakeNotificationScheduler = {
      ...inner,
      get plan() {
        return inner.plan;
      },
      replacePlan(plan) {
        if (!refusing) return inner.replacePlan(plan);
        refused += 1;
        return Promise.reject(new Error('The device refused to schedule'));
      },
    };
    const time = fakeClock(start);

    // The first open turns to a new local day, which plans.
    const { app } = await run({ scheduler, clock: time.clock });

    expect(refused).toBe(1);
    expect(app.feed.cards[0]?.kind).toBe('word');
    // A Seen Word that was reserved, the XP and the Streak plan again too.
    await app.feed.show(0);
    time.advance(60_000);
    await app.feed.show(undefined);
    await settle();
    // The next local day turns though the plan is refused again.
    time.set('2026-10-15T08:00:00+03:00');
    const before = refused;
    await expect(app.resume()).resolves.toBeUndefined();
    expect(refused).toBe(before + 1);
    expect(scheduler.plan).toBeUndefined();

    refusing = false;
    await app.resume();
    expect(planOf(scheduler).length).toBeGreaterThan(0);
  });

  it('reads the planned Words together, however many it plans', async () => {
    /** How many reads of the pack planning again with the times takes. */
    async function readsToPlan(times: readonly string[]): Promise<number> {
      const records = new Map([['notifications.times', JSON.stringify(times)]]);
      const { app, scheduler, reads } = await run({ records });
      const before = reads();
      await app.resume();
      expect(wordsPlanOf(scheduler)).toHaveLength(14);
      return reads() - before;
    }
    const tenTimes = Array.from({ length: 10 }, (_, index) => `${String(index + 10)}:00`);

    expect(await readsToPlan(tenTimes)).toBe(await readsToPlan(['10:00']));
  });

  it('keeps every local time and its Word after a time-zone change', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });
    const before = wordsBySlot(wordsPlanOf(scheduler));

    // A flight to New York: 08:00 there is 15:00 in Kyiv, when 09:00 and 13:00 have passed.
    time.moveTo('America/New_York');
    time.set('2026-10-14T08:00:00-04:00');
    await app.resume();

    const plan = wordsPlanOf(scheduler);
    expect(slotsOf(plan)).toEqual([...before.keys()]);
    expect(wordsBySlot(plan)).toEqual(before);
  });

  it('plans each eligible unseen Word once, and no Correction, Hidden, Retired, Seen or out-of-Mix Word', async () => {
    const records = new Map([
      ['hidden.w_hidden', JSON.stringify('2026-10-13T10:00:00.000Z')],
      ['feed.seen.w_seen', '1'],
    ]);

    const { scheduler } = await run({
      words: [
        word('w_one'),
        word('w_two'),
        word('w_three'),
        word('w_hidden'),
        word('w_seen'),
        word('w_retired', { retired: true }),
        word('w_other', { categoryId: 'other' }),
      ],
      corrections: [correction('c_one')],
      records,
    });

    const plan = wordsPlanOf(scheduler);
    // Too few unseen Words for every day: the earliest days get one each.
    expect(slotsOf(plan)).toEqual(['2026-10-14T09:00', '2026-10-15T09:00', '2026-10-16T09:00']);
    expect(plan.map(wordIdOf).sort()).toEqual(['w_one', 'w_three', 'w_two']);
  });

  it('keeps the notifications still valid when it plans again, and gives the new last day a new Word', async () => {
    const time = fakeClock(start);
    const records = new Map<string, string>();
    const { scheduler: first } = await run({ records, clock: time.clock });
    const before = wordsBySlot(planOf(first));

    // 09:00 passes; the next app run plans again over the same records.
    time.set('2026-10-14T10:00:00+03:00');
    const { scheduler } = await run({ records, clock: time.clock });

    const kept = wordsBySlot(planOf(scheduler));
    expect(kept.size).toBe(14);
    for (const [slot, wordId] of kept) {
      if (slot !== '2026-10-28T09:00') expect([slot, wordId]).toEqual([slot, before.get(slot)]);
    }
    // The new last notification gets a Word no notification had, not the one that passed.
    expect([...before.values()]).not.toContain(kept.get('2026-10-28T09:00'));
  });

  it('plans again on every time change and on the sound switch', async () => {
    const { app, scheduler } = await run();

    await app.notifications.keepTime('word', '08:30');
    expect(planOf(scheduler)[0]).toMatchObject({ date: '2026-10-14', time: '08:30' });

    await app.notifications.keepTime('word', '10:00');
    expect(planOf(scheduler)[0]).toMatchObject({ date: '2026-10-14', time: '10:00' });

    await app.notifications.setSound(false);
    expect(planOf(scheduler).every(({ sound }) => sound === 'silent')).toBe(true);
  });

  it('empties the plan and Reserves nothing once notifications are switched off', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });

    await app.notifications.setOn(false);

    expect(planOf(scheduler)).toEqual([]);
    await expectNothingReserved(app, scheduler, time);
  });

  it('plans nothing and Reserves nothing while permission is denied or not asked yet, and keeps the times', async () => {
    const time = fakeClock(start);
    const scheduler = createFakeNotificationScheduler();
    const { app } = await run({ clock: time.clock, scheduler });
    expect(wordsPlanOf(scheduler)).toHaveLength(14);

    scheduler.setPermission('denied');
    await app.resume();

    expect(planOf(scheduler)).toEqual([]);
    expect(app.notifications.state.times).toEqual({ kind: 'on', word: '09:00', reminder: '19:00' });
    await expectNothingReserved(app, scheduler, time);

    // A plan made while allowed, then a run with permission not asked yet.
    const records = new Map<string, string>();
    await run({ records, clock: time.clock });
    const notAsked = createFakeNotificationScheduler({ permission: 'not-asked' });
    const { app: unasked } = await run({ records, clock: time.clock, scheduler: notAsked });
    expect(planOf(notAsked)).toEqual([]);
    await expectNothingReserved(unasked, notAsked, time);
  });

  it('plans once the reader allows notifications', async () => {
    const scheduler = createFakeNotificationScheduler({ permission: 'not-asked' });
    const { app } = await run({ scheduler });

    expect(await app.notifications.askPermission()).toBe('allowed');

    expect(wordsPlanOf(scheduler)).toHaveLength(14);
  });

  it('reports the permission in the state, and tells the subscribers when it changes', async () => {
    const scheduler = createFakeNotificationScheduler({ permission: 'not-asked' });
    const { app } = await run({ scheduler });
    expect(app.notifications.state.permission).toBe('not-asked');
    let told = 0;
    app.notifications.subscribe(() => {
      told += 1;
    });

    await app.notifications.askPermission();
    expect(app.notifications.state.permission).toBe('allowed');
    expect(told).toBe(1);

    // The reader turns notifications off in the iOS settings and comes back.
    scheduler.setPermission('denied');
    await app.resume();
    expect(app.notifications.state.permission).toBe('denied');
    expect(told).toBe(2);

    const before = app.notifications.state;
    await app.resume();
    expect(app.notifications.state).toBe(before);
    expect(told).toBe(2);
  });

  it("plays the Edition's sound, the system sound without one, and none with the sound off", async () => {
    const records = new Map([['notifications.sound', 'false']]);

    const { scheduler: own } = await run();
    const { scheduler: system } = await run({ notificationSound: null });
    const { scheduler: silent } = await run({ records });

    const soundsOf = (scheduler: FakeNotificationScheduler) =>
      planOf(scheduler).map(({ sound }) => sound);
    const all = <T>(sound: T) => soundsOf(own).map(() => sound);
    expect(soundsOf(own)).toEqual(all({ file: 'notification.wav' }));
    expect(soundsOf(system)).toEqual(all('system'));
    expect(soundsOf(silent)).toEqual(all('silent'));
  });

  it("titles each notification from the Edition's templates, never the one just before, and keeps the body", async () => {
    // The injected randomness lands on the same template at every draw.
    const words = Array.from({ length: 20 }, (_, index) =>
      word(`w_${String(index).padStart(2, '0')}`, {
        lemma: 'слово',
        stress: [2],
        primaryDefinition: `Значення ${String(index)}.`,
      }),
    );

    const { scheduler } = await run({ words, titles });

    const plan = wordsPlanOf(scheduler);
    expect(plan).toHaveLength(14);
    const used = plan.map((notification) => templateOf(titleOf(notification)));
    expect(plan.map(titleOf)).toEqual(used.map((template) => `${template}: сло́во`));
    expect(used.every((template) => titles.some((title) => title.startsWith(`${template}:`)))).toBe(
      true,
    );
    expect(used.slice(1).every((template, index) => template !== used[index])).toBe(true);
    // 0.25 of 10 templates is the third; of the 9 others, the one after it, then back.
    expect(used.slice(0, 4)).toEqual(['Шаблон 2', 'Шаблон 3', 'Шаблон 2', 'Шаблон 3']);
    expect(plan.map(({ body }) => body)).toEqual(
      plan.map(
        (notification) => words.find(({ id }) => id === wordIdOf(notification))?.primaryDefinition,
      ),
    );
  });

  it('never opens a new plan with the template of the notification that came last', async () => {
    const time = fakeClock(start);
    const records = new Map([['notifications.times', JSON.stringify(['09:00'])]]);
    const { scheduler } = await run({ records, clock: time.clock, titles });
    const nineToday = planOf(scheduler).find(({ date }) => date === '2026-10-14');

    // The 09:00 notification has come; the next run moves the time to 10:00.
    time.set('2026-10-14T09:30:00+03:00');
    const { app, scheduler: later } = await run({ records, clock: time.clock, titles });
    await app.notifications.keepTime('word', '10:00');

    const [next] = planOf(later);
    expect(next).toMatchObject({ date: '2026-10-14', time: '10:00' });
    expect(templateOf(titleOf(next))).not.toBe(templateOf(titleOf(nineToday)));
  });

  it('titles a notification with the Lemma and its Stress, and gives the primary Definition as the body', async () => {
    const longDefinition =
      'Людина, яка вміє швидко зметикувати, що до чого, і знайти вихід навіть там, де інші розводять руками.';
    const { scheduler } = await run({
      words: [
        word('w_kebeta', {
          lemma: 'кебета',
          stress: [1],
          primaryDefinition: 'Кмітливість, тямущість.',
        }),
        word('w_dvi', { lemma: 'помилка', stress: [1, 3], primaryDefinition: 'Хибна дія.' }),
        word('w_dovge', { lemma: 'метикуватий', stress: [5], primaryDefinition: longDefinition }),
      ],
    });

    const byWord = new Map(
      planOf(scheduler).map((notification) => [wordIdOf(notification), notification]),
    );
    expect(byWord.get('w_kebeta')).toMatchObject({
      title: 'ке́бета',
      body: 'Кмітливість, тямущість.',
    });
    expect(byWord.get('w_dvi')).toMatchObject({ title: 'по́ми́лка', body: 'Хибна дія.' });

    const long = byWord.get('w_dovge');
    expect(titleOf(long)).toBe('метику́ватий');
    expect(long?.body).toBe(
      'Людина, яка вміє швидко зметикувати, що до чого, і знайти вихід навіть там, де…',
    );
    expect(Array.from(long?.body ?? '').length).toBeLessThanOrEqual(NOTIFICATION_BODY_LENGTH);
  });

  it.each([
    ['an Arabic comma', '،'],
    ['an Armenian full stop', '։'],
    ['a Devanagari danda', '।'],
    ['an ideographic full stop', '。'],
    ['a Greek ano teleia', '\u0387'],
  ])('drops %s before the ellipsis of a cut body, as any punctuation', async (_, mark) => {
    const head = 'Слово, що його вживають лише в давніх текстах і майже ніколи в живій мові';
    const { scheduler } = await run({
      words: [word('w_long', { primaryDefinition: `${head}${mark} сьогоднішнього дня.` })],
    });

    expect(planOf(scheduler)[0]?.body).toBe(`${head}…`);
  });

  it.each([
    ['a question mark', '?'],
    ['an exclamation mark', '!'],
    ['a percent sign', '%'],
    ['a quotation mark', '"'],
    ['an apostrophe', "'"],
  ])('keeps %s before the ellipsis, since it says something', async (_, mark) => {
    const head = 'Слово, що його вживають лише в давніх текстах і майже ніколи в живій мові';
    const { scheduler } = await run({
      words: [word('w_long', { primaryDefinition: `${head}${mark} сьогоднішнього дня.` })],
    });

    expect(planOf(scheduler)[0]?.body).toBe(`${head}${mark}…`);
  });
});

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** The Word on each Word of the Day card of the Feed, by its local date `YYYY-MM-DD`. */
function wordsOfTheDayIn({ feed }: Composition): Map<string, string> {
  return new Map(
    feed.cards.flatMap((card) => {
      if (card.kind !== 'word' || card.wordOfTheDay === undefined) return [];
      const { year, month, day } = card.wordOfTheDay;
      const date = new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
      return [[date, card.entryId]];
    }),
  );
}

/**
 * Shows the Feed's cards up to `position`, each long enough to be Seen once
 * it leaves the screen: every card before `position` is Seen.
 */
async function readTo(
  app: Composition,
  time: ReturnType<typeof fakeClock>,
  position: number,
): Promise<void> {
  for (let page = 0; page <= position; page += 1) {
    await app.feed.show(page);
    time.advance(2 * SECOND);
  }
}

/**
 * Expects the plan to Reserve no Word: reading the Feed's first five cards,
 * the Words a plan made this morning gives its first notifications, plans
 * nothing again.
 */
async function expectNothingReserved(
  app: Composition,
  scheduler: FakeNotificationScheduler,
  time: ReturnType<typeof fakeClock>,
): Promise<void> {
  const plan = scheduler.plan;
  await readTo(app, time, 5);
  expect(scheduler.plan).toBe(plan);
}

/** The Word of a planned notification; it fails the test when the time has none. */
function wordAt(plan: readonly PlannedNotification[], slot: string): string {
  const wordId = wordsBySlot(plan).get(slot);
  if (wordId === undefined) throw new Error(`Nothing is planned at ${slot}`);
  return wordId;
}

describe('the Feature Switches of notifications and the Word of the Day', () => {
  it('plans nothing and Reserves nothing with notifications switched off, and keeps the times', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock, switchedOff: ['notifications'] });

    expect(planOf(scheduler)).toEqual([]);
    expect(app.notifications.state.times).toEqual({ kind: 'on', word: '09:00', reminder: '19:00' });
    await expectNothingReserved(app, scheduler, time);
  });

  it('plans nothing on a change of the times or the sound with notifications switched off', async () => {
    const { app, scheduler } = await run({ switchedOff: ['notifications'] });

    await app.notifications.keepTime('reminder', '21:00');
    await app.notifications.setSound(false);

    expect(planOf(scheduler)).toEqual([]);
  });

  it('plans again, from the times kept, once notifications are switched on', async () => {
    const records = new Map<string, string>();
    await run({ records, switchedOff: ['notifications'] });

    const { scheduler } = await run({ records });

    expect(wordsPlanOf(scheduler)).toHaveLength(14);
  });

  it('plans as before with both switches on', async () => {
    const { scheduler } = await run({ switchedOff: [] });

    expect(wordsPlanOf(scheduler)).toHaveLength(14);
  });

  it("keeps today's Word of the Day for no notification with it switched on, and plans it like any Word with it off", async () => {
    // Three Words and a morning already passed: the Word of the Day has no notification left to take it.
    const clock = fakeClock('2026-10-14T10:00:00+03:00').clock;
    const words = manyWords.slice(0, 3);
    const on = await run({ words, clock });
    const off = await run({ words, clock, switchedOff: ['wordOfTheDay'] });

    expect(wordsPlanOf(on.scheduler)).toHaveLength(2);
    expect(wordsPlanOf(off.scheduler)).toHaveLength(3);
  });
});

describe('the Edition of the plan', () => {
  it('carries the id of the Edition the app runs as on every notification, the farewell included', async () => {
    const { scheduler } = await run({ editionId: 'en', politePause: true });

    const plan = planOf(scheduler);
    expect(plan.map(({ kind }) => kind)).toContain('farewell');
    expect(plan.length).toBeGreaterThan(1);
    expect(new Set(plan.map(({ editionId }) => editionId))).toEqual(new Set(['en']));
  });
});

describe('the polite pause', () => {
  it('plans up to the 14th day after the last open, and its last time is the farewell with no Word', async () => {
    const { scheduler } = await run({ politePause: true });

    const plan = wordsPlanOf(scheduler);
    expect(slotsOf(plan)).toEqual([
      ...datesFrom('2026-10-14', 15).map((date) => `${date}T09:00`),
      '2026-10-28T19:00',
    ]);
    expect(plan.at(-1)).toEqual({
      kind: 'farewell',
      editionId: 'test',
      date: '2026-10-28',
      time: '19:00',
      body: farewell,
      sound: { file: 'notification.wav' },
    });
    expect(plan.slice(0, -1).every(({ kind }) => kind === 'word')).toBe(true);
  });

  it('Reserves no Word for the farewell', async () => {
    const { app, scheduler } = await run({ politePause: true });
    await app.resume();

    const words = planOf(scheduler).flatMap((notification) => wordIdOf(notification) ?? []);
    expect(words).toHaveLength(15);
    expect(new Set(words).size).toBe(15);
  });

  it('moves the farewell to the 14th day after an open on day 5', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ politePause: true, clock: time.clock });

    time.set('2026-10-19T10:00:00+03:00');
    await app.resume();

    const plan = planOf(scheduler);
    expect(slotsOf(plan)[0]).toBe('2026-10-19T19:00');
    expect(slotsOf(plan).at(-1)).toBe('2026-11-02T19:00');
    expect(plan.filter(({ kind }) => kind === 'farewell')).toEqual([
      expect.objectContaining({ date: '2026-11-02', time: '19:00', body: farewell }),
    ]);
    expect(wordsBySlot(plan).get('2026-10-28T09:00')).toBeDefined();
  });

  it('gives the farewell when the only time is the morning, and no morning Word that day', async () => {
    const records = new Map([['notifications.times', JSON.stringify(['09:00'])]]);

    const { scheduler } = await run({ records, politePause: true });

    const plan = planOf(scheduler);
    expect(plan).toHaveLength(15);
    expect(plan.at(-1)).toMatchObject({ date: '2026-10-28', time: '09:00', body: farewell });
    expect(plan.at(-1)?.kind).toBe('farewell');
  });

  it('keeps 14 days of times from the next one ahead, with no farewell, with it switched off', async () => {
    const { scheduler } = await run();

    const plan = wordsPlanOf(scheduler);
    expect(plan).toHaveLength(14);
    expect(plan.every(({ kind }) => kind === 'word')).toBe(true);
  });

  it('plans nothing, the farewell included, with notifications switched off', async () => {
    const { scheduler } = await run({ politePause: true, switchedOff: ['notifications'] });

    expect(planOf(scheduler)).toEqual([]);
  });
});

describe('the plan following the Feed', () => {
  it('gives the earliest time today the Word of the Day, and no other notification', async () => {
    const { app, scheduler } = await run();

    const today = wordsOfTheDayIn(app).get('2026-10-14');
    const plan = planOf(scheduler);
    expect(today).toBeDefined();
    expect(wordAt(plan, '2026-10-14T09:00')).toBe(today);
    expect(plan.filter((notification) => wordIdOf(notification) === today)).toHaveLength(1);
  });

  it("makes a later day's morning notification that day's Word of the Day when the day comes", async () => {
    const time = fakeClock(start);
    const records = new Map<string, string>();
    const { app, scheduler } = await run({ records, clock: time.clock });
    const before = planOf(scheduler);
    await app.feed.show(0);

    // The app stays open over midnight.
    time.set('2026-10-15T00:00:05+03:00');
    await app.resume();
    await app.feed.show(0);

    const tomorrow = wordAt(before, '2026-10-15T09:00');
    expect(wordsOfTheDayIn(app).get('2026-10-15')).toBe(tomorrow);
    expect(wordAt(planOf(scheduler), '2026-10-15T09:00')).toBe(tomorrow);

    // The next run starts after that day's morning notification has passed.
    time.set('2026-10-16T10:00:00+03:00');
    const { app: later } = await run({ records, clock: time.clock });

    expect(wordsOfTheDayIn(later).get('2026-10-16')).toBe(wordAt(before, '2026-10-16T09:00'));
  });

  it('makes the Word of the earliest time planned on a later day its Word of the Day', async () => {
    const time = fakeClock(start);
    const records = new Map<string, string>();
    const { app, scheduler } = await run({ records, clock: time.clock });

    // An earlier time added ahead of 09:00 takes the morning Word.
    await app.notifications.keepTime('word', '07:15');
    const plan = planOf(scheduler);
    expect(wordsBySlot(plan).has('2026-10-15T09:00')).toBe(false);

    time.set('2026-10-15T10:00:00+03:00');
    const { app: later } = await run({ records, clock: time.clock });

    expect(wordsOfTheDayIn(later).get('2026-10-15')).toBe(wordAt(plan, '2026-10-15T07:15'));
  });

  it('takes the morning Word of the local day a new time zone has reached', async () => {
    // 20:00 in Kyiv is 02:00 the next day in Tokyo.
    const time = fakeClock('2026-10-14T20:00:00+03:00');
    const records = new Map<string, string>();
    const { scheduler } = await run({ records, clock: time.clock });
    const tomorrow = wordAt(planOf(scheduler), '2026-10-15T09:00');

    time.moveTo('Asia/Tokyo');
    const { app } = await run({ records, clock: time.clock });

    expect(wordsOfTheDayIn(app).get('2026-10-15')).toBe(tomorrow);
  });

  it("makes the Word of the morning notification opened on a new day that day's Word of the Day", async () => {
    const time = fakeClock('2026-10-14T20:00:00+03:00');
    const { app, scheduler } = await run({ clock: time.clock });
    const morning = wordAt(planOf(scheduler), '2026-10-15T09:00');
    await app.feed.show(0);
    await app.feed.show(undefined);

    // The app sat in the background overnight; the morning notification opens it.
    time.set('2026-10-15T09:05:00+03:00');
    await app.openedFromNotification(morning);
    await app.resume();
    await app.feed.show(0);

    expect(app.history.list[0]).toMatchObject({ entryId: morning, wordOfTheDay: true });
    expect(wordsOfTheDayIn(app).get('2026-10-15')).toBe(morning);
  });

  it('gives a new Word to the notification of a Reserved Word hidden, and keeps the others', async () => {
    const time = fakeClock(start);
    const records = new Map<string, string>();
    const { app, scheduler } = await run({ records, clock: time.clock });
    const before = wordsBySlot(planOf(scheduler));
    const hidden = [
      wordAt(planOf(scheduler), '2026-10-16T09:00'),
      wordAt(planOf(scheduler), '2026-10-17T09:00'),
    ];

    for (const entryId of hidden) await app.hide({ kind: 'entry', entryId });

    const after = wordsBySlot(planOf(scheduler));
    expect(after.size).toBe(14);
    for (const [slot, wordId] of before) {
      if (hidden.includes(wordId)) expect(after.get(slot)).not.toBe(wordId);
      else expect([slot, after.get(slot)]).toEqual([slot, wordId]);
    }
    expect([...after.values()].filter((wordId) => hidden.includes(wordId))).toEqual([]);

    // The new morning Word is the Word of the Day when its day comes.
    time.set('2026-10-17T08:00:00+03:00');
    const { app: later } = await run({ records, clock: time.clock });
    expect(wordsOfTheDayIn(later).get('2026-10-17')).toBe(after.get('2026-10-17T09:00'));
  });

  it('gives new Words to the notifications of a Category taken out of the Mix', async () => {
    const others = Array.from({ length: 30 }, (_, index) =>
      word(`w_other_${String(index).padStart(2, '0')}`, { categoryId: 'other' }),
    );
    const { app, scheduler } = await run({
      words: [...manyWords, ...others],
      mixCategoryIds: ['test', 'other'],
    });
    const before = wordsBySlot(planOf(scheduler));
    const isOther = (wordId: string) => wordId.startsWith('w_other_');
    expect([...before.values()].some(isOther)).toBe(true);

    await app.mix.takeOut('other');

    const after = wordsBySlot(planOf(scheduler));
    expect(after.size).toBe(14);
    expect([...after.values()].filter(isOther)).toEqual([]);
    for (const [slot, wordId] of before) {
      if (!isOther(wordId)) expect([slot, after.get(slot)]).toEqual([slot, wordId]);
    }
  });

  it('fills its notifications again once a Word is unhidden or its Category put back in the Mix', async () => {
    const words = [
      word('w_one'),
      word('w_two'),
      word('w_three', { categoryId: 'other' }),
      word('w_four', { categoryId: 'other' }),
    ];
    const { app, scheduler } = await run({ words, mixCategoryIds: ['test', 'other'] });
    expect(wordsPlanOf(scheduler)).toHaveLength(4);

    await app.hide({ kind: 'entry', entryId: 'w_one' });
    await app.mix.takeOut('other');
    expect(wordsPlanOf(scheduler).map(wordIdOf)).toEqual(['w_two']);

    await app.unhide({ kind: 'entry', entryId: 'w_one' });
    await app.mix.putBack('other');

    const wordIds = wordsPlanOf(scheduler).map(wordIdOf);
    expect(wordIds.sort()).toEqual(['w_four', 'w_one', 'w_three', 'w_two']);
  });

  it('gives a new Word to the notification of a Reserved Word Seen in the Feed, and keeps the others', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });
    const before = wordsBySlot(planOf(scheduler));

    // The reader reads the Word of the Day and the card after it.
    await readTo(app, time, 2);

    const seen = [app.feed.cards[0]?.entryId, app.feed.cards[1]?.entryId];
    expect(before.get('2026-10-14T09:00')).toBe(seen[0]);
    expect([...before.values()]).toContain(seen[1]);
    const after = wordsBySlot(planOf(scheduler));
    expect(after.size).toBe(14);
    for (const [slot, wordId] of before) {
      if (seen.includes(wordId)) expect(after.get(slot)).not.toBe(wordId);
      else expect([slot, after.get(slot)]).toEqual([slot, wordId]);
    }
    expect([...after.values()].filter((wordId) => seen.includes(wordId))).toEqual([]);
  });

  it('plans nothing again when the Feed makes Seen a Word no notification Reserved', async () => {
    // Every time today has passed, so today's Word of the Day goes to no notification.
    const time = fakeClock('2026-10-14T20:00:00+03:00');
    const { app, scheduler } = await run({ clock: time.clock });
    const before = planOf(scheduler);
    const today = wordsOfTheDayIn(app).get('2026-10-14');
    expect(before.map(wordIdOf)).not.toContain(today);

    await readTo(app, time, 1);

    expect(app.feed.cards[0]?.entryId).toBe(today);
    expect(app.history.list[0]?.entryId).toBe(today);
    expect(scheduler.plan).toBe(before);
  });

  it('keeps every notification still valid when it plans again, the mornings too', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });
    const before = wordsBySlot(planOf(scheduler));

    time.advance(30 * MINUTE);
    await app.resume();
    await app.notifications.setSound(false);

    expect(wordsBySlot(planOf(scheduler))).toEqual(before);
  });

  it('fills what it can near the end of the Cycle, and never starts a new Cycle', async () => {
    const time = fakeClock(start);
    const records = new Map([
      ['feed.seen.w_a', '1'],
      ['feed.seen.w_b', '1'],
    ]);
    const words = ['w_a', 'w_b', 'w_c', 'w_d', 'w_e'].map((id) => word(id));
    const { app, scheduler } = await run({ words, records, clock: time.clock });
    const cycle = records.get('feed.cycle');

    const plan = wordsPlanOf(scheduler);
    expect(slotsOf(plan)).toEqual(['2026-10-14T09:00', '2026-10-15T09:00', '2026-10-16T09:00']);
    expect(wordAt(plan, '2026-10-14T09:00')).toBe(wordsOfTheDayIn(app).get('2026-10-14'));

    // The reader reads the last unseen Words in the Feed.
    await readTo(app, time, 2);
    await app.feed.show(undefined);

    expect(wordsPlanOf(scheduler)).toEqual([]);
    expect(records.get('feed.cycle')).toBe(cycle);
  });
});

describe('the Reserved Words', () => {
  it("keep each notification's Word for the next app run, also a Word given out of the Cycle's order", async () => {
    const records = new Map<string, string>();
    const { app, scheduler } = await run({ records });
    const before = planOf(scheduler);
    await app.hide({ kind: 'entry', entryId: wordAt(before, '2026-10-16T09:00') });
    const after = planOf(scheduler);
    // The notification after it keeps its Word, so the plan no longer follows the Cycle's order.
    expect(wordAt(after, '2026-10-17T09:00')).toBe(wordAt(before, '2026-10-17T09:00'));

    const { scheduler: next } = await run({ records });

    expect(planOf(next)).toEqual(after);
  });

  it("are replaced whole: a changed time's Word is no longer its day's morning Word", async () => {
    const time = fakeClock(start);
    const records = new Map<string, string>();
    const { app, scheduler } = await run({ records, clock: time.clock });
    const nine = wordAt(planOf(scheduler), '2026-10-15T09:00');

    await app.notifications.keepTime('word', '13:00');
    const one = wordAt(planOf(scheduler), '2026-10-15T13:00');

    time.set('2026-10-15T14:00:00+03:00');
    const { app: later } = await run({ records, clock: time.clock });

    expect(nine).not.toBe(one);
    expect(wordsOfTheDayIn(later).get('2026-10-15')).toBe(one);
  });

  it("give no Word of the Day a morning Word Seen, out of the Cycle or the day before's Word of the Day", async () => {
    const time = fakeClock('2026-10-14T20:00:00+03:00');
    const records = new Map<string, string>();
    const { scheduler } = await run({ records, clock: time.clock });
    const morning = wordAt(planOf(scheduler), '2026-10-15T09:00');

    time.set('2026-10-15T10:00:00+03:00');
    const seen = await run({
      records: new Map([...records, [`feed.seen.${morning}`, '1']]),
      clock: time.clock,
    });
    const outOfCycle = await run({
      records: new Map(records),
      clock: time.clock,
      words: manyWords.filter(({ id }) => id !== morning),
    });
    const dayBefore = await run({
      records: new Map([
        ...records,
        ['feed.wordOfTheDay', JSON.stringify({ entryId: morning, date: '2026-10-14' })],
      ]),
      clock: time.clock,
    });

    for (const { app } of [seen, outOfCycle, dayBefore]) {
      const today = wordsOfTheDayIn(app).get('2026-10-15');
      expect(today).toBeDefined();
      expect(today).not.toBe(morning);
    }
  });
});

/** The records of an Active Day on each of the local dates. */
const activeOn = (dates: readonly string[]) =>
  dates.map((date): [string, string] => [`activeDays.${date}`, 'true']);

/** The record of XP earned on a local date. */
const xpOn = (date: string, amount: number): [string, string] => [
  `xp.xp-${date}-${String(amount)}`,
  JSON.stringify({ kind: 'xp', date, at: `${date}T07:00:00.000Z`, source: 'game-round', amount }),
];

/** The record of a Daily Goal in Words set on a local date. */
const goalFrom = (date: string, goal: number): [string, string] => [
  `xp.word-goal-${date}`,
  JSON.stringify({ kind: 'word-goal', date, at: `${date}T06:00:00.000Z`, goal }),
];

/** The records of a Weekly Goal set on a local date: a Daily Goal of none and the week's at one instant. */
const weekGoalFrom = (date: string, goal: number): [string, string][] => [
  [
    `xp.word-goal-none-${date}`,
    JSON.stringify({ kind: 'word-goal', date, at: `${date}T06:00:00.000Z`, goal: null }),
  ],
  [
    `xp.week-goal-${date}`,
    JSON.stringify({ kind: 'week-goal', date, at: `${date}T06:00:00.000Z`, goal }),
  ],
];

/** The record of the Daily Goal met on a local date. */
const goalMetOn = (date: string): [string, string] => [
  `xp.goal-met-${date}`,
  JSON.stringify({ kind: 'goal-met', date, at: `${date}T07:00:00.000Z` }),
];

/** A Daily Goal of 10 Words set before the first day of the tests. */
const goalSet = goalFrom('2026-10-01', 10);

/** The record of a Streak freeze consumed for a missed local date. */
const frozenOn = (date: string): [string, string] => [
  `xp.freeze-${date}`,
  JSON.stringify({ kind: 'freeze', date, at: `${date}T07:00:00.000Z` }),
];

/** The record of a Break of `days` started on a local date. */
const breakFrom = (date: string, days: number): [string, string] => [
  `xp.break-${date}`,
  JSON.stringify({ kind: 'break', date, at: `${date}T07:00:00.000Z`, days }),
];

/** The body of the evening notification planned on a local date, or nothing. */
function eveningOf(plan: readonly PlannedNotification[], date: string): string | undefined {
  const evening = plan.find(
    (notification) => notification.kind === 'evening' && notification.date === date,
  );
  return evening?.body;
}

/** A Streak of 7 Active Days up to yesterday, 2026-10-13. */
const sevenDays = datesFrom('2026-10-07', 7);

describe('the evening notification', () => {
  it('plans the Word of the Day at the earliest time and one evening slot at the latest, never more than 2 a day', async () => {
    const { scheduler } = await run({ records: new Map([goalSet]) });

    const plan = planOf(scheduler);
    const perDay = new Map<string, number>();
    for (const { date } of plan) perDay.set(date, (perDay.get(date) ?? 0) + 1);
    expect(Math.max(...perDay.values())).toBe(2);
    expect(plan.filter(({ time }) => time === '13:00')).toEqual([]);
    expect(plan.filter(({ time }) => time === '09:00').every(({ kind }) => kind === 'word')).toBe(
      true,
    );
    expect(plan.find(({ date, time }) => date === '2026-10-14' && time === '19:00')).toMatchObject({
      kind: 'evening',
      message: 'goalNotMet',
      body: goalNotMet,
      editionId: 'test',
    });
  });

  it('plans one notification a day when only one time is set', async () => {
    const records = new Map([goalSet, ['notifications.times', JSON.stringify(['09:00'])]]);
    const { scheduler } = await run({ records });

    const plan = planOf(scheduler);
    expect(plan.length).toBeGreaterThan(1);
    expect(new Set(plan.map(({ date }) => date)).size).toBe(plan.length);
    expect(plan.every(({ time }) => time === '09:00')).toBe(true);
  });

  it('covers 14 days with 5 times stored before ADR 0200: only the earliest and the latest take a slot', async () => {
    const times = ['09:00', '11:00', '13:00', '15:00', '19:00'];
    const { scheduler } = await run({
      records: new Map([goalSet, ['notifications.times', JSON.stringify(times)]]),
    });

    const plan = planOf(scheduler);
    expect(plan).toHaveLength(28);
    expect(new Set(plan.map(({ time }) => time))).toEqual(new Set(['09:00', '19:00']));
    expect(new Set(plan.map(({ date }) => date)).size).toBeGreaterThanOrEqual(14);
  });

  it('warns of the Streak while it is 7 or more, today is below 5 XP and no freeze is held', async () => {
    const records = new Map([goalSet, ...activeOn(sevenDays), xpOn('2026-10-14', 4)]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    const plan = planOf(scheduler);
    expect(eveningOf(plan, '2026-10-14')).toBe(streakWarning);
    // With no open tomorrow, today's miss breaks the Streak: the goal not met is left to notify of.
    expect(eveningOf(plan, '2026-10-15')).toBe(goalNotMet);
  });

  it('warns of the Streak once the freezes held are used up', async () => {
    const records = new Map([
      ...activeOn(datesFrom('2026-10-01', 9)),
      frozenOn('2026-10-10'),
      frozenOn('2026-10-11'),
      ...activeOn(['2026-10-12', '2026-10-13']),
    ]);
    const { scheduler } = await run({ records });

    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(streakWarning);
  });

  it('notifies of the goal not met, not the Streak, while a freeze is held', async () => {
    const records = new Map([goalSet, ...activeOn(sevenDays)]);
    const { scheduler } = await run({ records });

    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(goalNotMet);
  });

  it('notifies of the goal not met, not the Streak, below a Streak of 7', async () => {
    const records = new Map([goalSet, ...activeOn(sevenDays.slice(1))]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(goalNotMet);
  });

  it('warns of the Streak, not the goal, while a set goal is not met, however much XP today has', async () => {
    const records = new Map([goalSet, ...activeOn(sevenDays), xpOn('2026-10-14', 50)]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(streakWarning);
  });

  it('plans no evening notification once today has 5 XP and no goal is set', async () => {
    const records = new Map([...activeOn(sevenDays), xpOn('2026-10-14', 5)]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    const plan = planOf(scheduler);
    expect(eveningOf(plan, '2026-10-14')).toBeUndefined();
    expect(plan.some(({ kind, date }) => kind === 'word' && date === '2026-10-14')).toBe(true);
  });

  it("notifies of the goal not met while today's Words Seen are below it", async () => {
    const records = new Map([
      goalFrom('2026-10-01', 2),
      [
        'history.w_000',
        JSON.stringify({ seenAt: '2026-10-14T04:00:00.000Z', wordOfTheDay: false }),
      ],
    ]);
    const { scheduler } = await run({ records });

    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(goalNotMet);
  });

  it('plans no evening notification today once the goal is met', async () => {
    const records = new Map([goalSet, ...activeOn(sevenDays), goalMetOn('2026-10-14')]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    const plan = planOf(scheduler);
    expect(eveningOf(plan, '2026-10-14')).toBeUndefined();
    expect(plan.filter(({ date }) => date === '2026-10-14')).toHaveLength(1);
    // Today is an Active Day, so tomorrow the Streak of 8 is at risk.
    expect(eveningOf(plan, '2026-10-15')).toBe(streakWarning);
  });

  it('plans no evening notification on the days of a Break', async () => {
    const records = new Map([...activeOn(sevenDays), breakFrom('2026-10-14', 3)]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    const plan = planOf(scheduler);
    for (const date of datesFrom('2026-10-14', 3)) expect(eveningOf(plan, date)).toBeUndefined();
    // The Break kept the Streak of 7, which its first day after puts at risk.
    expect(eveningOf(plan, '2026-10-17')).toBe(streakWarning);
  });

  it("drops today's evening notification once a new goal is met", async () => {
    const records = new Map([
      goalSet,
      [
        'history.w_000',
        JSON.stringify({ seenAt: '2026-10-14T04:00:00.000Z', wordOfTheDay: false }),
      ],
    ]);
    const { app, scheduler } = await run({ records });
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(goalNotMet);

    await app.xpLog.setDailyGoal(1);

    await vi.waitFor(() => {
      expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
    });
  });

  it("moves the Streak warning from today's evening to tomorrow's once today reaches 5 XP", async () => {
    const records = new Map([...activeOn(sevenDays), xpOn('2026-10-14', 4)]);
    const { app, scheduler, userState } = await run({ records, switchedOff: ['streakFreezes'] });
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(streakWarning);
    expect(eveningOf(planOf(scheduler), '2026-10-15')).toBe(noWordToday);

    const award = app.xpLog.award({ source: 'quick-question' });
    await userState.write(award.changes);
    award.commit();

    await vi.waitFor(() => {
      expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
    });
    expect(eveningOf(planOf(scheduler), '2026-10-15')).toBe(streakWarning);
  });

  it('plans again on a later change after the device failed to take the plan an XP change made, with nothing rejected unhandled', async () => {
    const fake = createFakeNotificationScheduler();
    let failing = false;
    let failed = 0;
    const scheduler: FakeNotificationScheduler = {
      ...fake,
      get plan() {
        return fake.plan;
      },
      replacePlan(plan) {
        if (!failing) return fake.replacePlan(plan);
        failed += 1;
        return Promise.reject(new Error('The device took no plan'));
      },
    };
    const records = new Map([
      goalSet,
      [
        'history.w_000',
        JSON.stringify({ seenAt: '2026-10-14T04:00:00.000Z', wordOfTheDay: false }),
      ],
    ]);
    const { app } = await run({ records, scheduler });

    failing = true;
    await app.xpLog.setDailyGoal(1);
    await vi.waitFor(() => {
      expect(failed).toBe(1);
    });
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(goalNotMet);

    failing = false;
    await app.notifications.setSound(false);
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
  });

  it('sends neither the Streak warning nor the goal-not-met notification while the reader hides the counters', async () => {
    const records = new Map([
      ...activeOn(sevenDays),
      xpOn('2026-10-14', 4),
      ['settings.hideStreak', 'true'] as [string, string],
    ]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    const plan = planOf(scheduler);
    expect(plan.filter(({ kind }) => kind === 'evening')).toEqual([]);
    expect(plan.filter(({ time }) => time === '19:00')).toEqual([]);
    expect(plan.some(({ kind }) => kind === 'word')).toBe(true);
  });

  it('plans only the Word of the Day with one Notification time', async () => {
    const records = new Map([['notifications.times', JSON.stringify(['09:00'])]]);
    const { scheduler } = await run({ records });

    const plan = planOf(scheduler);
    expect(plan.every(({ kind, time }) => kind === 'word' && time === '09:00')).toBe(true);
  });
});

describe('the farewell of the 1.0 plan', () => {
  it('fires once, at the last time of the 14th day, which brings no more than 2', async () => {
    const { scheduler } = await run({ politePause: true });

    const plan = planOf(scheduler);
    expect(plan.filter(({ kind }) => kind === 'farewell')).toEqual([
      expect.objectContaining({ date: '2026-10-28', time: '19:00', body: farewell }),
    ]);
    expect(plan.filter(({ date }) => date === '2026-10-28').map(({ kind }) => kind)).toEqual([
      'word',
      'farewell',
    ]);
    expect(plan.at(-1)?.kind).toBe('farewell');
  });

  it('ends the pause in silence with the farewell switched off', async () => {
    const { scheduler } = await run({
      politePause: true,
      switchedOff: ['notificationFarewell'],
    });

    const plan = planOf(scheduler);
    expect(plan.filter(({ kind }) => kind === 'farewell')).toEqual([]);
    expect(plan.at(-1)?.date).toBe('2026-10-28');
    expect(plan.some(({ date }) => date > '2026-10-28')).toBe(false);
  });
});

describe('the next morning notification', () => {
  it("is the earliest time's notification this morning while it is ahead, as the plan holds it", async () => {
    const { app, scheduler } = await run();

    const morning = await app.notifications.nextMorning();

    const planned = planOf(scheduler).find(
      ({ date, time }) => date === '2026-10-14' && time === '09:00',
    );
    expect(planned?.kind).toBe('word');
    expect(morning).toEqual({
      wordId: wordIdOf(planned),
      body: planned?.body,
      time: { hour: 9, minute: 0 },
    });
    expect(morning?.wordId).toBe(wordsOfTheDayIn(app).get('2026-10-14'));
  });

  it("is the next day's once this morning's time has passed", async () => {
    const { app, scheduler } = await run({ clock: fakeClock('2026-10-14T10:00:00+03:00').clock });

    const morning = await app.notifications.nextMorning();

    expect(morning).toMatchObject({
      wordId: wordAt(planOf(scheduler), '2026-10-15T09:00'),
      time: { hour: 9, minute: 0 },
    });
  });

  it('is the same while the device does not let the app notify, and plans nothing', async () => {
    const allowed = await run();
    const scheduler = createFakeNotificationScheduler({ permission: 'not-asked' });
    const notAsked = await run({ scheduler });

    expect(await notAsked.app.notifications.nextMorning()).toEqual(
      await allowed.app.notifications.nextMorning(),
    );
    expect(scheduler.plan ?? []).toEqual([]);
  });

  it("is today's Word of the Day with no time while notifications are off, and nothing once it is Seen", async () => {
    const time = fakeClock(start);
    const { app } = await run({ clock: time.clock });
    await app.notifications.setOn(false);

    const today = wordsOfTheDayIn(app).get('2026-10-14');
    if (today === undefined) throw new Error('No Word of the Day');
    expect(await app.notifications.nextMorning()).toEqual({
      wordId: today,
      body: `The meaning of ${today.slice(2)}.`,
      time: undefined,
    });

    await readTo(app, time, 1);

    expect(await app.notifications.nextMorning()).toBeUndefined();
  });

  it('is nothing with notifications switched off', async () => {
    const { app } = await run({ switchedOff: ['notifications'] });

    expect(await app.notifications.nextMorning()).toBeUndefined();
  });
});

describe('the plan made again', () => {
  it('gives a new time the Words after the furthest planned, not the Word of a notification passed unopened', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });
    const passed = wordAt(planOf(scheduler), '2026-10-14T09:00');

    time.set('2026-10-14T09:30:00+03:00');
    await app.notifications.keepTime('word', '07:00');

    const plan = planOf(scheduler);
    expect(plan.map(wordIdOf)).not.toContain(passed);
    expect(wordAt(plan, '2026-10-15T07:00')).not.toBe(passed);
  });

  it('titles every notification with the one template of an Edition with one, and alternates two', async () => {
    const one = await run({ titles: ['Одне: {word}'] });
    const two = await run({ titles: ['А: {word}', 'Б: {word}'] });

    expect(new Set(wordsPlanOf(one.scheduler).map((n) => templateOf(titleOf(n))))).toEqual(
      new Set(['Одне']),
    );
    const used = wordsPlanOf(two.scheduler).map((n) => templateOf(titleOf(n)));
    expect(used.slice(0, 4)).toEqual(['А', 'Б', 'А', 'Б']);
    expect(used.slice(1).every((template, index) => template !== used[index])).toBe(true);
  });
});

describe('the slots of the plan', () => {
  it('starts at the next time ahead, keeps time order and ends after 14 days of times', async () => {
    const { scheduler } = await run({
      records: new Map([goalSet]),
      clock: fakeClock('2026-10-14T10:00:00+03:00').clock,
    });

    const slots = slotsOf(planOf(scheduler));
    expect(slots).toHaveLength(28);
    expect(slots[0]).toBe('2026-10-14T19:00');
    expect(slots.at(-1)).toBe('2026-10-28T09:00');
    expect([...slots].sort()).toEqual(slots);
  });

  it.each([false, true])(
    'plans nothing today once its last time is due this minute (polite pause %s)',
    async (politePause) => {
      const { scheduler } = await run({
        records: new Map([goalSet]),
        clock: fakeClock('2026-10-14T19:00:30+03:00').clock,
        politePause,
      });

      expect(planOf(scheduler).filter(({ date }) => date === '2026-10-14')).toEqual([]);
    },
  );
});

describe('the title templates of the plan', () => {
  /** The records of one 10:00 Notification time and the stored title templates. */
  const withTitles = (stored: object) =>
    new Map([
      ['notifications.times', JSON.stringify(['10:00'])],
      ['notifications.titles', JSON.stringify(stored)],
    ]);

  it('draws among every template when the last one that came is no longer in the list', async () => {
    const { scheduler } = await run({
      records: withTitles({ last: 10, planned: {} }),
      titles,
      random: { next: () => 0.95 },
    });

    expect(templateOf(titleOf(planOf(scheduler)[0]))).toBe('Шаблон 9');
  });

  it('keeps the template of a notification planned again, unless it repeats the one before or is gone', async () => {
    const { scheduler } = await run({
      records: withTitles({
        planned: { '2026-10-14T10:00': 7, '2026-10-15T10:00': 7, '2026-10-16T10:00': 10 },
      }),
      titles,
    });

    const used = planOf(scheduler).map((notification) => templateOf(titleOf(notification)));
    expect(used.slice(0, 4)).toEqual(['Шаблон 7', 'Шаблон 2', 'Шаблон 3', 'Шаблон 2']);
  });

  it('never repeats the template of the latest notification that has come, one due this minute too', async () => {
    const { scheduler } = await run({
      records: withTitles({
        last: 7,
        planned: {
          '2026-10-13T09:00': 4,
          '2026-10-14T09:00': 2,
          '2026-10-12T09:00': 6,
          '2026-10-14T19:00': 5,
        },
      }),
      clock: fakeClock('2026-10-14T09:00:30+03:00').clock,
      titles,
    });

    // 0.25 of the 9 templates other than the second is the third, past the second: the fourth.
    expect(templateOf(titleOf(planOf(scheduler)[0]))).toBe('Шаблон 3');
  });
});

describe('the Words of the plan', () => {
  it('gives the Words in the order of the Feed', async () => {
    const { app, scheduler } = await run();
    const planned = wordsPlanOf(scheduler).map(wordIdOf);

    for (let position = 0; position < 6; position += 1) await app.feed.show(position);

    expect(app.feed.cards.slice(0, 6).map((card) => card.entryId)).toEqual(planned.slice(0, 6));
  });

  it("gives this morning's notification today's Word of the Day, not the Word stored for it", async () => {
    const time = fakeClock('2026-10-14T20:00:00+03:00');
    const records = new Map<string, string>();
    const { scheduler: first } = await run({ records, clock: time.clock });
    const stored = wordAt(planOf(first), '2026-10-15T09:00');
    const chosen = wordAt(planOf(first), '2026-10-16T09:00');

    time.set('2026-10-15T08:00:00+03:00');
    const { app, scheduler } = await run({
      records: new Map([
        ...records,
        ['feed.wordOfTheDay', JSON.stringify({ entryId: chosen, date: '2026-10-15' })],
      ]),
      clock: time.clock,
    });

    expect(wordsOfTheDayIn(app).get('2026-10-15')).toBe(chosen);
    expect(stored).not.toBe(chosen);
    expect(wordAt(planOf(scheduler), '2026-10-15T09:00')).toBe(chosen);
  });

  it('gives a new time only Words after the furthest planned, none of the plan before', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });
    const before = wordsPlanOf(scheduler).map(wordIdOf);

    time.set('2026-10-14T09:30:00+03:00');
    await app.notifications.keepTime('word', '07:00');

    const after = wordsPlanOf(scheduler).map(wordIdOf);
    expect(after).toHaveLength(14);
    expect(after.filter((wordId) => before.includes(wordId))).toEqual([]);
  });
});

describe('the Words a source takes day after day', () => {
  /**
   * The Words each day's morning and evening notifications brought over `days` days, the
   * plan made again each morning as the app's return to the foreground makes it.
   */
  async function eveningsOver(
    days: number,
    setUp: (app: Composition) => Promise<void>,
  ): Promise<{ evenings: string[]; mornings: string[] }> {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });
    await setUp(app);
    const evenings: string[] = [];
    const mornings: string[] = [];
    for (let day = 0; day < days; day += 1) {
      const date = new Date(Date.UTC(2026, 9, 14 + day)).toISOString().slice(0, 10);
      time.set(`${date}T08:00:00+03:00`);
      await app.resume();
      evenings.push(wordAt(planOf(scheduler), `${date}T20:30`));
      mornings.push(wordAt(planOf(scheduler), `${date}T09:00`));
    }
    return { evenings, mornings };
  }

  it('brings every Favorite in turn, the one that came longest ago first', async () => {
    const favorites = Array.from(
      { length: 30 },
      (_, index) => `w_${String(60 + index).padStart(3, '0')}`,
    );
    const { evenings, mornings } = await eveningsOver(40, async (app) => {
      for (const id of favorites) await app.favorites.add(id);
      await app.notifications.setCount(2);
      await app.notifications.keepTime('last', '20:30');
      await app.notifications.toggleSource('favorite');
      await app.notifications.toggleSource('new');
    });

    // Every Favorite came within 40 days of two notifications a day, at one or the other.
    const came = new Set([...evenings, ...mornings]);
    expect(favorites.filter((id) => !came.has(id))).toEqual([]);
    // Once the round is under way, the evenings take the Favorites in turn.
    const round = evenings.slice(-20);
    expect(new Set(round).size).toBe(round.length);
  });

  it('brings every Word due for Review in turn, not the first ones again and again', async () => {
    const due = Array.from(
      { length: 30 },
      (_, index) => `w_${String(60 + index).padStart(3, '0')}`,
    );
    const { evenings, mornings } = await eveningsOver(40, async (app) => {
      for (const id of due) await app.knowledge.set(id, 'unknown');
      await app.notifications.setCount(2);
      await app.notifications.keepTime('last', '20:30');
      await app.notifications.toggleSource('due');
      await app.notifications.toggleSource('new');
    });

    const came = new Set([...evenings, ...mornings]);
    expect(due.filter((id) => !came.has(id))).toEqual([]);
  });

  it('keeps the plan as it was when nothing changed', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });
    for (let index = 0; index < 30; index += 1)
      await app.favorites.add(`w_${String(60 + index).padStart(3, '0')}`);
    await app.notifications.setCount(2);
    await app.notifications.toggleSource('favorite');
    await app.notifications.askPermission();
    const before = planOf(scheduler);

    await app.notifications.askPermission();

    expect(planOf(scheduler)).toEqual(before);
  });
});

describe('the evening notification around a Break and the XP log', () => {
  it('keeps the evenings before a Break that starts tomorrow, as a device ahead in time synced it', async () => {
    const records = new Map([goalSet, breakFrom('2026-10-15', 3)]);
    const { scheduler } = await run({ records });

    const plan = planOf(scheduler);
    expect(eveningOf(plan, '2026-10-14')).toBe(goalNotMet);
    for (const date of datesFrom('2026-10-15', 3)) expect(eveningOf(plan, date)).toBeUndefined();
    expect(eveningOf(plan, '2026-10-18')).toBe(goalNotMet);
  });

  it('never warns of the Streak with the XP log off', async () => {
    const records = new Map([...activeOn(sevenDays), xpOn('2026-10-14', 4)]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes', 'xpLog'] });

    const plan = planOf(scheduler);
    // Opening the app makes today an Active Day with the XP log off, so today stays silent.
    expect(eveningOf(plan, '2026-10-14')).toBeUndefined();
    expect(eveningOf(plan, '2026-10-15')).toBe(noWordToday);
    expect(plan.some(({ body }) => body === streakWarning)).toBe(false);
  });
});

describe('the evening notification without a Daily Goal', () => {
  /** Earns 6 XP on the clock's date, which makes it an Active Day. */
  async function earnActiveDay(app: Composition, userState: UserState): Promise<void> {
    for (let answer = 0; answer < 3; answer += 1) {
      const award = app.xpLog.award({ source: 'quick-question' });
      await userState.write(award.changes);
      award.commit();
    }
  }

  const cases: { goal: string; records: [string, string][]; switchedOff?: FeatureSwitch[] }[] = [
    { goal: 'a Weekly Goal', records: weekGoalFrom('2026-10-01', 50) },
    { goal: 'no goal ever set', records: [] },
    { goal: 'the Daily Goal switched off', records: [goalSet], switchedOff: ['dailyGoal'] },
  ];

  it.each(cases)(
    'comes on each evening whose date is no Active Day yet, with $goal',
    async ({ records, switchedOff }) => {
      const { scheduler } = await run({ records: new Map(records), switchedOff });

      const plan = planOf(scheduler);
      expect(plan.find(({ date, time }) => date === '2026-10-14' && time === '19:00')).toEqual({
        kind: 'evening',
        message: 'noWordToday',
        body: noWordToday,
        editionId: 'test',
        date: '2026-10-14',
        time: '19:00',
        sound: { file: 'notification.wav' },
      });
      expect(eveningOf(plan, '2026-10-15')).toBe(noWordToday);
    },
  );

  it.each(cases)(
    'does not come on a date that is an Active Day already, with $goal',
    async ({ records, switchedOff }) => {
      const { scheduler } = await run({
        records: new Map([...records, xpOn('2026-10-14', 5)]),
        switchedOff,
      });

      const plan = planOf(scheduler);
      expect(eveningOf(plan, '2026-10-14')).toBeUndefined();
      expect(eveningOf(plan, '2026-10-15')).toBe(noWordToday);
    },
  );

  it("is taken off today's plan once today becomes an Active Day, and not a point before", async () => {
    const records = new Map([...weekGoalFrom('2026-10-01', 50), xpOn('2026-10-14', 2)]);
    const { app, scheduler, userState } = await run({ records });
    const answer = async () => {
      const award = app.xpLog.award({ source: 'quick-question' });
      await userState.write(award.changes);
      award.commit();
      await settle();
    };

    await answer();
    expect(app.xpLog.state.today).toBe(4);
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(noWordToday);

    await answer();
    await vi.waitFor(() => {
      expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
    });
    expect(eveningOf(planOf(scheduler), '2026-10-15')).toBe(noWordToday);
  });

  it('follows the goal from a Daily to a Weekly one, to none and back', async () => {
    const { app, scheduler } = await run({ records: new Map([goalSet]) });
    const comes = (body: string) =>
      vi.waitFor(() => {
        const plan = planOf(scheduler);
        expect([eveningOf(plan, '2026-10-14'), eveningOf(plan, '2026-10-15')]).toEqual([
          body,
          body,
        ]);
      });
    await comes(goalNotMet);

    await app.xpLog.setWeeklyGoal(50);
    await comes(noWordToday);

    await app.xpLog.setDailyGoal(10);
    await comes(goalNotMet);

    await app.xpLog.setDailyGoal(null);
    await comes(noWordToday);
  });

  it.each([
    { goal: 'no goal', words: 1, xp: 0, records: [] },
    { goal: 'a Weekly Goal', words: 1, xp: 1, records: weekGoalFrom('2026-10-01', 50) },
    { goal: 'a Weekly Goal', words: 4, xp: 4, records: weekGoalFrom('2026-10-01', 50) },
  ])(
    "is taken off this morning's plan once $words Words are Seen, too few for an Active Day, with $goal",
    async ({ words, xp, records }) => {
      const time = fakeClock(start);
      const { app, scheduler } = await run({ records: new Map(records), clock: time.clock });
      expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(noWordToday);

      time.set('2026-10-14T13:00:00+03:00');
      await readTo(app, time, words - 1);
      await app.feed.show(undefined);

      await vi.waitFor(() => {
        expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
      });
      expect(app.history.list).toHaveLength(words);
      expect(app.xpLog.state.today).toBe(xp);
      expect(eveningOf(planOf(scheduler), '2026-10-15')).toBe(noWordToday);
    },
  );

  it('stays off today after the Words Seen today are cleared from History', async () => {
    const time = fakeClock(start);
    const { app, scheduler } = await run({ clock: time.clock });
    await readTo(app, time, 0);
    await app.feed.show(undefined);

    await app.history.clear();
    await app.resume();

    expect(app.history.list).toEqual([]);
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
  });

  it('comes on a day whose only Words Seen are of the day before', async () => {
    const records = new Map([
      [
        'history.w_000',
        JSON.stringify({ seenAt: '2026-10-13T17:00:00.000Z', wordOfTheDay: false }),
      ],
    ]);
    const { scheduler } = await run({ records });

    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(noWordToday);
  });

  it('is taken off by a Word Seen on another device, once Sync brings it', async () => {
    const { app, scheduler, userState } = await run();
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(noWordToday);

    await userState.write(
      new Map([
        [
          'history.w_050',
          JSON.stringify({ seenAt: '2026-10-14T04:00:00.000Z', wordOfTheDay: false }),
        ],
      ]),
    );
    await app.changedOutside();

    await vi.waitFor(() => {
      expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
    });
    expect(eveningOf(planOf(scheduler), '2026-10-15')).toBe(noWordToday);
  });

  it("is taken off today's plan by an Active Day also after the day's first plan failed", async () => {
    const fake = createFakeNotificationScheduler();
    let failing = false;
    const scheduler: FakeNotificationScheduler = {
      ...fake,
      get plan() {
        return fake.plan;
      },
      permission: () =>
        failing ? Promise.reject(new Error('No answer')) : Promise.resolve('allowed'),
    };
    const time = fakeClock('2026-10-13T08:00:00+03:00');
    const { app, userState } = await run({ clock: time.clock, scheduler });
    failing = true;
    time.set(start);
    await app.resume();
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(noWordToday);

    failing = false;
    await earnActiveDay(app, userState);

    await vi.waitFor(() => {
      expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
    });
  });

  it('is taken off by an Active Day when the app opened with no answer on the permission', async () => {
    const fake = createFakeNotificationScheduler();
    let failing = false;
    const scheduler: FakeNotificationScheduler = {
      ...fake,
      get plan() {
        return fake.plan;
      },
      permission: () =>
        failing ? Promise.reject(new Error('No answer')) : Promise.resolve('allowed'),
    };
    const records = new Map<string, string>();
    await run({ records, scheduler });
    failing = true;
    const { app, userState } = await run({ records, scheduler });
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(noWordToday);

    failing = false;
    await earnActiveDay(app, userState);

    await vi.waitFor(() => {
      expect(eveningOf(planOf(scheduler), '2026-10-14')).toBeUndefined();
    });
  });

  it('is taken off the plan by an Active Day of the date a time-zone change moved to, with the app open', async () => {
    const time = fakeClock('2026-10-14T18:30:00-04:00');
    time.moveTo('America/New_York');
    const { app, scheduler, userState } = await run({ clock: time.clock });
    expect(eveningOf(planOf(scheduler), '2026-10-15')).toBe(noWordToday);

    time.moveTo('Europe/Kyiv');
    await earnActiveDay(app, userState);

    await vi.waitFor(() => {
      expect(eveningOf(planOf(scheduler), '2026-10-15')).toBeUndefined();
    });
  });

  it('gives way to the Streak warning, one message an evening', async () => {
    const records = new Map([...weekGoalFrom('2026-10-01', 50), ...activeOn(sevenDays)]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    const plan = planOf(scheduler);
    expect(eveningOf(plan, '2026-10-14')).toBe(streakWarning);
    // With no open tomorrow, today's miss breaks the Streak.
    expect(eveningOf(plan, '2026-10-15')).toBe(noWordToday);
    const evenings = plan.filter(({ kind }) => kind === 'evening').map(({ date }) => date);
    expect(new Set(evenings).size).toBe(evenings.length);
  });

  it('comes in place of the Streak warning while the reader hides the Streak', async () => {
    const records = new Map([
      ...activeOn(sevenDays),
      ['settings.streakShown', 'false'] as [string, string],
    ]);
    const { scheduler } = await run({ records, switchedOff: ['streakFreezes'] });

    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(noWordToday);
  });

  it('does not come on the days of a Break, and comes on the first day after', async () => {
    const records = new Map([breakFrom('2026-10-14', 3)]);
    const { scheduler } = await run({ records });

    const plan = planOf(scheduler);
    for (const date of datesFrom('2026-10-14', 3)) expect(eveningOf(plan, date)).toBeUndefined();
    expect(eveningOf(plan, '2026-10-17')).toBe(noWordToday);
  });

  it('does not come while the Reminder is off, and comes once it is on', async () => {
    const { app, scheduler } = await run();
    await app.notifications.setReminder(false);
    expect(planOf(scheduler).filter(({ kind }) => kind === 'evening')).toEqual([]);
    expect(planOf(scheduler).some(({ kind }) => kind === 'word')).toBe(true);

    await app.notifications.setReminder(true);
    expect(eveningOf(planOf(scheduler), '2026-10-14')).toBe(noWordToday);
  });
});

describe('the next morning notification of an empty Cycle', () => {
  it('is nothing when the Cycle has no Word for it', async () => {
    const { app } = await run({ words: [] });

    expect(await app.notifications.nextMorning()).toBeUndefined();
  });
});

describe('the morning Words of the daily wallpaper', () => {
  /** The Word of each day the daily wallpaper lists, by its local date. */
  async function wallpaperWords(app: Composition): Promise<Map<string, string>> {
    const days = (await app.dailyWallpaper.days()) ?? [];
    return new Map(days.map(({ date, card }) => [date, card.entryId]));
  }
  const comingDays = Array.from({ length: 7 }, (_, index) => `2026-10-${String(15 + index)}`);

  it('are Reserved for a reader without notifications, who gets none, and become the Words of the Day', async () => {
    const time = fakeClock(start);
    const records = new Map<string, string>();
    const { app, scheduler } = await run({ records, clock: time.clock, dailyWallpaper: true });
    await app.notifications.setOn(false);
    await app.feed.show(0);

    const words = await wallpaperWords(app);

    expect(planOf(scheduler)).toEqual([]);
    expect([...words.keys()]).toEqual(['2026-10-14', ...comingDays]);
    expect(new Set(words.values()).size).toBe(8);

    time.set('2026-10-15T07:00:00+03:00');
    const { app: next } = await run({ records, clock: time.clock, dailyWallpaper: true });
    await next.feed.show(0);
    expect(wordsOfTheDayIn(next).get('2026-10-15')).toBe(words.get('2026-10-15'));
    // The days still ahead keep their Words.
    expect((await wallpaperWords(next)).get('2026-10-16')).toBe(words.get('2026-10-16'));
  });

  it('are Reserved while the device does not let the app notify, and stay once it does', async () => {
    const scheduler = createFakeNotificationScheduler({ permission: 'not-asked' });
    const { app } = await run({ scheduler, dailyWallpaper: true });
    const words = await wallpaperWords(app);
    expect(planOf(scheduler)).toEqual([]);
    expect([...words.keys()]).toEqual(expect.arrayContaining(comingDays));

    await app.notifications.askPermission();

    expect(wordAt(planOf(scheduler), '2026-10-15T09:00')).toBe(words.get('2026-10-15'));
  });

  it('are Reserved for the days of the week no notification comes on', async () => {
    const { app, scheduler } = await run({ dailyWallpaper: true });
    // 17 and 18 October 2026 are a Saturday and a Sunday.
    await app.notifications.toggleDay(6);
    await app.notifications.toggleDay(7);

    const words = await wallpaperWords(app);

    const plan = planOf(scheduler);
    expect(wordAt(plan, '2026-10-16T09:00')).toBe(words.get('2026-10-16'));
    expect(slotsOf(plan)).not.toContain('2026-10-17T09:00');
    expect(slotsOf(plan)).not.toContain('2026-10-18T09:00');
    expect([...words.keys()]).toEqual(expect.arrayContaining(comingDays));
    expect(new Set(words.values()).size).toBe(words.size);
  });

  it('are replaced once Seen, and tell the daily wallpaper', async () => {
    const time = fakeClock(start);
    const scheduler = createFakeNotificationScheduler({ permission: 'not-asked' });
    const { app } = await run({ clock: time.clock, scheduler, dailyWallpaper: true });
    const before = await wallpaperWords(app);
    const changed = vi.fn();
    app.dailyWallpaper.subscribe(changed);

    await readTo(app, time, 2);

    const seen = app.feed.cards.slice(0, 2).map(({ entryId }) => entryId);
    expect([...before.values()]).toContain(seen[1]);
    const after = await wallpaperWords(app);
    expect([...after].filter(([date]) => date !== '2026-10-14')).toHaveLength(7);
    expect(comingDays.map((date) => after.get(date))).not.toContain(seen[1]);
    expect(changed).toHaveBeenCalled();
  });
});

describe('a change between two plans', () => {
  const draft = { text: 'накастлик', meaning: 'Тумбочка.', partOfSpeech: 'noun' } as const;
  type Run = Awaited<ReturnType<typeof run>>;

  /** An answer of the Quick Question, which earns XP. */
  async function earnXp({ app, userState }: Run): Promise<void> {
    const award = app.xpLog.award({ source: 'quick-question' });
    await userState.write(award.changes);
    award.commit();
  }
  /** An Own Word added with the notifications showing them or not; its id. */
  async function addOwnWord({ app }: Run, shown = true): Promise<string> {
    await app.ownWords.setPlace('notifications', shown);
    const added = await app.ownWords.add(draft);
    if (!added.ok) throw new Error('The Own Word was refused');
    return added.word.ownWordId;
  }

  const cases: {
    name: string;
    plansAgain: boolean;
    change: (opened: Run, ownWordId: string) => Promise<unknown>;
    records?: [string, string][];
    denied?: boolean;
  }[] = [
    {
      name: "XP that takes tonight's Reminder off",
      plansAgain: true,
      records: [xpOn('2026-10-14', 4)],
      change: earnXp,
    },
    {
      name: 'XP on a day already Active',
      plansAgain: false,
      records: [xpOn('2026-10-14', 10)],
      change: earnXp,
    },
    {
      name: 'an Own Word deleted',
      plansAgain: true,
      change: ({ app }, id) => app.ownWords.delete(id),
    },
    {
      name: 'an Own Word marked',
      plansAgain: false,
      records: [xpOn('2026-10-14', 10)],
      change: ({ app }, id) => app.ownWords.mark(id, 'known'),
    },
    {
      name: 'XP without the permission',
      plansAgain: false,
      denied: true,
      records: [xpOn('2026-10-14', 4)],
      change: earnXp,
    },
  ];
  it.each(cases)(
    '$name: plans again $plansAgain',
    async ({ plansAgain, change, records, denied }) => {
      const scheduler = createFakeNotificationScheduler({
        permission: denied ? 'denied' : 'allowed',
      });
      const opened = await run({ scheduler, records: new Map(records) });
      const id = await addOwnWord(opened);
      await settle();
      const replacePlan = vi.spyOn(scheduler, 'replacePlan');

      await change(opened, id);
      await settle();

      expect(replacePlan.mock.calls.length > 0).toBe(plansAgain);
    },
  );

  it('is an Own Word the notifications do not show: plans nothing again', async () => {
    const opened = await run();
    await settle();
    const replacePlan = vi.spyOn(opened.scheduler, 'replacePlan');

    await addOwnWord(opened, false);
    await settle();

    expect(replacePlan).not.toHaveBeenCalled();
  });
});
