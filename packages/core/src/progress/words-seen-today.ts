import {
  dateKeyOf,
  dayNumber,
  localDateAfter,
  localDateOf,
  todayBounds,
  todayDate,
  todayKey,
  type LocalDate,
} from '../local-date';
import type { Clock } from '../ports';
import type { History, HistoryEntry } from '../saved/history';

/** The Words Seen today, which count toward the Daily Goal. */
export interface WordsSeenToday {
  /**
   * The one rule of a Word Seen today, with today's bounds read once: an
   * Entry ahead of today, after the clock moved back, is not today's.
   */
  rule(): (entry: Pick<HistoryEntry, 'seenAt' | 'row'>) => boolean;
  /** The Words Seen today that History holds. */
  list(): HistoryEntry[];
  /** The count of the Words Seen today, those a clear took out of History included. */
  count(): number;
  /**
   * The count of the Words Seen this local week, from Monday to today, those a
   * clear took out of History included: what a Weekly Goal counts (ADR 0244).
   */
  weekCount(): number;
}

/** The local dates of the week of `today`, from its Monday to `today`, `YYYY-MM-DD`. */
export function weekDatesUpTo(today: LocalDate): string[] {
  const fromMonday = (((dayNumber(today) - 4) % 7) + 7) % 7;
  return Array.from({ length: fromMonday + 1 }, (_, day) =>
    dateKeyOf(localDateAfter(today, day - fromMonday)),
  );
}

export function wordsSeenToday({
  clock,
  history,
}: {
  clock: Clock;
  history: Pick<History, 'list' | 'cleared'>;
}): WordsSeenToday {
  function rule(): (entry: Pick<HistoryEntry, 'seenAt' | 'row'>) => boolean {
    const { start, end } = todayBounds(clock);
    return ({ seenAt, row }) => {
      const time = seenAt.getTime();
      return row.kind === 'word' && time >= start && time < end;
    };
  }
  const list = (): HistoryEntry[] => history.list.filter(rule());
  return {
    rule,
    list,
    count: () => history.cleared(todayKey(clock)).words + list().length,
    weekCount() {
      const dates = new Set(weekDatesUpTo(todayDate(clock)));
      const cleared = [...dates].reduce((sum, date) => sum + history.cleared(date).words, 0);
      const { end } = todayBounds(clock);
      return (
        cleared +
        history.list.filter(
          ({ seenAt, row }) =>
            row.kind === 'word' &&
            seenAt.getTime() < end &&
            dates.has(dateKeyOf(localDateOf(seenAt, clock))),
        ).length
      );
    },
  };
}
