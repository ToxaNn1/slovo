import type { Clock } from '../ports';
import { dateKeyOf, dayNumber, localDateAfter, todayDate } from '../local-date';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { Analytics, AnalyticsEvents } from './analytics';

/** The local date key of the Monday that begins today's ISO week. */
function mondayOfToday(clock: Clock): string {
  const today = todayDate(clock);
  // 1970-01-01, day number 0, was a Thursday: a Monday leaves 4 over 7.
  const sinceMonday = (((dayNumber(today) - 4) % 7) + 7) % 7;
  return dateKeyOf(localDateAfter(today, -sinceMonday));
}

/** Begins a Visit for the weekly snapshot, which sends it on the week's first one. */
export interface WeeklySnapshot {
  visitBegan(): Promise<void>;
}

/**
 * The weekly snapshot of a reader: on the first Visit of each ISO week, by
 * the clock, the five numbers go once; the week it was sent for stays on the
 * device, so a second Visit or a restart in that week sends nothing more. A
 * week the gate held back is never sent later.
 */
export function createWeeklySnapshot({
  userState,
  clock,
  analytics,
  numbers,
}: {
  userState: Pick<UserState, 'read' | 'write'>;
  clock: Clock;
  analytics: Pick<Analytics, 'track' | 'sends'>;
  /** The reader's numbers as they stand now. */
  numbers: () => AnalyticsEvents['weeklySnapshot'];
}): WeeklySnapshot {
  const record = userStateRecords.weeklySnapshotWeek;
  return {
    async visitBegan() {
      const week = mondayOfToday(clock);
      if ((await userState.read(record)) === week) return;
      if (!(await analytics.sends('weeklySnapshot'))) return;
      await analytics.track('weeklySnapshot', numbers());
      await userState.write(record.change(week));
    },
  };
}
