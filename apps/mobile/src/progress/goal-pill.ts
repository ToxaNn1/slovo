import { fill, pluralCount, type EditionStrings } from '@slovo/contracts';
import type { XpLogState } from '@slovo/core';
import type { StatsPillGoal } from '@slovo/ui';

/**
 * The goal the Stats pill shows beside the Streak (ADR 0244): today's Daily
 * Goal, else this week's Weekly Goal, as the Words Seen of it, at most the
 * goal, and what VoiceOver reads for it; none while no goal is in force.
 */
export function goalPillOf(
  { dailyGoal, weeklyGoal }: Pick<XpLogState, 'dailyGoal' | 'weeklyGoal'>,
  strings: EditionStrings['stats']['goal'],
  locale: string,
): StatsPillGoal | undefined {
  const plural = pluralCount(locale);
  const pill = (
    { goal, seen, met }: { goal: number; seen: number; met: boolean },
    words: { forms: Parameters<typeof plural>[0]; met: string },
  ) => {
    const shown = Math.min(seen, goal);
    return {
      seen: shown,
      goal,
      met,
      label: met ? words.met : fill(plural(words.forms, goal), { seen: String(shown) }),
    };
  };
  if (dailyGoal !== null) return pill(dailyGoal, { forms: strings.day, met: strings.dayMet });
  if (weeklyGoal !== null) return pill(weeklyGoal, { forms: strings.week, met: strings.weekMet });
  return undefined;
}
