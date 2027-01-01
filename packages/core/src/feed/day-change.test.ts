import { describe, expect, it, vi } from 'vitest';

import { openComposition, type Clock, type Composition, type PlannedNotification } from '../index';
import { type UserStateChanges } from '../ports';
import {
  createFakeNotificationScheduler,
  createMemoryContentPort,
  type FakeNotificationScheduler,
} from '../testing';
import { fakeClock, testEdition, word, wordIdOf } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** More Words than the plan holds, so every notification gets one. */
const words = Array.from({ length: 60 }, (_, index) => word(`w_${String(index).padStart(2, '0')}`));

/**
 * The Core composition of one app run over the records, with the fake
 * scheduler and every write it makes kept.
 */
async function run({
  clock,
  records = new Map<string, string>(),
  scheduler = createFakeNotificationScheduler(),
  refuses = () => false,
}: {
  /** Whether the store refuses a write, as a full or locked device does. */
  refuses?: (changes: UserStateChanges) => boolean;
  clock: Clock;
  records?: Map<string, string>;
  scheduler?: FakeNotificationScheduler;
}) {
  const memory = createMemoryUserStatePort(records);
  const writes: UserStateChanges[] = [];
  const app: Composition = await openComposition({
    content: createMemoryContentPort({ words }),
    edition: testEdition({
      // With the XP log off, opening the app records the day as an Active Day, as before 1.0.
      isFeatureEnabled: (feature) => feature !== 'xpLog',
      userSettingDefaults: {
        mix: { kinds: { correction: false } },
        notificationTimes: ['09:00', '19:00'],
      },
    }),
    userState: await openUserState({
      port: {
        ...memory,
        write(changes) {
          if (refuses(changes)) return Promise.reject(new Error('The store refused the write'));
          writes.push(changes);
          return memory.write(changes);
        },
      },
    }),
    clock,
    random: { next: () => 0.25 },
    // A refused write is reported; these tests look at what it leaves.
    reportError: () => undefined,
    scheduling: {
      scheduler,
      ellipsis: '…',
      titles: ['{word}'],
      farewell: 'Farewell',
      streakWarning: 'Streak warning',
      goalNotMet: 'Goal not met',
      noWordToday: 'No word today',
    },
  });
  return { app, records, writes, scheduler };
}

/** The last plan the scheduler was given; it fails the test when there is none. */
function planOf(scheduler: FakeNotificationScheduler): readonly PlannedNotification[] {
  if (scheduler.plan === undefined) throw new Error('Nothing was planned');
  return scheduler.plan;
}

/** The Word of a planned notification; it fails the test when the time has none. */
function wordAt(plan: readonly PlannedNotification[], slot: string): string {
  const wordId = wordIdOf(plan.find(({ date, time }) => `${date}T${time}` === slot));
  if (wordId === undefined) throw new Error(`Nothing is planned at ${slot}`);
  return wordId;
}

/** The Active Days recorded, in date order. */
const activeDaysIn = (records: ReadonlyMap<string, string>) =>
  [...records.keys()]
    .filter((key) => key.startsWith('activeDays.'))
    .map((key) => key.slice('activeDays.'.length))
    .sort();

/** The Feed's cards as the ids of their Entries, with the day of a Word of the Day card. */
const cardsOf = ({ feed }: Composition) =>
  feed.cards.map((card) =>
    card.kind === 'word' && card.wordOfTheDay !== undefined
      ? `${card.entryId}@${String(card.wordOfTheDay.day)}`
      : card.entryId,
  );

