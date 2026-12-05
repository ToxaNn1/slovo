import { levelOf } from '@slovo/core/progress-derivations';
import { expect, test } from 'vitest';

import { editionRecords, type RecordNames } from './account-records';

/** The blocks of an Edition's records alone. */
const recordsBlocks = (...args: Parameters<typeof editionRecords>) =>
  editionRecords(...args).blocks;

/** The UA Edition's Level curve and names. */
const LEVELS = {
  first: 50,
  growth: 0.1,
  growingUntil: 10,
  later: 120,
  names: ['Початківець', 'Читач', 'Знавець', 'Книжник', 'Словолюб', 'Мовознавець'],
};

const NAMES: RecordNames = {
  entries: [
    { id: 'w_1', kind: 'word', fields: { lemma: 'бештат' }, retired: false },
    { id: 'w_2', kind: 'word', fields: { lemma: 'опрічний' }, retired: false },
  ],
  card: {
    badges: [],
    narratorVoices: [],
    moods: [
      { id: 'calm', name: 'Спокійно' },
      { id: 'joyful', name: 'Радісно' },
      { id: 'sad', name: 'Сумно' },
    ],
    levels: LEVELS,
    categories: [
      { id: 'nature', displayName: 'Природа', description: 'Ліс і поле', tone: 'quiet' },
    ],
    correctionCategories: [
      { id: 'surzhyk', displayName: 'Суржик', description: 'Мішанина', tone: 'loud' },
    ],
  },
};

const TODAY = '2026-11-29';

/** A record of the XP log on a day of November 2026, at the hour given. */
const xp = (id: string, day: number, record: Record<string, unknown>, hour = 10) => {
  const date = `2026-11-${String(day).padStart(2, '0')}`;
  const hh = String(hour).padStart(2, '0');
  return { key: `xp.${id}`, value: { date, at: `${date}T${hh}:00:00.000Z`, ...record } };
};
const earned = (id: string, day: number, amount: number, more: Record<string, unknown> = {}) =>
  xp(id, day, { kind: 'xp', source: 'seen-word', amount, ...more });

const linesOf = (blocks: ReturnType<typeof recordsBlocks>, title: string) =>
  blocks.find((block) => block.title === title)?.lines;

/**
 * Two runs of Active Days: five days of 5 XP (1–5 November), a gap that breaks
 * them, then 20–21 November of 5 XP, a freeze on the 22nd, and a Daily Goal
 * set on the 23rd and met on every day up to the 28th. Today, the 29th, has
 * 9 XP under the goal and is not met.
 */
const STREAK_RECORDS = [
  ...[1, 2, 3, 4, 5].map((day) => earned(`a${String(day)}`, day, 5)),
  earned('a10', 10, 3),
  earned('b20', 20, 5),
  earned('b21', 21, 5),
  xp('f22', 22, { kind: 'freeze' }),
  xp('g23', 23, { kind: 'word-goal', goal: 10 }, 8),
  ...[23, 24, 25, 26, 27, 28].map((day) => xp(`m${String(day)}`, day, { kind: 'goal-met' })),
  earned('t29', 29, 9),
];

test('the Account page shows the Level the Core derives from the XP and its name', () => {
  const { overview } = editionRecords([earned('x1', 1, 60), earned('x2', 2, 55)], NAMES, TODAY);

  const expected = levelOf(LEVELS, 115);
  expect(expected.level).toBe(2);
  expect(overview.xp?.level).toMatchObject({ level: 2, name: 'Початківець' });
});

test('the Level waits for the Edition card, which holds the curve', () => {
  const { overview } = editionRecords([earned('x1', 1, 60)], { ...NAMES, card: undefined }, TODAY);

  expect(overview.xp).toEqual({ total: 60, level: undefined });
});

test('the Progress words only what the tiles do not show: the XP, the Level and the Streaks are left to them', () => {
  const blocks = recordsBlocks(STREAK_RECORDS, NAMES, TODAY);

  expect(linesOf(blocks, 'Прогрес')).toEqual([
    'Денна ціль: 10 слів',
    'Денну ціль виконано: 6 дн.',
    'Заморозки залишилось: 2',
    'Заморозки використано: 1',
  ]);
});

