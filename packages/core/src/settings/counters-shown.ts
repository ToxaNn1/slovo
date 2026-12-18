import type { Edition } from '../edition/edition';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/**
 * Where the reader's counters show, each surface by itself: the screens,
 * the widgets, the evening notifications and the Feed Notices. A counter
 * shows while its Feature Switch is in effect and the reader doesn't hide
 * the counters («Без лічильників», ADR 0066); each surface keeps the
 * switches it went by before this one answer.
 */
export interface CountersShown {
  /** The Streak on Statistics: while statistics are on. */
  readonly statisticsStreak: boolean;
  /** The XP bar: while the XP log is on. */
  readonly xpBar: boolean;
  /** The XP and Level celebrations: while the XP log is on. */
  readonly celebrations: boolean;
  /** The Level ladder. */
  readonly levelLadder: boolean;
  /** The Break card. */
  readonly breakCard: boolean;
  /** The Streak Freeze card. */
  readonly streakFreezeCard: boolean;
  /** The Badge counts. */
  readonly badgeCounts: boolean;
  /** What is left for today. */
  readonly todayPending: boolean;
  /** The progress share cards. */
  readonly progressShareCards: boolean;
  /** The Streak and the Daily Goal on the widgets: while the goal ring and statistics are on. */
  readonly widget: boolean;
  /** The evening notifications, each a nudge by a counter. */
  readonly eveningNotifications: boolean;
  /** The Feed Notice of a Level milestone. */
  readonly levelMilestoneNotice: boolean;
  /** The Feed Notice «Ціль дня виконано!». */
  readonly goalReachedNotice: boolean;
}

/** Where the counters show, by the Edition in effect and whether the reader hides them («Без лічильників»). */
export function countersShownOf({
  edition,
  noCounters,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  noCounters: boolean;
}): CountersShown {
  const on = (feature: Parameters<Edition['isFeatureEnabled']>[0]) =>
    !noCounters && edition.isFeatureEnabled(feature);
  const shown = !noCounters;
  return {
    statisticsStreak: on('statistics'),
    xpBar: on('xpLog'),
    celebrations: on('xpLog'),
    levelLadder: on('levelLadder'),
    breakCard: on('breakCard'),
    streakFreezeCard: on('streakFreezeCard'),
    badgeCounts: shown,
    todayPending: shown,
    progressShareCards: on('progressShareCards'),
    widget: on('widgetGoalRing') && on('statistics'),
    eveningNotifications: shown,
    levelMilestoneNotice: shown,
    goalReachedNotice: on('goalReachedCard'),
  };
}

/** Where the counters show, with «Без лічильників» read from the user state. */
export async function readCountersShown({
  edition,
  userState,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  userState: Pick<UserState, 'read'>;
}): Promise<CountersShown> {
  const noCounters = (await userState.read(userStateRecords.noCounters)) === true;
  return countersShownOf({ edition, noCounters });
}
