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
  /** The Streak on Statistics: while statistics are on and the reader shows the Streak. */
  readonly statisticsStreak: boolean;
  /**
   * The Streak wherever else the reader sees it: the Feed's header, the
   * Profile, a Streak share card and the sheet «Повернути серію?»; hidden by
   * «Без лічильників» or by «Показувати серію» off (ADR 0244).
   */
  readonly streak: boolean;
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
  /** The Streak on the widgets: as `widget`, while the reader shows the Streak. */
  readonly widgetStreak: boolean;
  /** The evening notifications, each a nudge by a counter or by a day not Active yet. */
  readonly eveningNotifications: boolean;
  /** The evening Streak warning: as the evening notifications, while the reader shows the Streak. */
  readonly streakWarning: boolean;
  /** The Feed Notice of a Level milestone. */
  readonly levelMilestoneNotice: boolean;
  /** The Feed Notice «Ціль дня виконано!». */
  readonly goalReachedNotice: boolean;
}

/** Where the counters show, by the Edition in effect and whether the reader hides them («Без лічильників»). */
export function countersShownOf({
  edition,
  noCounters,
  streakShown = true,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  noCounters: boolean;
  /** «Показувати серію»; shown unless given. */
  streakShown?: boolean;
}): CountersShown {
  const on = (feature: Parameters<Edition['isFeatureEnabled']>[0]) =>
    !noCounters && edition.isFeatureEnabled(feature);
  const shown = !noCounters;
  return {
    statisticsStreak: on('statistics') && streakShown,
    streak: shown && streakShown,
    xpBar: on('xpLog'),
    celebrations: on('xpLog'),
    levelLadder: on('levelLadder'),
    breakCard: on('breakCard'),
    streakFreezeCard: on('streakFreezeCard'),
    badgeCounts: shown,
    todayPending: shown,
    progressShareCards: on('progressShareCards'),
    widget: on('widgetGoalRing') && on('statistics'),
    widgetStreak: on('widgetGoalRing') && on('statistics') && streakShown,
    eveningNotifications: shown,
    streakWarning: shown && streakShown,
    levelMilestoneNotice: shown,
    goalReachedNotice: on('goalReachedCard'),
  };
}

/** Where the counters show, with «Без лічильників» and «Показувати серію» read from the user state. */
export async function readCountersShown({
  edition,
  userState,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  userState: Pick<UserState, 'read'>;
}): Promise<CountersShown> {
  const noCounters = (await userState.read(userStateRecords.noCounters)) === true;
  const streakShown = (await userState.read(userStateRecords.streakShown)) !== false;
  return countersShownOf({ edition, noCounters, streakShown });
}