test('a Break and a Badge read by their start and name', () => {
  const card =
    NAMES.card === undefined
      ? undefined
      : { ...NAMES.card, badges: [{ id: 'first', name: 'Перший крок' }] };
  const { blocks, overview } = editionRecords(
    [xp('k', 25, { kind: 'break', days: 5 }), xp('b', 26, { kind: 'badge', badge: 'first' })],
    { ...NAMES, card },
    TODAY,
  );

  expect(linesOf(blocks, 'Прогрес')).toContain('Перерва з 25 лист. 2026 р. · 5 дн.');
  expect(overview.badges).toEqual([{ name: 'Перший крок', date: '2026-11-26' }]);
});

test('the Daily Crossword shows the solves, the best and the average Solve time', () => {
  const solve = (day: number, solveSeconds?: number) =>
    xp(`daily-crossword-2026-11-${String(day)}`, day, {
      kind: 'xp',
      source: 'daily-crossword',
      amount: 10,
      ...(solveSeconds === undefined ? {} : { solveSeconds }),
    });
  const blocks = recordsBlocks([solve(20, 95), solve(21, 65), solve(22)], NAMES, TODAY);

  expect(linesOf(blocks, 'Кросворд дня')).toEqual([
    'Розвʼязано: 3',
    'Найкращий час: 1:05',
    'Середній час: 1:20',
  ]);
});

test('the Games show the Games finished and the right answers', () => {
  const game = (id: string, day: number, source: string) =>
    xp(id, day, { kind: 'xp', source, amount: 2, mode: 'guess-word', right: 1, played: 2 });
  const blocks = recordsBlocks(
    [
      game('f1', 3, 'game-finished'),
      game('f2', 4, 'game-finished'),
      game('g1', 3, 'game-round'),
      game('g2', 3, 'game-round'),
      game('g3', 4, 'game-round'),
      xp('w1', 4, { kind: 'wrong-answer', mode: 'guess-word' }),
    ],
    NAMES,
    TODAY,
  );

  const { overview, blocks: textBlocks } = editionRecords(
    [
      game('f1', 3, 'game-finished'),
      game('f2', 4, 'game-finished'),
      game('g1', 3, 'game-round'),
      game('g2', 3, 'game-round'),
      game('g3', 4, 'game-round'),
      xp('w1', 4, { kind: 'wrong-answer', mode: 'guess-word' }),
      xp('w2', 4, { kind: 'wrong-answer', mode: 'no-such-mode' }),
    ],
    NAMES,
    TODAY,
  );

  expect(overview.finished).toBe(2);
  // Each Game Mode by its name, the most right answers first; a mode no switch names keeps its id.
  expect(overview.games).toEqual([
    { mode: 'Гра «Вгадай слово»', right: 3, answered: 4 },
    { mode: 'no-such-mode', right: 0, answered: 1 },
  ]);
  expect(linesOf(textBlocks, 'Ігри')).toBeUndefined();
  expect(blocks.length).toBeGreaterThan(0);
});

test('Review answers and the Word of the Day archive have lines of their own, Moods count apart', () => {
  const blocks = recordsBlocks(
    [
      { key: 'reviewAnswered.w_1', value: '2026-11-20' },
      { key: 'reviewAnswered.w_2', value: '2026-11-21' },
      { key: 'wordOfTheDayArchive.2026-11-27', value: 'w_1' },
      { key: 'wordOfTheDayArchive.2026-11-28', value: 'w_2' },
      { key: 'wordOfTheDayArchive.2026-11-29', value: 'w_9' },
      { key: 'mood.2026-11-28', value: { date: '2026-11-28', choice: 'calm' } },
      { key: 'feed.position', value: 3 },
      { key: 'mystery.one', value: 1 },
    ],
    NAMES,
    TODAY,
  );

  expect(linesOf(blocks, 'Активність')).toEqual(['Відповіді в Повторенні: 2']);
  expect(linesOf(blocks, 'Архів слова дня')).toEqual([
    'Усього: 3 слова',
    '29 лист. 2026 р. · w_9 (немає в базі)',
    '28 лист. 2026 р. · опрічний',
    '27 лист. 2026 р. · бештат',
  ]);
  // A kind of record the admin names reads by its name, any other by its key.
  expect(linesOf(blocks, 'Інші записи')).toEqual(['Стрічка: 1', 'mystery: 1']);
});

