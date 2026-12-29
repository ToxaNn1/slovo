import { dateKeyOf, todayKey } from '../local-date';
import type { Clock } from '../ports';
import { staged } from '../user-state/staged-write';
import { takesTurns } from './card-order';
import type { FeedCard } from './feed-card';
import type { FeedDay } from './word-of-the-day-card';
import type { FeedNoticeQueue } from './feed-notices';
import type { FeedCards, InTurn } from './feed-parts';
import type { FeedReviews } from './feed-review';
import { SEEN_DWELL_MS, type FeedSeen } from './feed-seen';
import { placeToKeep } from './kept-reader-place';

/**
 * The card on screen: the dwell that makes its Entry Seen when it leaves,
 * the Reader's Place kept with it, the card after it kept ready, and the
 * landing on today's Word of the Day.
 */
export interface FeedScreen {
  /** `Feed.show`. */
  show: (position: number | undefined) => Promise<void>;
  /** Whether a card of the Feed is on screen. */
  readonly onScreen: boolean;
  /** Gets the card after the card on screen ready, when it is missing or stale. */
  keepNextCardReady(): Promise<void>;
  /**
   * Follows the composition's turn to a day. A day the Feed hasn't opened
   * yet opens at once on the reader's place while the reader is not reading:
   * no card is on screen, or the card on screen came back on that day, after
   * a day or more away, and the reader hasn't swiped since. Its Word of the
   * Day's card comes last, in place of a card got ready the day before, and
   * the reader's place goes to it, kept when a card is on screen. Else it
   * keeps the next card ready after the composition turned to a day, again
   * when a card got ready meanwhile checked for a stale ready card before
   * the day turned.
   */
  followDayTurn(): Promise<void>;
  /** `Feed.landOnWordOfTheDay`. */
  landOnWordOfTheDay: () => number | undefined;
  /**
   * Drops the `out` cards and puts back the dropped ones not among them,
   * moving the reader's place with them, from a change made in turn.
   * Returns the Entry of the card that left the screen this way, if it
   * became Seen.
   */
  drop(out: ReadonlySet<FeedCard>): Promise<string | undefined>;
}

