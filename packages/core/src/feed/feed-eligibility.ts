import type { Cycle } from './cycle';
import type { FeedCard } from './feed-card';
import { isEmptyPage, type FeedNoticeCards } from './feed-notice-cards';
import type { FeedNoticeQueue } from './feed-notices';
import type { FeedCards, InTurn } from './feed-parts';
import type { FeedScreen } from './feed-screen';
import type { FeedSeen } from './feed-seen';
import type { EntryCardLinks } from './entry-card-links';
import type { WordOfTheDay } from './word-of-the-day';

/**
 * The Feed following eligibility: the cards whose Entry the Cycle no longer
 * covers leave it, but for the card of today's Word of the Day while it
 * stays the day's, and the dropped ones it covers again come back, as the
 * page of a Weekly Recap folded with nothing left under it does. A Feed
 * Notice got ready ahead that went stale leaves too, never from the
 * reader's screen, which a swipe closes.
 */
export interface FeedEligibility {
  /** Follows `eligibility`: drops and puts back the cards, then the Word cards' links follow. */
  follow: () => Promise<void>;
  /** `Feed.foldWeeklyRecap` when `folded`, else `Feed.restoreWeeklyRecap`, of the card `find` gives. */
  refold(find: () => FeedCard | undefined, folded: boolean): Promise<boolean>;
}

export function createFeedEligibility({
  cycle,
  wordOfTheDay,
  screen,
  links,
  seen,
  noticeCards,
  notices,
  cards: { session },
  inTurn,
}: {
  cycle: Cycle;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  screen: Pick<FeedScreen, 'drop' | 'keepNextCardReady'>;
  links: Pick<EntryCardLinks, 'refresh'>;
  seen: Pick<FeedSeen, 'inTurnTelling'>;
  noticeCards: Pick<FeedNoticeCards, 'fold'>;
  notices: Pick<FeedNoticeQueue, 'stale'>;
  cards: FeedCards;
  inTurn: InTurn;
}): FeedEligibility {
  /**
   * Drops and puts back the cards by what the Cycle covers, and the page of
   * a Weekly Recap folded with no Yesterday under it, which shows nothing.
   * Returns the Entry of the card that left the screen this way, if it
   * became Seen.
   */
  function followCovered(): Promise<string | undefined> {
    const out = new Set(
      session.all.filter((card) => {
        if (isEmptyPage(card)) return true;
        if (card.kind === 'notice') return card !== session.readerCard && notices.stale(card);
        const entryId = card.entryId;
        if (entryId === undefined || cycle.covers(entryId)) return false;
        // Today's Word of the Day, out of the Rarity Range since, Seen or not, keeps its card.
        const todays = card.kind === 'word' && card.wordOfTheDay !== undefined;
        return !todays || wordOfTheDay.chosen()?.wordId !== entryId;
      }),
    );
    return screen.drop(out);
  }

  return {
    async follow() {
      await seen.inTurnTelling(async () => {
        const seenId = await followCovered();
        await links.refresh();
        return seenId;
      });
      await screen.keepNextCardReady();
    },
    async refold(find, folded) {
      if (!(await inTurn(() => noticeCards.fold(find(), folded)))) return false;
      // Its page drops or comes back as the cards the Cycle covers do.
      await seen.inTurnTelling(followCovered);
      await screen.keepNextCardReady();
      return true;
    },
  };
}