test('the Mix settings and the Daily Limit of 0.9 read in words', () => {
  const blocks = recordsBlocks(
    [
      { key: 'mix.categories.nature', value: false },
      { key: 'mix.categories.gone', value: true },
      { key: 'mix.correctionCategories.surzhyk', value: true },
      { key: 'mix.idioms', value: false },
      { key: 'mix.kindWeights.correction', value: 'more' },
      { key: 'mix.kindWeights.tip', value: 'less' },
      { key: 'mix.quickQuestion', value: 10 },
      { key: 'settings.dailyLimit', value: 20 },
    ],
    NAMES,
    TODAY,
  );

  expect(linesOf(blocks, 'Мікс')).toEqual([
    'Категорія «Природа»: не в Міксі',
    'Категорія «gone»: у Міксі',
    'Категорія Виправлень «Суржик»: у Міксі',
    'Фразеологізми: вимкнено',
    'Вага «Виправлення»: Більше',
    'Вага «Поради»: Менше',
    'Швидке питання: кожна 10-та картка',
  ]);
  expect(linesOf(blocks, 'Налаштування')).toEqual(['Ліміт на день (до 1.0): 20 слів']);
  expect(linesOf(blocks, 'Інші записи')).toBeUndefined();
});

test('the Quick Question off and the Daily Limit off read as off', () => {
  const blocks = recordsBlocks(
    [
      { key: 'mix.quickQuestion', value: 'off' },
      { key: 'settings.dailyLimit', value: 'off' },
    ],
    NAMES,
    TODAY,
  );

  expect(linesOf(blocks, 'Мікс')).toEqual(['Швидке питання: вимкнено']);
  expect(linesOf(blocks, 'Налаштування')).toEqual(['Ліміт на день (до 1.0): вимкнено']);
});

test('the Streak counts only the Active Days after the latest reset marker, the ones kept from before 1.0 among them', () => {
  const { blocks, overview } = editionRecords(
    [
      ...[24, 25, 26].map((day) => earned(`a${String(day)}`, day, 5)),
      xp('m26', 26, { kind: 'goal-met' }, 9),
      xp('r', 26, { kind: 'reset' }, 12),
      { key: 'activeDays.2026-11-26', value: true },
      { key: 'activeDays.2026-11-27', value: true },
      earned('a28', 28, 6),
    ],
    NAMES,
    TODAY,
  );

  expect(overview.streak).toEqual({ days: 2, best: 2 });
  expect(linesOf(blocks, 'Прогрес')).not.toContain('Денну ціль виконано: 1 дн.');
});

test('a Break keeps the Streak and its days add nothing, cut at the day it ended early', () => {
  const { overview } = editionRecords(
    [
      earned('a24', 24, 5),
      xp('b', 25, { kind: 'break', days: 5 }),
      xp('be', 27, {
        kind: 'break-end',
        start: '2026-11-25',
        startedAt: '2026-11-25T10:00:00.000Z',
      }),
      earned('a27', 27, 5),
      earned('a28', 28, 5),
    ],
    NAMES,
    TODAY,
  );

  expect(overview.streak.days).toBe(3);
});

