import type { EntryIds } from '../entries/entries';
import type { Knowledge } from '../knowledge/knowledge';
import { todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { Cycle } from './cycle';

/**
 * The Reviews of the Feed: which Entries due for Review its cards may take
 * now. A due Entry whose card the reader read today was passed without a
 * mark, so it waits for the next day (CONTEXT.md, Feed).
 */
export interface FeedReviews {
  /** Keeps that the reader read the Entry's card on `date`: on screen long enough to be Seen. */
  read(entryId: string, date: string): void;
  /**
   * The Entries due for Review that the Cycle covers, so neither Hidden nor
   * out of the Mix, in its order, but those read today.
   */
  due(): EntryIds;
}

export function createFeedReviews({
  clock,
  cycle,
  knowledge,
}: {
  clock: Clock;
  cycle: Cycle;
  knowledge: Pick<Knowledge, 'state'>;
}): FeedReviews {
  /** The local day each Entry's card was last read on in this session. */
  const readOn = new Map<string, string>();
  const readToday = (entryId: string) => readOn.get(entryId) === todayKey(clock);
  return {
    read(entryId, date) {
      readOn.set(entryId, date);
    },
    due() {
      const due = new Set(knowledge.state.due);
      const { words, corrections, idioms, synonymRows, tips } = cycle.order();
      const isDue = (id: string) => due.has(id) && !readToday(id);
      return {
        words: words.filter(isDue),
        corrections: corrections.filter(isDue),
        idioms: idioms.filter(isDue),
        synonymRows: synonymRows.filter(isDue),
        tips: tips.filter(isDue),
      };
    },
  };
}