describe('the day change', () => {
  it('records the first day as an Active Day and makes the plan when the app opens', async () => {
    const { app, records, scheduler } = await run({
      clock: fakeClock('2026-10-14T08:00:00+03:00').clock,
    });

    expect(activeDaysIn(records)).toEqual(['2026-10-14']);
    expect(app.progress.state.streak).toBe(1);
    const plan = planOf(scheduler);
    // A morning Word up to the 14th day, the farewell last.
    expect(plan.filter(({ kind }) => kind !== 'evening')).toHaveLength(16);
    // No goal is set: an evening for each day between, not for today, an Active Day already.
    expect(plan.flatMap(({ kind, date }) => (kind === 'evening' ? [date] : []))).toEqual(
      Array.from({ length: 13 }, (_, index) => `2026-10-${String(15 + index)}`),
    );
    // The Feed opens on today's Word of the Day, which the morning notification carries.
    expect(cardsOf(app)).toEqual([`${wordAt(planOf(scheduler), '2026-10-14T09:00')}@14`]);
  });

  it('turns to a new local day that starts while the app is open, in one call', async () => {
    const time = fakeClock('2026-10-14T23:50:00+03:00');
    const { app, records, scheduler } = await run({ clock: time.clock });
    const morning = wordAt(planOf(scheduler), '2026-10-15T09:00');
    // The reader is on the Word of the Day, with the next card ready.
    await app.feed.show(0);
    const before = cardsOf(app);

    time.set('2026-10-15T00:00:01+03:00');
    await app.resume();

    expect(activeDaysIn(records)).toEqual(['2026-10-14', '2026-10-15']);
    expect(app.progress.state.streak).toBe(2);
    // The card got ready the day before stays; the morning Word, the new
    // day's Word of the Day, comes after it once the reader swipes on.
    expect(cardsOf(app)).toEqual(before);
    await app.feed.show(1);
    expect(cardsOf(app)).toEqual([...before, `${morning}@15`]);
    // The plan is made again from the new day, its morning notification kept.
    expect(planOf(scheduler)[0]).toMatchObject({ date: '2026-10-15', time: '09:00' });
    expect(wordAt(planOf(scheduler), '2026-10-15T09:00')).toBe(morning);
  });

  it('turns to a new day in one fixed order: the Knowledge Marks, then the plan, then the Feed', async () => {
    const time = fakeClock('2026-10-14T23:50:00+03:00');
    const order: string[] = [];
    const fake = createFakeNotificationScheduler();
    const scheduler: FakeNotificationScheduler = {
      ...fake,
      get plan() {
        return fake.plan;
      },
      replacePlan(plan) {
        order.push('plan');
        return fake.replacePlan(plan);
      },
    };
    const { app } = await run({ clock: time.clock, scheduler });
    await app.feed.show(0);
    const today = app.feed.cards[0]?.entryId;
    if (today === undefined) throw new Error('The Feed opened on no card');
    // Not known: due for Review on the next day, so the Knowledge Marks change as the day turns.
    await app.knowledge.tap(today, 'unknown');
    order.length = 0;
    app.knowledge.subscribe(() => order.push('knowledge'));
    app.feed.subscribe(() => order.push('feed'));

    // The reader is on the Feed when the day turns, so the Feed opens the day at once.
    time.set('2026-10-15T00:00:01+03:00');
    await app.feed.show(0);
    await app.resume();

    // The Feed tells of the day it turned to, then of today's Word of the Day got ready.
    expect(order).toEqual(['knowledge', 'plan', 'feed', 'feed']);
    expect(app.knowledge.state.due).toEqual([today]);
  });

  it("lets tonight's notification follow the Words Seen after a turn to a day the device refused to keep", async () => {
    const time = fakeClock('2026-10-14T23:50:00+03:00');
    let full = false;
    const { app, scheduler } = await run({
      clock: time.clock,
      refuses: (changes) => full && changes.has('activeDays.2026-10-15'),
    });
    await app.feed.show(0);
    const tonight = () =>
      planOf(scheduler).filter(({ kind, date }) => kind === 'evening' && date === '2026-10-15');
    expect(tonight()).toHaveLength(1);

    // The day starts, and the write that makes it an Active Day fails.
    time.set('2026-10-15T08:00:00+03:00');
    full = true;
    await app.resume();
    full = false;
    // The reader reads on: a Word is Seen today, so nothing is left to say tonight.
    await app.feed.show(1);
    await app.feed.show(2);

    await vi.waitFor(() => {
      expect(tonight()).toEqual([]);
    });
  });

  it('turns to the new day once, however often the app comes back that day', async () => {
    const time = fakeClock('2026-10-14T23:50:00+03:00');
    const { app, writes, scheduler } = await run({ clock: time.clock });
    await app.feed.show(0);
    time.set('2026-10-15T00:00:01+03:00');
    await app.resume();
    const before = {
      writes: writes.length,
      cards: app.feed.cards,
      progress: app.progress.state,
      notifications: app.notifications.state,
      plan: planOf(scheduler),
    };

    time.set('2026-10-15T08:00:00+03:00');
    await app.resume();

    expect(writes).toHaveLength(before.writes);
    expect(app.feed.cards).toBe(before.cards);
    expect(app.progress.state).toBe(before.progress);
    expect(app.notifications.state).toBe(before.notifications);
    expect(planOf(scheduler)).toEqual(before.plan);
  });

  it('reads the permission again when the app comes back', async () => {
    const time = fakeClock('2026-10-14T08:00:00+03:00');
    const { app, scheduler } = await run({ clock: time.clock });

    // The reader turns notifications off in the iOS settings and comes back the same day.
    scheduler.setPermission('denied');
    time.set('2026-10-14T08:05:00+03:00');
    await app.resume();

    expect(app.notifications.state.permission).toBe('denied');
    expect(planOf(scheduler)).toEqual([]);
  });

  it('makes no plan again and turns no day when a notification opens a Word on a day turned to', async () => {
    const time = fakeClock('2026-10-14T08:00:00+03:00');
    let plans = 0;
    const fake = createFakeNotificationScheduler();
    const scheduler: FakeNotificationScheduler = {
      ...fake,
      get plan() {
        return fake.plan;
      },
      replacePlan(plan) {
        plans += 1;
        return fake.replacePlan(plan);
      },
    };
    const { app } = await run({ clock: time.clock, scheduler });
    // A Word no notification carries, so Seeing it calls for no plan either.
    const reserved = new Set(planOf(scheduler).map(wordIdOf));
    const opened = words.map(({ id }) => id).find((id) => !reserved.has(id));
    if (opened === undefined) throw new Error('Every Word is Reserved');
    const knowledge = app.knowledge.state;
    plans = 0;

    time.set('2026-10-14T09:05:00+03:00');
    const card = await app.openedFromNotification(opened);

    // The app's return comes after the tap, in turn with the rest of it.
    await app.resume();

    expect(card?.entryId).toBe(opened);
    // Only the return makes the plan again.
    expect(plans).toBe(1);
    expect(app.knowledge.state).toBe(knowledge);
  });

  it("keeps a new day's morning Word when a plan is made before the composition turns to the day", async () => {
    const time = fakeClock('2026-10-14T20:00:00+03:00');
    const { app, scheduler } = await run({ clock: time.clock });
    // The morning Word of the day after next, not the first unseen Word the
    // day would take without it.
    const morning = wordAt(planOf(scheduler), '2026-10-16T09:00');

    // The app stays in the foreground into the morning after next, with no
    // report yet, such as across a time-zone change; then a time change plans again.
    time.set('2026-10-16T10:00:00+03:00');
    await app.notifications.keepTime('reminder', '21:00');
    await app.resume();
    await app.feed.show(0);

    expect(cardsOf(app).at(-1)).toBe(`${morning}@16`);
  });

  it("gives the card of a Word opened from a notification on a new day without waiting for the day's plan", async () => {
    const time = fakeClock('2026-10-14T08:00:00+03:00');
    const fake = createFakeNotificationScheduler();
    let hold = false;
    let held = 0;
    const scheduler: FakeNotificationScheduler = {
      ...fake,
      get plan() {
        return fake.plan;
      },
      replacePlan(plan) {
        if (!hold) return fake.replacePlan(plan);
        held += 1;
        return new Promise(() => undefined);
      },
    };
    const { app } = await run({ clock: time.clock, scheduler });
    const passed = wordAt(planOf(scheduler), '2026-10-14T09:00');
    // The morning notification has passed when the app comes back, so its Word is no longer Reserved.
    time.set('2026-10-14T20:00:00+03:00');
    await app.resume();

    // The next morning the reader taps it, and the device's scheduler hangs on the new day's plan.
    time.set('2026-10-15T09:05:00+03:00');
    hold = true;
    const card = await app.openedFromNotification(passed);

    expect(card?.entryId).toBe(passed);
    expect(app.history.list[0]?.entryId).toBe(passed);
    // The day's plan goes on after the card is given, and hangs there.
    await vi.waitFor(() => {
      expect(held).toBe(1);
    });
  });

  it.each([
    { on: 'the same day', back: '2026-10-14T20:00:00+03:00' },
    { on: 'a new day', back: '2026-10-15T09:05:00+03:00' },
  ])(
    'gives the card of a Word opened from outside as the app comes back on $on, while the return still makes its plan',
    async ({ back }) => {
      const time = fakeClock('2026-10-14T08:00:00+03:00');
      const fake = createFakeNotificationScheduler();
      let hold = false;
      let held = 0;
      const scheduler: FakeNotificationScheduler = {
        ...fake,
        get plan() {
          return fake.plan;
        },
        replacePlan(plan) {
          if (!hold) return fake.replacePlan(plan);
          held += 1;
          return new Promise(() => undefined);
        },
      };
      const { app } = await run({ clock: time.clock, scheduler });
      const [first, second] = [
        wordAt(planOf(scheduler), '2026-10-14T09:00'),
        wordAt(planOf(scheduler), '2026-10-15T09:00'),
      ];
      hold = true;
      time.set(back);

      // The return comes first and its plan hangs on the device's scheduler.
      void app.resume();
      const atOnce = await app.widget.opened(first);
      await vi.waitFor(() => {
        expect(held).toBe(1);
      });
      const later = await app.widget.opened(second);

      expect(atOnce?.entryId).toBe(first);
      expect(later?.entryId).toBe(second);
      expect(app.history.list.slice(0, 2).map(({ entryId }) => entryId)).toEqual([second, first]);
    },
  );

  it('keeps the morning Word tapped after midnight in its own day, while the day before still turns', async () => {
    const time = fakeClock('2026-10-14T20:00:00+03:00');
    const scheduler = createFakeNotificationScheduler();
    let tap: (() => void) | undefined;
    const { app } = await run({
      clock: time.clock,
      scheduler,
      refuses: (changes) => {
        if (changes.has('activeDays.2026-10-15')) tap?.();
        return false;
      },
    });
    const morning = wordAt(planOf(scheduler), '2026-10-16T09:00');
    let opening: Promise<unknown> = Promise.resolve();
    // The phone sleeps through the night in the middle of the return's write.
    tap = () => {
      tap = undefined;
      time.set('2026-10-16T09:05:00+03:00');
      opening = app.openedFromNotification(morning);
    };

    time.set('2026-10-15T20:00:00+03:00');
    await app.resume();
    await opening;

    expect(app.history.list.map(({ entryId, wordOfTheDay }) => [entryId, wordOfTheDay])).toEqual([
      [morning, true],
    ]);
  });

  describe('with a notification tapped from the background on a new day', () => {
    /**
     * An app run that went to the background in the evening; the next
     * morning its notification is tapped, which brings the app back and
     * opens the Word at once. `bringBack` makes both calls.
     */
    async function tapNextMorning(
      bringBack: (app: Composition, morning: string) => Promise<unknown>,
    ) {
      const time = fakeClock('2026-10-14T20:00:00+03:00');
      const { app, records, writes, scheduler } = await run({ clock: time.clock });
      const morning = wordAt(planOf(scheduler), '2026-10-15T09:00');
      await app.feed.show(0);
      await app.feed.show(undefined);

      time.set('2026-10-15T09:05:00+03:00');
      const before = writes.length;
      await bringBack(app, morning);
      // The keys of each write the two calls made, in order.
      const madeWrites = writes.slice(before).map((changes) => [...changes.keys()].sort());
      await app.feed.show(0);
      return { app, records, scheduler, morning, madeWrites };
    }

    it("opens the morning Word as the new day's Word of the Day, with the day turned", async () => {
      const { app, records, morning } = await tapNextMorning((app, morning) =>
        Promise.all([app.resume(), app.openedFromNotification(morning)]),
      );

      expect(app.history.list.map(({ entryId, wordOfTheDay }) => [entryId, wordOfTheDay])).toEqual([
        [morning, true],
      ]);
      expect(activeDaysIn(records)).toEqual(['2026-10-14', '2026-10-15']);
      expect(cardsOf(app).at(-1)).toBe(`${morning}@15`);
    });

    it('ends the same whether the return or the tap comes first, or both at once', async () => {
      const outcome = ({
        app,
        records,
        scheduler,
      }: Awaited<ReturnType<typeof tapNextMorning>>) => ({
        records: new Map(records),
        cards: cardsOf(app),
        history: app.history.list,
        progress: app.progress.state,
        plan: planOf(scheduler),
      });
      const together = outcome(
        await tapNextMorning((app, morning) =>
          Promise.all([app.resume(), app.openedFromNotification(morning)]),
        ),
      );
      const tapFirst = outcome(
        await tapNextMorning(async (app, morning) => {
          await app.openedFromNotification(morning);
          await app.resume();
        }),
      );
      const returnFirst = outcome(
        await tapNextMorning(async (app, morning) => {
          await app.resume();
          await app.openedFromNotification(morning);
        }),
      );

      expect(together).toEqual(tapFirst);
      expect(together).toEqual(returnFirst);
    });

    it('keeps the Word tapped as the app returns in the one write that makes today an Active Day', async () => {
      const { madeWrites: together } = await tapNextMorning((app, morning) =>
        Promise.all([app.resume(), app.openedFromNotification(morning)]),
      );

      const dayWrites = together.filter((keys) => keys.includes('activeDays.2026-10-15'));
      expect(dayWrites).toHaveLength(1);
      expect(dayWrites[0]).toContainEqual(expect.stringMatching(/^history\./));
    });
  });
});
