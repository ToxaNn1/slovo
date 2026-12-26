import { describe, expect, it } from 'vitest';

import { strings as editionStrings } from '../test-support';
import { goalPillOf } from './goal-pill';

const strings = editionStrings.stats.goal;

describe('the goal beside the Streak', () => {
  it('is today’s Daily Goal, read in words', () => {
    expect(
      goalPillOf({ dailyGoal: { goal: 10, seen: 3, met: false }, weeklyGoal: null }, strings, 'uk'),
    ).toEqual({ seen: 3, goal: 10, met: false, label: 'Ціль дня: 3 з 10 нових слів' });
  });

  it('is this week’s Weekly Goal while one is in force', () => {
    expect(
      goalPillOf(
        { dailyGoal: null, weeklyGoal: { goal: 50, seen: 12, met: false } },
        strings,
        'uk',
      ),
    ).toEqual({ seen: 12, goal: 50, met: false, label: 'Ціль тижня: 12 з 50 нових слів' });
  });

  it('stops at the goal once met, and says so', () => {
    expect(
      goalPillOf({ dailyGoal: { goal: 10, seen: 14, met: true }, weeklyGoal: null }, strings, 'uk'),
    ).toEqual({ seen: 10, goal: 10, met: true, label: 'Ціль дня виконано' });
  });

  it('is none with no goal', () => {
    expect(goalPillOf({ dailyGoal: null, weeklyGoal: null }, strings, 'uk')).toBeUndefined();
  });
});
