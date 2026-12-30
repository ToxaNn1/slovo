import type { DailyGoal } from '@slovo/contracts';

/** How the goal is set on «Ціль і серія» (ADR 0244): per day, per week, or none. */
export type GoalPer = 'day' | 'week' | 'none';

/** A goal's stepper: its least and most Words and the Words of one step. */
export interface GoalSteps {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** The Daily Goal's stepper: 5 to 100 Words, 5 at a time. */
export const DAY_GOAL_STEPS: GoalSteps = { min: 5, max: 100, step: 5 };

/** The Weekly Goal's stepper: 10 to 350 Words, 10 at a time. */
export const WEEK_GOAL_STEPS: GoalSteps = { min: 10, max: 350, step: 10 };

/** The days of a Daily Goal that make the Weekly Goal offered first. */
const WEEK_OF_DAILY_GOALS = 5;

/** `goal` on the stepper of `steps`: within its ends, on its nearest step. */
export function onSteps(goal: number, { min, max, step }: GoalSteps): DailyGoal {
  return Math.min(max, Math.max(min, Math.round(goal / step) * step));
}

/** The Weekly Goal offered first: five days of the Daily Goal, on the weekly stepper. */
export function weeklyGoalOf(dailyGoal: DailyGoal): DailyGoal {
  return onSteps(dailyGoal * WEEK_OF_DAILY_GOALS, WEEK_GOAL_STEPS);
}
