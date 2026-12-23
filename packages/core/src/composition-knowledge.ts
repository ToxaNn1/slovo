import type { ReadsAgain } from './read-again';
import type { CompositionSession } from './composition-parts';
import type { CommunityCounters } from './community-counters/counter-deltas';
import type { EntryEvents } from './composition-analytics';
import type { EntryRows } from './entries/entry-row';
import { openKnowledge, type Knowledge } from './knowledge/knowledge';
import type { HiddenEntries } from './mix/hidden-entries';
import type { XpLog } from './progress/xp-log';

/**
 * Opens the Knowledge Marks, which leave a Hidden Entry out and turn to a new
 * day before anything of it is written: a mark is counted for the Community
 * Counters and sent as an Analytics event, and so is a Review answered.
 */
export function openCompositionKnowledge({
  session: {
    edition,
    userState,
    clock,
    analytics,
    subjects: { dayStarted },
  },
  rows,
  hiddenEntries,
  xpLog,
  communityCounters,
  entryEvents: { entryEvent, withEntryProperties },
}: {
  session: CompositionSession;
  rows: EntryRows;
  hiddenEntries: HiddenEntries;
  xpLog: XpLog;
  communityCounters: Pick<CommunityCounters, 'countMark'>;
  entryEvents: EntryEvents;
}): Promise<Knowledge & ReadsAgain> {
  return openKnowledge({
    edition,
    rows,
    hiddenEntries,
    userState,
    clock,
    countMark: async (entryId, mark, write) => {
      if (mark !== undefined) void entryEvent(mark, entryId);
      return communityCounters.countMark(entryId, mark, write);
    },
    dayStarted,
    xp: xpLog,
    reviewAnswered: (entryId, mark) =>
      withEntryProperties(entryId, (properties) =>
        analytics.track('reviewAnswered', { ...properties, mark }),
      ),
  });
}
