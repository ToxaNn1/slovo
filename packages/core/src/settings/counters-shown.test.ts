import type { FeatureSwitch } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { countersShownOf } from '../index';
import { testEdition } from '../test-support';

const onlyOff = (...off: FeatureSwitch[]) =>
  testEdition({ isFeatureEnabled: (feature) => !off.includes(feature) });

describe('the counters shown', () => {
  it('shows every counter while every switch is on and the reader shows the counters', () => {
    const shown = countersShownOf({ edition: onlyOff(), noCounters: false });

    expect(Object.values(shown).every((each) => each)).toBe(true);
  });

  it('hides every counter while the reader hides the counters («Без лічильників»)', () => {
    const shown = countersShownOf({ edition: onlyOff(), noCounters: true });

    expect(Object.values(shown).some((each) => each)).toBe(false);
  });

  it('hides a counter while its own Feature Switch is off', () => {
    const shown = countersShownOf({
      edition: onlyOff('levelLadder', 'goalReachedCard', 'widgetGoalRing'),
      noCounters: false,
    });

    expect(shown.levelLadder).toBe(false);
    expect(shown.goalReachedNotice).toBe(false);
    expect(shown.widget).toBe(false);
    expect(shown.xpBar).toBe(true);
  });

  it('hides the widget’s counters and the Statistics Streak while statistics are off, and keeps the rest', () => {
    const shown = countersShownOf({ edition: onlyOff('statistics'), noCounters: false });

    expect(shown.widget).toBe(false);
    expect(shown.statisticsStreak).toBe(false);
    expect(shown.xpBar).toBe(true);
    expect(shown.eveningNotifications).toBe(true);
    expect(shown.levelMilestoneNotice).toBe(true);
    expect(shown.goalReachedNotice).toBe(true);
  });
});
