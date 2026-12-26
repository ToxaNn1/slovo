import { describe, expect, it } from 'vitest';

import { CrosswordDayOutputSchema, CrosswordDaySchema, CrosswordDaysSchema } from './crossword';
import { issuesOf } from './test-support';

interface Word {
  entryId: string;
  answer: string;
  clue: string;
  row: number;
  column: number;
  direction: 'across' | 'down';
}

/** A word of the day, its id and clue made up from its answer. */
function word(answer: string, row: number, column: number, direction: Word['direction']): Word {
  return {
    entryId: `w_${String(row)}${String(column)}${direction}`,
    answer,
    clue: 'Ключ',
    row,
    column,
    direction,
  };
}

/**
 * A frame of four words on the 5 × 5 grid:
 *
 *     а б в г д
 *     к . . . н
 *     л . . . о
 *     м . . . п
 *     е є ж з и
 */
const frame = [
  word('абвгд', 0, 0, 'across'),
  word('еєжзи', 4, 0, 'across'),
  word('аклме', 0, 0, 'down'),
  word('днопи', 0, 4, 'down'),
];

const day = { date: '2026-12-25', words: frame };

/** Where a day fails to parse, and why: as content, or as an output carries it. */
const dayIssues = (input: unknown, schema: Parameters<typeof issuesOf>[0] = CrosswordDaySchema) =>
  issuesOf(schema, input);

describe('a Daily Crossword day', () => {
  it('reads words that make a grid, also one a word crosses in the middle', () => {
    expect(dayIssues(day)).toEqual([]);
    expect(dayIssues({ ...day, words: [...frame, word('вст', 0, 2, 'down')] })).toEqual([]);
    expect(dayIssues({ ...day, retired: true })).toEqual([]);
  });

  it('refuses an Entry twice among the words', () => {
    const words = frame.map((each, i) => (i === 3 ? { ...each, entryId: 'w_00across' } : each));

    expect(dayIssues({ ...day, words })).toEqual([
      'words.3.entryId: w_00across is already a word of the day',
    ]);
  });

  it('refuses a word that runs past the edge of the grid, across or down', () => {
    expect(
      dayIssues({ ...day, words: [...frame.slice(1), word('абвгд', 0, 1, 'across')] }),
    ).toEqual(['words.3: Runs past the edge of the grid']);
    expect(
      dayIssues({ ...day, words: [word('аклме', 1, 0, 'down'), ...frame.slice(0, 3)] }),
    ).toEqual(['words.0: Runs past the edge of the grid']);
  });

  it('refuses crossing words that disagree on their shared letter', () => {
    const words = frame.map((each, i) => (i === 2 ? { ...each, answer: 'бклме' } : each));

    expect(dayIssues({ ...day, words })).toEqual([
      'words.2.answer: Disagrees with a crossing word at cell 0,0',
    ]);
  });

  it('refuses a grid that reads a run that is none of its words', () => {
    expect(dayIssues({ ...day, words: [...frame, word('ххх', 2, 1, 'across')] })).toEqual([
      'words: The grid reads a run that is not one of its words: across 2,0 лхххо',
      'words: Every word must cross another, and all must hang together',
    ]);
    expect(dayIssues({ ...day, words: [...frame, word('бху', 0, 1, 'down')] })).toEqual([
      'words: The grid reads a run that is not one of its words: across 1,0 кх',
      'words: The grid reads a run that is not one of its words: across 2,0 лу',
    ]);
  });

  it('refuses words that do not all hang together', () => {
    const words = [
      word('абв', 0, 0, 'across'),
      word('агд', 0, 0, 'down'),
      word('еєж', 4, 2, 'across'),
      word('зиж', 2, 4, 'down'),
    ];

    expect(dayIssues({ ...day, words })).toEqual([
      'words: Every word must cross another, and all must hang together',
    ]);
  });

  it('reads a later field of a word only as an output', () => {
    const words = frame.map((each) => ({ ...each, hint: 'later' }));

    expect(dayIssues({ ...day, words })).toHaveLength(4);
    expect(dayIssues({ ...day, words }, CrosswordDayOutputSchema)).toEqual([]);
    expect(
      dayIssues(
        { ...day, words: [...words.slice(1), word('абвгд', 0, 1, 'across')] },
        CrosswordDayOutputSchema,
      ),
    ).toEqual(['words.3: Runs past the edge of the grid']);
  });
});

describe('the days of the Daily Crossword', () => {
  it('takes the days in date order without repeats', () => {
    const later = { ...day, date: '2026-12-26' };

    expect(CrosswordDaysSchema.safeParse([day, later]).success).toBe(true);
    expect(CrosswordDaysSchema.safeParse([]).success).toBe(true);
    expect(issuesOf(CrosswordDaysSchema, [later, day])).toEqual([
      ': Expected the days in date order without repeats',
    ]);
    expect(issuesOf(CrosswordDaysSchema, [day, day])).toHaveLength(1);
  });
});
