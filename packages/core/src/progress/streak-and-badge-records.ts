import { STREAK_RETURN_ID } from './xp-log-fold';
import { todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { StagedPiece } from '../user-state/staged-write';
import { NOTHING_EARNED } from './xp-award';
import type { XpRecord } from './records';
import type { XpLogRecords } from './xp-log-records';
import type { XpLogWrites } from './xp-log-writes';

/** The XP log's records that earn no XP: Streak freezes, Breaks, Badges and wrong answers. */
export interface StreakAndBadgeRecords {
  freeze(dates: readonly string[]): StagedPiece;
  returnStreak(missed: string): StagedPiece;
  earn(badges: readonly string[]): StagedPiece;
  answeredWrong(mode: string): StagedPiece;
  open(badge: string): StagedPiece;
  startBreak(days: number): StagedPiece;
  endBreak(start: string): StagedPiece;
}

export function streakAndBadgeRecords({
  on,
  clock,
  log,
  writes,
}: {
  /** Whether the XP log's Feature Switch is on: off, a wrong answer writes nothing. */
  on: boolean;
  clock: Clock;
  log: Pick<XpLogRecords, 'folded' | 'scoped' | 'wrongAnswerId'>;
  writes: Pick<XpLogWrites, 'stage'>;
}): StreakAndBadgeRecords {
  const one = (id: string, record: XpRecord) => writes.stage(new Map([[id, record]]));

  return {
    freeze(dates) {
      const at = clock.now().toISOString();
      return writes.stage(
        new Map(dates.map((date) => [log.scoped(`freeze-${date}`), { kind: 'freeze', date, at }])),
      );
    },
    returnStreak(missed) {
      // A freeze record, so an app that knows no Streak return keeps the same Streak (ADR 0244).
      return one(log.scoped(`${STREAK_RETURN_ID}${missed}`), {
        kind: 'freeze',
        date: missed,
        at: clock.now().toISOString(),
      });
    },
    earn(badges) {
      const date = todayKey(clock);
      const at = clock.now().toISOString();
      return writes.stage(
        new Map(
          badges.map((badge) => [log.scoped(`badge-${badge}`), { kind: 'badge', date, at, badge }]),
        ),
      );
    },
    answeredWrong(mode) {
      if (!on) return NOTHING_EARNED;
      const at = clock.now();
      // No draw from `random`: a wrong answer leaves the Game's own draws as they were.
      const id = log.wrongAnswerId(at);
      return one(id, { kind: 'wrong-answer', date: todayKey(clock), at: at.toISOString(), mode });
    },
    open(badge) {
      const id = log.scoped(`badge-opened-${badge}`);
      return one(id, {
        kind: 'badge-opened',
        date: todayKey(clock),
        at: clock.now().toISOString(),
        badge,
      });
    },
    startBreak(days) {
      const date = todayKey(clock);
      const id = log.scoped(`break-${date}`);
      return one(id, { kind: 'break', date, at: clock.now().toISOString(), days });
    },
    endBreak(start) {
      const id = log.scoped(`break-end-${start}`);
      return one(id, {
        kind: 'break-end',
        date: todayKey(clock),
        at: clock.now().toISOString(),
        start,
        startedAt: log.folded.started.get(start)?.at ?? clock.now().toISOString(),
      });
    },
  };
}
