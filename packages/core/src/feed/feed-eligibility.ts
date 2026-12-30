import type { Entries } from '../entries/entries';
import type { Cycle } from './cycle';
import type { FeedCard } from './feed-card';
import { isEmptyPage, type FeedNoticeCards } from './feed-notice-cards';
import type { FeedNoticeQueue } from './feed-notices';
import type { FeedOwnWords } from './feed-own-words';
import type { FeedCards, InTurn } from './feed-parts';
import type { FeedScreen } from './feed-screen';
import type { FeedSeen } from './feed-seen';
import type { EntryCardLinks } from './entry-card-links';
import type { FeedDay } from './word-of-the-day-card';
import type { WordOfTheDay } from './word-of-the-day';

/**
 * The Feed following eligibility: the cards whose Entry the Cycle no longer
 * covers leave it, but for the card of today's Word of the Day while it
 * stays the day's, and the dropped ones it covers again come back, as the
 * page of a Weekly Recap folded with nothing left under it does. The card the
 * reader takes its Category out of the Mix from is held: it stays while the
 * reader is on it, unless it is Hidden. A Feed
 * Notice whose content changed takes its new content in place, on the
 * reader's screen too; one got ready ahead that no longer comes leaves,
 * never from the reader's screen, which a swipe closes. An Own Word follows
 * the reader's changes of it, and leaves once deleted or shown here no more.
 *
 * Only the card of the Word that is today's Word of the Day shows as one:
 * when the pinned Word leaves, such as Hidden, the card of the Word chosen
 * to stand in for it comes right after it and takes its place, and when the
 * pinned Word is eligible again its card comes back and the stand-in's
 * leaves, so the Feed shows the Word the Dashboard does.
 */
export interface FeedEligibility {
  /** Follows `eligibility`: drops and puts back the cards, then the Word cards' links follow. */
  follow: () => Promise<void>;
  /** `Feed.holdCard`. */
  holdCard: (entryId: string, change: () => Promise<void>) => Promise<void>;
  /** Follows eligibility for the held card once the reader has moved to another card. */
  leaveHeld: () => Promise<void>;
  /** `Feed.foldWeeklyRecap` when `folded`, else `Feed.restoreWeeklyRecap`, of the card `find` gives. */
  refold(find: () => FeedCard | undefined, folded: boolean): Promise<boolean>;
}

export function createFeedEligibility({
  entries,
  cycle,
  wordOfTheDay,
  day,
  screen,
  links,
  seen,
  noticeCards,
  notices,
  ownWordCards,
  cards: { session, tell },
  inTurn,
}: {
  entries: Pick<Entries, 'getChosen'>;
  cycle: Cycle;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  day: Pick<FeedDay, 'isTodays' | 'choose' | 'card' | 'opened'>;
  screen: Pick<FeedScreen, 'drop' | 'keepNextCardReady' | 'onScreen'>;
  links: Pick<EntryCardLinks, 'refresh'>;
  seen: Pick<FeedSeen, 'inTurnTelling'>;
  noticeCards: Pick<FeedNoticeCards, 'fold'>;
  notices: Pick<FeedNoticeQueue, 'stale' | 'renewed'>;
  ownWordCards: Pick<FeedOwnWords, 'renewed'>;
  cards: FeedCards;
  inTurn: InTurn;
}): FeedEligibility {
  /** Puts each Feed Notice and Own Word whose content changed in its place with its new content, and tells. */
  function renewContents(): void {
    const renewed = new Map<FeedCard, FeedCard>();
    for (const card of session.all) {
      if (card.kind === 'own-word') {
        const own = ownWordCards.renewed(card);
        if (own !== undefined && own !== card) renewed.set(card, own);
        continue;
      }
      if (card.kind !== 'notice') continue;
      const content = notices.renewed(card);
      if (content !== undefined && content !== card)
        renewed.set(card, { ...content, kind: 'notice', day: card.day });
    }
    if (renewed.size === 0) return;
    session.renew((card) => renewed.get(card) ?? card);
    tell();
  }

  /** The changes of the Mix made from the reader's card that are not done yet. */
  let changesFromCard = 0;

  /**
   * Whether the Entry card is eligible. Today's Word of the Day keeps its card
   * while it stays the day's, out of the Rarity Range since, Seen or not;
   * another Word's card as today's Word of the Day leaves.
   */
  function isEligible(card: FeedCard): boolean {
    const { entryId } = card;
    if (day.isTodays(card)) return wordOfTheDay.chosen()?.wordId === entryId;
    return entryId === undefined || cycle.covers(entryId);
  }

  /** Holds the reader's card no more once it is eligible again, so the next change takes it as any card. */
  function letEligibleGo(): void {
    const { held } = session;
    if (changesFromCard === 0 && held !== undefined && isEligible(held)) session.letGo();
  }

  /** Whether the held card may stay: its Entry is neither Hidden nor Retired. */
  async function heldStays(): Promise<boolean> {
    const entryId = session.held?.entryId;
    return entryId !== undefined && (await entries.getChosen(entryId)) !== undefined;
  }

  /**
   * Drops and puts back the cards by what the Cycle covers, and the page of
   * a Weekly Recap folded with no Yesterday under it, which shows nothing.
   * Returns the Entry of the card that left the screen this way, if it
   * became Seen.
   */
  async function followCovered(): Promise<string | undefined> {
    letEligibleGo();
    const keepsHeld = await heldStays();
    const out = new Set(
      session.all.filter((card) => {
        if (isEmptyPage(card)) return true;
        if (card.kind === 'notice') return card !== session.readerCard && notices.stale(card);
        if (card.kind === 'own-word') return ownWordCards.renewed(card) === undefined;
        if (keepsHeld && card === session.held) return false;
        return !isEligible(card);
      }),
    );
    return screen.drop(out);
  }

  /**
   * Once the Feed's card of today's Word of the Day is no longer the day's,
   * such as Hidden, or the day's is another Word, such as the pinned one
   * restored after a relaunch that opened on the stand-in's card, puts the
   * card of the day's Word of the Day right after it, choosing the Word to
   * stand in first when there is none, unless the session holds that card
   * already.
   */
  async function followTodays(): Promise<void> {
    const last = session.all.findLast((card) => day.isTodays(card));
    if (last === undefined) return;
    const choice = wordOfTheDay.chosen() ?? (await day.choose());
    if (choice === undefined) return;
    const held = session.all.some((card) => day.isTodays(card) && card.entryId === choice.wordId);
    if (held) return;
    const card = await day.card(choice);
    if (card !== undefined) session.insertAfter(last, card);
  }

  /** Keeps that the card shown of today's Word of the Day opened the day, the stand-in's or the pinned one's. */
  function keepOpening(): void {
    const chosen = wordOfTheDay.chosen();
    const shown = session.cards.some(
      (card) => day.isTodays(card) && card.entryId === chosen?.wordId,
    );
    if (chosen !== undefined && shown) day.opened(chosen);
  }

  async function follow(): Promise<void> {
    await seen.inTurnTelling(async () => {
      renewContents();
      await followTodays();
      const seenId = await followCovered();
      keepOpening();
      await links.refresh();
      return seenId;
    });
    await screen.keepNextCardReady();
  }

  return {
    follow,
    async holdCard(entryId, change) {
      if (screen.onScreen && session.readerCard?.entryId === entryId) session.hold();
      changesFromCard += 1;
      try {
        await change();
      } finally {
        changesFromCard -= 1;
        letEligibleGo();
      }
    },
    async leaveHeld() {
      if (session.leaveHeld()) await follow();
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
