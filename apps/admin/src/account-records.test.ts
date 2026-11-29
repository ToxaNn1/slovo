import { deriveStreak, levelOf } from '@slovo/core/progress-derivations';
import { expect, test } from 'vitest';

import { recordsBlocks, type RecordNames } from './account-records';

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
  const blocks = recordsBlocks([earned('x1', 1, 60), earned('x2', 2, 55)], NAMES, TODAY);

  const expected = levelOf(LEVELS, 115);
  expect(expected.level).toBe(2);
  expect(linesOf(blocks, 'Прогрес')).toContain('Рівень: 2 · Початківець');
});

test('the Level waits for the Edition card, which holds the curve', () => {
  const blocks = recordsBlocks([earned('x1', 1, 60)], { ...NAMES, card: undefined }, TODAY);

  expect(linesOf(blocks, 'Прогрес')?.some((line) => line.startsWith('Рівень'))).toBe(false);
});

test('the Account page shows the Streak, the Best Streak and the freezes left as the Core derives them, on today in Kyiv', () => {
  const blocks = recordsBlocks(STREAK_RECORDS, NAMES, TODAY);

  const active = new Set(
    [1, 2, 3, 4, 5, 20, 21, 23, 24, 25, 26, 27, 28].map(
      (day) => `2026-11-${String(day).padStart(2, '0')}`,
    ),
  );
  const derived = deriveStreak({
    activeDays: active,
    frozen: new Set(['2026-11-22']),
    breaks: new Map(),
    today: TODAY,
    freezes: true,
  });
  expect(derived).toMatchObject({ streak: 8, bestStreak: 8, freezesHeld: 2 });
  expect(linesOf(blocks, 'Прогрес')).toEqual([
    'XP: 47',
    'Рівень: 0 · Початківець',
    'Денна ціль: 10 слів',
    'Денну ціль виконано: 6 дн.',
    'Серія: 8 дн.',
    'Найкраща серія: 8 дн.',
    'Заморозки залишилось: 2',
    'Заморозки використано: 1',
  ]);
});

test('the Streak counts only the Active Days after the latest reset marker, the ones kept from before 1.0 among them', () => {
  const blocks = recordsBlocks(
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

  const lines = linesOf(blocks, 'Прогрес');
  expect(lines).toContain('Серія: 2 дн.');
  expect(lines).toContain('Найкраща серія: 2 дн.');
  expect(lines).not.toContain('Денну ціль виконано: 1 дн.');
});

test('a Break keeps the Streak and its days add nothing, cut at the day it ended early', () => {
  const blocks = recordsBlocks(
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

  expect(linesOf(blocks, 'Прогрес')).toContain('Серія: 3 дн.');
});

test('the Daily Crossword shows the solves after the reset marker, the best and the average Solve time', () => {
  const solve = (day: number, solveSeconds?: number) =>
    xp(`daily-crossword-2026-11-${String(day)}`, day, {
      kind: 'xp',
      source: 'daily-crossword',
      amount: 10,
      ...(solveSeconds === undefined ? {} : { solveSeconds }),
    });
  const blocks = recordsBlocks(
    [solve(10, 30), xp('r', 11, { kind: 'reset' }), solve(20, 95), solve(21, 65), solve(22)],
    NAMES,
    TODAY,
  );

  expect(linesOf(blocks, 'Кросворд дня')).toEqual([
    'Розв’язано: 3',
    'Найкращий час: 1:05',
    'Середній час: 1:20',
  ]);
});

test('the Games show the Games finished and the right answers after the reset marker', () => {
  const game = (id: string, day: number, source: string) =>
    xp(id, day, { kind: 'xp', source, amount: 2, mode: 'guess-word', right: 1, played: 2 });
  const blocks = recordsBlocks(
    [
      game('old', 1, 'game-finished'),
      game('old-round', 1, 'game-round'),
      xp('r', 2, { kind: 'reset' }),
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

  expect(linesOf(blocks, 'Ігри')).toEqual(['Завершено ігор: 2', 'Правильні відповіді: 3']);
});

test('Review answers and the Word of the Day archive have lines of their own, Moods stay a bare count', () => {
  const blocks = recordsBlocks(
    [
      { key: 'reviewAnswered.w_1', value: '2026-11-20' },
      { key: 'reviewAnswered.w_2', value: '2026-11-21' },
      { key: 'wordOfTheDayArchive.2026-11-27', value: 'w_1' },
      { key: 'wordOfTheDayArchive.2026-11-28', value: 'w_2' },
      { key: 'wordOfTheDayArchive.2026-11-29', value: 'w_9' },
      { key: 'mood.2026-11-28', value: { mood: 'calm' } },
    ],
    NAMES,
    TODAY,
  );

  expect(linesOf(blocks, 'Активність')).toEqual(['Відповіді в Повторенні: 2']);
  expect(linesOf(blocks, 'Архів слова дня')).toEqual([
    'Усього: 3 слова',
    '2026-11-29 · w_9 (немає в базі)',
    '2026-11-28 · опрічний',
    '2026-11-27 · бештат',
  ]);
  expect(linesOf(blocks, 'Інші записи')).toEqual(['mood: 1']);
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