test('the overview opens with the facts of the blocks, from the same fold', () => {
  const card =
    NAMES.card === undefined
      ? undefined
      : {
          ...NAMES.card,
          narratorVoices: [{ id: 'v1', name: 'Оксана' }],
          badges: [{ id: 'streak-7', name: 'Тиждень поспіль' }],
        };
  const { overview, blocks } = editionRecords(
    [
      ...STREAK_RECORDS,
      xp('bd', 27, { kind: 'badge', badge: 'streak-7' }),
      { key: 'favorites.w_1', value: '2026-11-01T10:00:00.000Z' },
      { key: 'collections.c1', value: { name: 'Ліс', createdAt: '2026-11-01T10:00:00.000Z' } },
      { key: 'collectionEntries.c1.w_2', value: '2026-11-01T10:01:00.000Z' },
      {
        key: 'knowledge.w_1',
        value: { mark: 'known', step: null, reviewDay: null, learned: false },
      },
      {
        key: 'knowledge.w_2',
        value: { mark: 'unknown', step: 1, reviewDay: '2026-11-30', learned: false },
      },
      { key: 'mood.2026-11-26', value: { date: '2026-11-26', choice: 'calm' } },
      { key: 'mood.2026-11-27', value: { date: '2026-11-27', choice: 'sad' } },
      { key: 'mood.2026-11-28', value: { date: '2026-11-28', choice: 'skipped' } },
      { key: 'mood.2026-11-29', value: { date: '2026-11-29', choice: 'sad' } },
      { key: 'mood.2026-11-25', value: { date: '2026-11-25', choice: 'gone' } },
      { key: 'mood.2026-11-23', value: { date: '2026-11-23', choice: 'sad' } },
      { key: 'mood.2026-11-22', value: { date: '2026-11-22', choice: 'gone' } },
      { key: 'mood.2026-11-24', value: { date: '2026-11-24', choice: 'unpicked' } },
      { key: 'game.bestRight.stress', value: 9 },
      { key: 'settings.narratorVoice', value: 'v1' },
      { key: 'settings.theme', value: 'dark' },
    ],
    { ...NAMES, card },
    TODAY,
  );

  expect(overview).toMatchObject({
    streak: { days: 8, best: 8 },
    xp: { total: 47, level: { level: 0, name: 'Початківець', progress: 47, toNext: 50 } },
    // 1–5, 20–21 and 23–28 November; the 10th's 3 XP make no Active Day.
    activeDays: 13,
    known: ['бештат'],
    unknown: ['опрічний'],
    favorites: ['бештат'],
    collections: [{ name: 'Ліс', words: ['опрічний'] }],
    bests: [expect.objectContaining({ count: 9 })],
    badges: [{ name: 'Тиждень поспіль', date: '2026-11-27' }],
  });
  // Each Mood chosen by its name, the most first; one the Edition no longer has keeps its id.
  expect(overview.moods).toEqual([
    { key: 'Сумно', count: 3 },
    { key: 'gone', count: 2 },
    { key: 'Спокійно', count: 1 },
    { key: 'Пропущено', count: 1 },
    { key: 'Без вибору', count: 1 },
  ]);
  // The XP of each of the 30 days up to the latest with any, none where there is none.
  expect(overview.xpByDay).toHaveLength(30);
  expect(overview.xpByDay.at(0)).toEqual({ key: '2026-10-31', count: 0 });
  expect(overview.xpByDay.at(1)).toEqual({ key: '2026-11-01', count: 5 });
  expect(overview.xpByDay.at(-1)).toEqual({ key: '2026-11-29', count: 9 });
  // The tiles' facts show once: the Progress repeats none of them.
  expect(
    linesOf(blocks, 'Прогрес')?.filter((line) => /^(XP|Рівень|Серія|Найкраща серія):/.test(line)),
  ).toEqual([]);
  // The Badges show as chips of the overview, no more lines of the Progress.
  expect(linesOf(blocks, 'Прогрес')?.some((line) => line.startsWith('Відзнака'))).toBe(false);
  // The words, Games and Moods show in the overview's charts, the Settings in their own block.
  expect(blocks.map(({ title }) => title)).toEqual(['Прогрес', 'Налаштування']);
  expect(linesOf(blocks, 'Налаштування')).toEqual(['Голос диктора: Оксана', 'Тема: Темна']);
});

test('an overview of no records reads 0 for a count and no XP for a log not kept', () => {
  const { overview, blocks } = editionRecords([], NAMES, TODAY);

  expect(overview).toEqual({
    streak: { days: 0, best: 0 },
    xp: undefined,
    activeDays: 0,
    known: [],
    unknown: [],
    favorites: [],
    collections: [],
    xpByDay: [],
    games: [],
    finished: 0,
    bests: [],
    badges: [],
    moods: [],
  });
  expect(blocks).toEqual([expect.objectContaining({ title: 'Прогрес' })]);
});
