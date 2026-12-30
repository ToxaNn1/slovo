import type { Rarity } from '@slovo/contracts';

import type { Entries, EntryIds } from '../entries/entries';
import type { Mix } from '../entries/mix';
import type { Knowledge } from '../knowledge/knowledge';
import type { MoodCheckIns, MoodFeedParameters } from '../mood/mood';
import { writeStaged } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { buildFeedCard } from './build-entry-card';
import { nextEntryId, takesTurns } from './card-order';
import type { Cycle } from './cycle';
import { asReviewIfDue, type FeedCard } from './feed-card';
import type { FeedDay } from './word-of-the-day-card';
import type { FeedNoticeCards } from './feed-notice-cards';
import type { FeedCards } from './feed-parts';
import type { FeedOwnWords } from './feed-own-words';
import type { FeedQuickQuestions } from './feed-quick-question';
import type { FeedReviews } from './feed-review';

/**
 * The Feed's next card: today's Word of the Day on a day the Feed hasn't
 * opened, else the next Feed Notice, else the Entry the card order gives,
 * the Quick Question or an Own Word in its turn, or the end-of-Cycle card.
 */
export interface NextCard {
  /** Adds the next card to the session and returns it, out of turn; see `Feed.next`. */
  add: () => Promise<FeedCard | undefined>;
}

export function createNextCard({
  entries,
  userState,
  cycle,
  knowledge,
  mix,
  mood,
  day,
  reviews,
  noticeCards,
  quickQuestions,
  ownWordCards,
  cards: { session, tell },
}: {
  entries: Entries;
  userState: UserState;
  cycle: Cycle;
  knowledge: Pick<Knowledge, 'state'>;
  mix: Pick<Mix, 'kindWeightsInEffect'>;
  mood: Pick<MoodCheckIns, 'feedParameters'>;
  day: Pick<FeedDay, 'toOpen' | 'add' | 'openedToday'>;
  reviews: FeedReviews;
  noticeCards: Pick<FeedNoticeCards, 'add'>;
  quickQuestions: Pick<FeedQuickQuestions, 'add'>;
  ownWordCards: Pick<FeedOwnWords, 'add'>;
  cards: FeedCards;
}): NextCard {
  /** The Entries the Language Pack listed as eligible but cannot read, passed over for the session. */
  const unreadable = new Set<string>();
  function readable(ids: EntryIds): EntryIds {
    const isReadable = (id: string) => !unreadable.has(id);
    return {
      words: ids.words.filter(isReadable),
      corrections: ids.corrections.filter(isReadable),
      idioms: ids.idioms.filter(isReadable),
      synonymRows: ids.synonymRows.filter(isReadable),
      tips: ids.tips.filter(isReadable),
    };
  }

  /**
   * The Entries an ordinary card may take: the readable ones, without the
   * Word of the Day whose card opened today's Feed, which comes no second
   * time that day, Seen or not, in this Cycle or a new one.
   */
  function ordinary(ids: EntryIds): EntryIds {
    const { words, ...rest } = readable(ids);
    const today = day.openedToday();
    return { ...rest, words: words.filter((id) => id !== today) };
  }

  /** The rarity of each Word, read once per session: a Word's rarity never changes while the app runs. */
  const rarities = new Map<string, Rarity>();
  async function raritiesOf(ids: readonly string[]): Promise<ReadonlyMap<string, Rarity>> {
    const missing = ids.filter((id) => !rarities.has(id));
    if (missing.length > 0) {
      for (const [id, entry] of await entries.getMany(missing)) {
        if (entry.kind === 'word') rarities.set(id, entry.rarity);
      }
    }
    return rarities;
  }

  /** Whether a Word of `words` is in the Mood's rarity band, or nothing without a band. */
  async function inBandOf(
    words: readonly string[],
    inRarityBand: MoodFeedParameters['inBand'],
  ): Promise<((wordId: string) => boolean) | undefined> {
    if (inRarityBand === undefined) return undefined;
    const known = await raritiesOf(words);
    return (id) => {
      const rarity = known.get(id);
      return rarity !== undefined && inRarityBand(rarity);
    };
  }

  async function add(): Promise<FeedCard | undefined> {
    const last = session.cards.findLast(takesTurns);
    // The last card shown is the current Cycle's end-of-Cycle card, not one of
    // an earlier Cycle whose next cards were all dropped.
    const atEnd = last?.kind === 'end-of-cycle' && session.inCurrentCycle(last);
    const { words, corrections, idioms, synonymRows, tips } = ordinary(cycle.unseen());
    const unseenLeft = [words, corrections, idioms, synonymRows, tips].some(
      ({ length }) => length > 0,
    );
    // The end-of-Cycle card came too early when the reader left the last unseen
    // Entry before it was Seen: the next card takes its place.
    const tooEarly = atEnd && unseenLeft ? last : undefined;
    // A new local day starts with its Word of the Day, also in a Feed left open over midnight.
    if (day.toOpen) {
      const card = await day.add(tooEarly);
      if (card !== undefined) return card;
    }
    if (tooEarly === undefined) {
      const notice = await noticeCards.add();
      if (notice !== undefined) return notice;
    }
    if (cycle.isEmpty()) return undefined;
    // The card after the end-of-Cycle card starts a new Cycle.
    if (atEnd && tooEarly === undefined) {
      await writeStaged(userState, [await cycle.start()]);
      session.startCycle();
    }
    const today = mood.feedParameters();
    for (;;) {
      // Read again: the card after the end-of-Cycle card started a new Cycle above.
      const unseenNow = ordinary(cycle.unseen());
      const id = nextEntryId({
        session: {
          cards: session.cards,
          all: session.all,
          cycleCards: session.cycleCards(),
          shownIds: session.shownIds(),
        },
        unseen: unseenNow,
        due: ordinary(reviews.due()),
        weights: today.kindWeights(mix.kindWeightsInEffect()),
        wordInBand: await inBandOf(unseenNow.words, today.inBand),
      });
      // A due Review goes before the Quick Question (ADR 0066) and an Own Word, and the card
      // after the end-of-Cycle card, which starts the new Cycle, is an Entry's.
      const due = id !== undefined && knowledge.state.shown.get(id) === 'review';
      if (!due && !atEnd) {
        const asked = (await quickQuestions.add()) ?? ownWordCards.add();
        if (asked !== undefined) return asked;
      }
      let card: FeedCard = { kind: 'end-of-cycle' };
      if (id !== undefined) {
        const entryCard = await buildFeedCard(entries, id);
        // The Language Pack cannot read an Entry it lists: the session passes it over and picks again.
        if (entryCard === undefined) {
          unreadable.add(id);
          continue;
        }
        card = asReviewIfDue(entryCard, knowledge);
      }
      session.add(card, tooEarly);
      tell();
      return card;
    }
  }

  return { add };
}
