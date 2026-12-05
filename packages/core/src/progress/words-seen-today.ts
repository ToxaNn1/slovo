import { todayBounds, todayKey } from '../local-date';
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
  };
}