export function createFeedScreen({
  clock,
  notices,
  seen,
  reviews,
  day,
  next,
  addNextCard,
  cards: { session, tell },
  inTurn,
}: {
  clock: Clock;
  notices: Pick<FeedNoticeQueue, 'close' | 'shown'>;
  seen: Pick<FeedSeen, 'keep' | 'inTurnTelling'>;
  reviews: Pick<FeedReviews, 'read'>;
  day: Pick<FeedDay, 'report' | 'readyCardStale' | 'toOpen' | 'add' | 'isTodays'>;
  /** Adds the next card in turn with the other changes. */
  next: () => Promise<FeedCard | undefined>;
  /** Adds the next card out of turn, from a change made in turn. */
  addNextCard: () => Promise<FeedCard | undefined>;
  cards: FeedCards;
  inTurn: InTurn;
}): FeedScreen {
  /** Since when the reader's card is on screen, or nothing while no card is. */
  let onScreenSince: number | undefined;
  /** The local day `YYYY-MM-DD` the reader's card left the screen on, while none is on it. */
  let leftOn: string | undefined;
  /**
   * The local day `YYYY-MM-DD` the card on screen came back on, after it
   * left on another day, until the reader swipes to another card or it leaves.
   */
  let cameBackOn: string | undefined;

  /**
   * Whether no card but Feed Notices comes after the card on screen, so the
   * next card is not ready yet.
   */
  const nextCardMissing = () =>
    onScreenSince !== undefined && !session.cards.slice(session.position + 1).some(takesTurns);

  /**
   * Whether the ready card, the last one, which the reader hasn't reached, was
   * got ready on an earlier local day: the Feed hasn't opened the day it was
   * last told of yet, and has had a report on that day. A Feed left open
   * over midnight so keeps its ready card until the reader's next report.
   */
  const readyCardStale = () =>
    onScreenSince !== undefined &&
    session.position < session.cards.length - 1 &&
    day.readyCardStale();

  /** Puts today's Word of the Day in place of a ready card got ready on an earlier local day. */
  async function replaceStaleReadyCard(): Promise<void> {
    if (readyCardStale()) await day.add(session.cards.at(-1));
  }

  // One card is got ready at a time; it goes on while the card on screen is the last.
  let gettingReady: Promise<void> | undefined;
  function keepNextCardReady(): Promise<void> {
    if (gettingReady === undefined && (nextCardMissing() || readyCardStale())) {
      gettingReady = (async () => {
        try {
          await inTurn(replaceStaleReadyCard);
          while (nextCardMissing()) {
            if ((await next()) === undefined) return;
          }
        } finally {
          gettingReady = undefined;
        }
      })();
    }
    return gettingReady ?? Promise.resolve();
  }

  /**
   * Keeps a change of the card on screen in one write: the Entry of the card
   * that `left` Seen if it stayed long enough, with its History entry, and
   * the reader's place on the Entry now on screen, if any. Returns the Entry
   * that became Seen, if one did.
   */
  async function keepScreenChange({
    left,
    stayed,
    entryId,
    shown,
    now,
    date,
    swiped = false,
  }: {
    left: FeedCard | undefined;
    stayed: number;
    entryId: string | undefined;
    /** The card now on screen, if any. */
    shown: FeedCard | undefined;
    now: number;
    /** Today's key, as the reader's place keeps it. */
    date: string;
    /** Whether the reader swiped from the card that left to another card. */
    swiped?: boolean;
  }): Promise<string | undefined> {
    // The one dwell rule: a card that stayed long enough was read (CONTEXT.md, Feed).
    const readId = stayed >= SEEN_DWELL_MS ? left?.entryId : undefined;
    if (readId !== undefined) reviews.read(readId, date);
    // A card of an earlier Cycle counts for that Cycle only.
    const seenId = left !== undefined && session.inCurrentCycle(left) ? readId : undefined;
    const leftWordOfTheDay = left?.kind === 'word' ? left.wordOfTheDay : undefined;
    // A Feed Notice of a day before, left open over midnight, is closed already.
    const closed =
      swiped && left?.kind === 'notice' && dateKeyOf(left.day) === date
        ? await notices.close(left, date)
        : new Map();
    // A Feed Notice counts as shown once it is on screen, not once it is got ready.
    if (shown?.kind === 'notice') await notices.shown(shown, shown.day);
    return seen.keep(
      seenId === undefined
        ? undefined
        : { entryId: seenId, seenAt: new Date(now), wordOfTheDay: leftWordOfTheDay },
      [staged(closed), entryId === undefined ? undefined : placeToKeep(session, date)],
    );
  }

  async function show(position: number | undefined): Promise<void> {
    const date = todayKey(clock);
    day.report(date);
    const shown = position === undefined ? undefined : session.placeOf(position);
    const onScreen = onScreenSince !== undefined;
    if (shown === undefined ? !onScreen : onScreen && shown === session.place)
      return keepNextCardReady();
    const now = clock.now().getTime();
    const left = onScreenSince === undefined ? undefined : session.readerCard;
    const stayed = onScreenSince === undefined ? 0 : now - onScreenSince;
    // Leaving the screen, or coming back to the card left, keeps the reader where they were.
    if (shown !== undefined) session.moveTo(shown);
    onScreenSince = shown === undefined ? undefined : now;
    cameBackOn = !onScreen && leftOn !== undefined && leftOn !== date ? date : undefined;
    leftOn = shown === undefined ? date : undefined;
    const onScreenCard = shown === undefined ? undefined : session.readerCard;
    const entryId = onScreenCard?.entryId;
    // In turn with the requests that change the cards, so a new Cycle never
    // starts between the card leaving the screen and its Entry becoming Seen.
    const swiped = left !== undefined && shown !== undefined;
    const kept = seen.inTurnTelling(async () => {
      const seenId = await keepScreenChange({
        left,
        stayed,
        entryId,
        shown: onScreenCard,
        now,
        date,
        swiped,
      });
      // A landing's card leaves once the reader is on another card, after
      // its dwell is kept.
      if (session.leaveVisit()) tell();
      return seenId;
    });
    await Promise.all([kept, keepNextCardReady()]);
  }

  /**
   * Opens the day the composition turned to on the reader's place, while the
   * reader is not reading, see `followDayTurn`. Returns the Entry of the card
   * that left the screen this way, if it became Seen.
   */
  async function openDayOnReaderPlace(): Promise<string | undefined> {
    const date = todayKey(clock);
    if (!day.toOpen || (onScreenSince !== undefined && cameBackOn !== date)) return undefined;
    const ready = session.position < session.cards.length - 1 ? session.cards.at(-1) : undefined;
    const added = await day.add(ready);
    if (added === undefined) return undefined;
    // A card may have come on screen meanwhile: it leaves for the Word of the Day.
    const since = onScreenSince;
    const left = since === undefined ? undefined : session.readerCard;
    session.moveTo(session.placeOf(session.cards.length - 1));
    tell();
    if (since === undefined) return undefined;
    const now = clock.now().getTime();
    onScreenSince = now;
    cameBackOn = undefined;
    return keepScreenChange({
      left,
      stayed: now - since,
      entryId: added.entryId,
      shown: added,
      now,
      date,
    });
  }

  /**
   * The position of the card a landing goes to, putting today's Word of the
   * Day right before the reader's card when its own card is further back.
   * While no card is on screen, the reader's place goes to it at once. Out
   * of turn: it reads and moves the session's cards only, which every change
   * in turn finds again by the card, never by its position.
   */
  function landingPosition(): number | undefined {
    if (session.leaveVisit()) tell();
    const position = session.position;
    // Past the held card of a Word that is the day's no more, to its stand-in's.
    const standIn =
      session.held === undefined
        ? -1
        : session.cards.findIndex((each) => each !== session.held && day.isTodays(each));
    const own = standIn === -1 ? session.cards.findIndex(day.isTodays) : standIn;
    const card = session.cards[own];
    let at: number | undefined = card === undefined ? undefined : own;
    if (standIn === -1 && day.isTodays(session.readerCard)) at = position;
    else if (card !== undefined && own < position - 1) {
      // A card of its own, as the session tells its cards apart by identity.
      session.visitBefore({ ...card });
      tell();
      at = position;
    }
    if (at !== undefined && onScreenSince === undefined) {
      session.moveTo(session.placeOf(at));
      tell();
    }
    return at;
  }

  async function drop(out: ReadonlySet<FeedCard>): Promise<string | undefined> {
    const change = session.drop(out);
    if (change === undefined) return undefined;
    const { left, moved } = change;
    const now = clock.now().getTime();
    const since = onScreenSince;
    if (moved && since !== undefined) onScreenSince = now;
    if (moved && session.readerCard === undefined) {
      // No card after the one dropped from the reader's place stays: the
      // next card takes the place in the same change, so the reader's place
      // is kept on it below and the subscribers never find it past the cards.
      let added: FeedCard | undefined;
      try {
        added = await addNextCard();
      } finally {
        // A card added has told the subscribers already, with the drop.
        if (added === undefined) tell();
      }
    } else tell();
    // With no card on screen, none left it and the card that takes the place
    // isn't on it yet: the reader's coming back writes the place.
    if (!moved || since === undefined) return undefined;
    return keepScreenChange({
      left,
      stayed: now - since,
      // Adding the next card may move the reader's place.
      entryId: session.readerCard?.entryId,
      shown: session.readerCard,
      now,
      date: todayKey(clock),
    });
  }

  return {
    show,
    get onScreen() {
      return onScreenSince !== undefined;
    },
    keepNextCardReady,
    async followDayTurn() {
      await seen.inTurnTelling(openDayOnReaderPlace);
      await keepNextCardReady();
      if (readyCardStale()) await keepNextCardReady();
    },
    landOnWordOfTheDay: landingPosition,
    drop,
  };
}
