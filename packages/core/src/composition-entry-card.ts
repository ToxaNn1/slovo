import type { Entries } from './entries/entries';
import type { DayChange } from './feed/day-change';
import { buildEntryCard, buildFeedCard } from './feed/feed';
import { asReviewIfDue, type AnyEntryCard } from './feed/feed-card';
import type { WordOfTheDay } from './feed/word-of-the-day';
import type { Knowledge } from './knowledge/knowledge';

/** The Entry card of any Entry, and the one rule of an Entry opened from outside the app. */
export interface EntryCards {
  /** The Entry card of any Entry, as `Composition.entryCard`; opening it writes nothing. */
  readonly entryCard: (entryId: string) => Promise<AnyEntryCard | undefined>;
  /** An Entry opened from outside the app, from a notification or the widget: one rule for both. */
  readonly openedFromOutside: (entryId: string) => Promise<AnyEntryCard | undefined>;
}

export function createEntryCards({
  entries,
  wordOfTheDay,
  knowledge,
  day,
}: {
  entries: Entries;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  knowledge: Knowledge;
  day: Pick<DayChange, 'opened'>;
}): EntryCards {
  async function entryCard(entryId: string): Promise<AnyEntryCard | undefined> {
    const entry = await entries.get(entryId);
    // Today's Word of the Day carries its day, as on its Feed card.
    const today = wordOfTheDay.chosen();
    const card =
      entry?.kind === 'word' && today?.wordId === entry.id
        ? await buildEntryCard(entries, entry, today.date)
        : await buildFeedCard(entries, entryId);
    if (card === undefined) return undefined;
    // A Review wherever its card is shown, as on the Feed.
    return asReviewIfDue(card, knowledge);
  }
  return {
    entryCard,
    openedFromOutside: async (entryId) => {
      await day.opened(entryId);
      return entryCard(entryId);
    },
  };
}
