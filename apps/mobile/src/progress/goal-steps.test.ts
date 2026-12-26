import { describe, expect, it } from 'vitest';

import { DAY_GOAL_STEPS, WEEK_GOAL_STEPS, onSteps, weeklyGoalOf } from './goal-steps';

describe('the goal steppers of «Ціль і серія»', () => {
  it('keeps a Daily Goal within 5 and 100 on steps of 5', () => {
    expect(onSteps(25, DAY_GOAL_STEPS)).toBe(25);
    expect(onSteps(12, DAY_GOAL_STEPS)).toBe(10);
    expect(onSteps(1, DAY_GOAL_STEPS)).toBe(5);
    expect(onSteps(300, DAY_GOAL_STEPS)).toBe(100);
  });

  it('keeps a Weekly Goal within 10 and 350 on steps of 10', () => {
    expect(onSteps(54, WEEK_GOAL_STEPS)).toBe(50);
    expect(onSteps(3, WEEK_GOAL_STEPS)).toBe(10);
    expect(onSteps(999, WEEK_GOAL_STEPS)).toBe(350);
  });

  it('offers five days of the Daily Goal as the Weekly Goal', () => {
    expect(weeklyGoalOf(10)).toBe(50);
    expect(weeklyGoalOf(25)).toBe(130);
    expect(weeklyGoalOf(100)).toBe(350);
  });
});
