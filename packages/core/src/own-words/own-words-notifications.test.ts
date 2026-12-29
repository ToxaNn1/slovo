import { describe, expect, it } from 'vitest';

import { openComposition, type PlannedNotification } from '../index';
import { fakeClock, settle, testEdition, word } from '../test-support';
import { createFakeNotificationScheduler, createMemoryContentPort } from '../testing';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const words = Array.from({ length: 60 }, (_, index) => word(`w_${String(index).padStart(3, '0')}`));

/** An app run with two Notification times a day and a scheduler that keeps the plan. */
async function run({ records = new Map<string, string>(), off = ['politePause'] } = {}) {
  let seed = 0;
  const scheduler = createFakeNotificationScheduler();
  const app = await openComposition({
    content: createMemoryContentPort({ words }),
    edition: testEdition({
      isFeatureEnabled: (feature) => !off.includes(feature),
      userSettingDefaults: { notificationTimes: ['09:00', '19:00'] },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: fakeClock('2026-10-14T08:00:00+03:00').clock,
    random: { next: () => (seed = (seed + 0.137) % 1) },
    scheduling: {
      scheduler,
      ellipsis: '…',
      titles: ['Рідкісне слово: {word}'],
      farewell: 'Пауза',
      streakWarning: 'Серія',
      goalNotMet: 'Ціль',
      noWordToday: 'Ще без слова',
    },
  });
  const plan = () => scheduler.plan ?? [];
  return { app, records, plan, own: () => plan().filter(isOwn) };
}

const isOwn = (planned: PlannedNotification) => planned.kind === 'ownWord';
const mornings = (plan: readonly PlannedNotification[]) =>
  plan.filter(({ time }) => time === '09:00');
const dayOf = ({ date }: PlannedNotification) => Date.parse(date) / 86_400_000;

const draft = { text: 'накастлик', meaning: 'Тумбочка біля ліжка.', partOfSpeech: 'noun' } as const;

/** Adds this many Own Words, `слово а`, `слово б` and so on. */
async function add({ app }: Awaited<ReturnType<typeof run>>, count: number) {
  for (const letter of 'абвгґде'.slice(0, count)) {
    await app.ownWords.add({ ...draft, text: `слово ${letter}`, meaning: `Значення ${letter}.` });
  }
}

describe('Own Words in notifications', () => {
  it('are in none until the reader turns them on', async () => {
    const opened = await run();
    await add(opened, 3);
    await settle();

    expect(opened.own()).toEqual([]);
    expect(opened.plan().length).toBeGreaterThan(0);
  });

  it('take the morning of every third day at most, in turn, and leave the others to Words', async () => {
    const opened = await run();
    await add(opened, 7);
    await opened.app.ownWords.setPlace('notifications', true);
    await settle();

    const own = opened.own();
    expect(own.length).toBeGreaterThanOrEqual(4);
    expect(new Set(own.map((planned) => 'title' in planned && planned.title)).size).toBe(
      own.length,
    );
    own.slice(1).forEach((planned, index) => {
      expect(dayOf(planned) - dayOf(own[index] ?? planned)).toBe(3);
    });
    const morning = mornings(opened.plan());
    expect(morning).toHaveLength(14);
    expect(morning.filter(({ kind }) => kind === 'word')).toHaveLength(14 - own.length);
  });

  it('bring one Own Word alone once in 15 days', async () => {
    const opened = await run();
    await add(opened, 1);
    await opened.app.ownWords.setPlace('notifications', true);
    await settle();

    expect(opened.own().length).toBeLessThanOrEqual(1);
    expect(mornings(opened.plan())).toHaveLength(14);
  });

  it('read the word as written and the meaning cut at a word', async () => {
    const opened = await run();
    for (const letter of 'абвгґ') {
      await opened.app.ownWords.add({
        ...draft,
        text: `слово ${letter}`,
        meaning: 'Стара дерев’яна тумбочка '.repeat(8).trim(),
      });
    }
    await opened.app.ownWords.setPlace('notifications', true);
    await settle();

    const [first] = opened.own();
    if (first?.kind !== 'ownWord') throw new Error('No Own Word was planned');
    expect(first.title).toMatch(/^слово .$/u);
    expect(Array.from(first.body).length).toBeLessThanOrEqual(80);
    expect(first.body).toMatch(/(Стара|дерев’яна|тумбочка)…$/u);
    expect(opened.app.ownWords.get(first.ownWordId)?.text).toBe(first.title);
  });

  it('leave the scheduled ones at once when turned off, and one alone when deleted', async () => {
    const opened = await run();
    await add(opened, 5);
    await opened.app.ownWords.setPlace('notifications', true);
    await settle();
    const [first] = opened.own();
    if (first?.kind !== 'ownWord') throw new Error('No Own Word was planned');

    await opened.app.ownWords.delete(first.ownWordId);
    await settle();
    expect(JSON.stringify(opened.plan())).not.toContain(first.ownWordId);
    expect(opened.own().length).toBeGreaterThan(0);

    await opened.app.ownWords.setPlace('notifications', false);
    await settle();
    expect(opened.own()).toEqual([]);
    expect(mornings(opened.plan())).toHaveLength(14);
  });

  it('take the first time of their day alone, so its other times stay with Words', async () => {
    const opened = await run();
    await add(opened, 7);
    await opened.app.notifications.keepTime('last', '18:00');
    await opened.app.notifications.setCount(2);
    await opened.app.ownWords.setPlace('notifications', true);
    await settle();

    const own = opened.own();
    expect(own.length).toBeGreaterThan(0);
    expect(new Set(own.map(({ time }) => time))).toEqual(new Set(['09:00']));
    for (const { date } of own) {
      const others = opened.plan().filter((planned) => planned.date === date && !isOwn(planned));
      expect(others.some(({ kind, time }) => kind === 'word' && time === '18:00')).toBe(true);
    }
  });

  it('leave the daily wallpaper a Word for every coming day', async () => {
    const opened = await run();
    await add(opened, 7);
    await opened.app.ownWords.setPlace('notifications', true);
    await settle();

    const ahead = ['15', '16', '17', '18', '19', '20', '21'].map((day) => `2026-10-${day}`);
    const ownDays = opened.own().map(({ date }) => date);
    expect(ahead.some((date) => ownDays.includes(date))).toBe(true);
    const days = ((await opened.app.dailyWallpaper.days()) ?? []).map(({ date }) => date);
    expect(days.filter((date) => date !== '2026-10-14')).toEqual(ahead);
  });

  it('stay as they are in the next run', async () => {
    const opened = await run();
    await add(opened, 6);
    await opened.app.ownWords.setPlace('notifications', true);
    await settle();

    const next = await run({ records: opened.records });
    await settle();
    expect(next.own()).toEqual(opened.own());
    expect(opened.own().length).toBeGreaterThan(0);
  });
});
