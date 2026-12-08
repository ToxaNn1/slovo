import type { Clock } from '../ports';
import { isTodaysWordOfTheDay, type Feed } from './feed';
import type { FeedCard } from './feed-card';

/** The Feed as the Reader's Place tells it, reads it and lands on it. */
export type PlacedFeed = Pick<Feed, 'cards' | 'position' | 'show' | 'landOnWordOfTheDay'>;

/** The pager a shell shows the Feed on, a page for each card, which the Reader's Place moves. */
export interface FeedPager {
  /** Turns to the page at `position`, as a swipe would. */
  turnTo(position: number): void;
  /** Shows the page at `position` at once. */
  showPage(position: number): void;
}

/**
 * Who opens the Feed for a landing: the Dashboard, which opens it over itself
 * once it is in sight (such as «До картки →», or the «Слово дня» App Intent
 * on a cold start), or the landing's own link, which opens the Feed while
 * the app runs, so the Dashboard leaves it.
 */
export type FeedOpener = 'dashboard' | 'link';

/** A landing asked for: a new object each time, so the same ask twice lands twice. */
export interface LandingAsked {
  readonly feedOpener: FeedOpener;
}

/**
 * The landing on today's Word of the Day card, as the outside links ask for
 * it (the «Слово дня» App Intent, «До картки →»). The ask waits until the
 * Feed has that card, such as on a cold start or a return on a new local
 * day, and the Reader's Place lands it once.
 */
export interface WordOfTheDayLanding {
  /** Asks the Feed to land on today's Word of the Day card; `feedOpener` opens the Feed. */
  readonly ask: (feedOpener: FeedOpener) => void;
  /** The ask not landed yet, if any. */
  readonly asked: () => LandingAsked | undefined;
  /** Drops the ask not landed yet. */
  readonly landed: () => void;
  /** Calls `listener` after each change of the ask. Returns the call that stops it. */
  readonly subscribe: (listener: () => void) => () => void;
}

/**
 * The Reader's Place: which page the shell's pager shows and why. It holds
 * the Feed the reader reads and whether it is in sight, a page the pager
 * turned to out of sight, a turn asked and a landing asked, each taken once,
 * and moves the pager when the Feed's cards change. The Feed keeps the place
 * itself (`Feed.position`) and is told through `Feed.show`: the card on
 * screen while the Feed is in sight, none while it is out of sight. A page
 * turned out of sight is told once the same Feed is back in sight; a Feed a
 * reopen gave (ADR 0013) opens on its own place. The shell tells it what its
 * renderer knows: the Feed seen, a page turned, and the pager drawn after an
 * ask or a change of cards.
 */
export interface ReaderPlace {
  /** The card in front of the reader: the Feed's card on screen while the Feed is in sight, else none. */
  readonly cardInFront: () => FeedCard | undefined;
  /** The position of the card in front of the reader, while the Feed is in sight. */
  readonly positionInFront: () => number | undefined;
  /** Calls `listener` after each change of the card in front of the reader, the turn asked or the landing asked. Returns the call that stops it. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Tells that `feed` is the one the reader reads, and whether it is in sight. */
  readonly see: (feed: PlacedFeed, inSight: boolean) => void;
  /** Tells that the pager turned to the page at `position`. */
  readonly turn: (position: number) => void;
  /** Asks the pager to turn to the page at `position` once it is drawn, such as a Correction opened from a Word. */
  readonly askTurn: (position: number) => void;
  /** The page the pager is asked to turn to and hasn't yet, if any. */
  readonly askedTurn: () => number | undefined;
  /** Tells that `pager` is drawn with the turn asked: it turns there, once. */
  readonly takeTurn: (pager: FeedPager | null) => void;
  /**
   * Tells that `pager` is drawn with the Feed's cards as they are now, after
   * a change or on its return: the reader's card moved with them, also out of
   * sight, and the pager shows it while the Feed has a card there (past its
   * last card, the pager keeps the page it clamps to). A page turned out of
   * sight before was of the cards before.
   */
  readonly cardsChanged: (pager: FeedPager | null) => void;
  /** The landing on today's Word of the Day, which the outside links ask for. */
  readonly landing: WordOfTheDayLanding;
  /**
   * Tells that `pager` is drawn with the cards of `feed`, before the reader
   * sees it: a landing asked lands, once, when the Feed has today's Word of
   * the Day card by `clock`. The Feed puts the card right before the
   * reader's card (`Feed.landOnWordOfTheDay`), the pager shows it at once
   * and the reader is on it, so a Feed that comes into sight for the landing
   * opens on that card, never on the card the reader left. `feed` may be one
   * the place hasn't seen yet, such as on a cold start.
   */
  readonly land: (feed: PlacedFeed, pager: FeedPager | null, clock: Clock) => void;
}

/**
 * The Reader's Place of one app run: it outlives each composition, so a
 * reopen keeps the asks and the shell's subscribers. `kept` reports a Feed
 * call that fails.
 */
export function createReaderPlace({
  kept,
}: {
  kept: <T>(what: string, change: Promise<T>) => Promise<T | undefined>;
}): ReaderPlace {
  let seen: { readonly feed: PlacedFeed; readonly inSight: boolean } | undefined;
  /** A page the pager turned to while the Feed `seen` was out of sight. */
  let turnedOutOfSight: number | undefined;
  let turnAsked: number | undefined;
  let landingAsked: LandingAsked | undefined;
  const listeners = new Set<() => void>();
  function changed() {
    for (const listener of listeners) listener();
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
  function tell(feed: PlacedFeed, position: number | undefined) {
    void kept('the Feed state', feed.show(position));
  }
  const inFront = () => (seen?.inSight === true ? seen.feed : undefined);
  function turn(position: number) {
    if (seen === undefined) return;
    if (!seen.inSight) {
      turnedOutOfSight = position;
      return;
    }
    tell(seen.feed, position);
    changed();
  }
  function landed() {
    if (landingAsked === undefined) return;
    landingAsked = undefined;
    changed();
  }
  return {
    cardInFront: () => {
      const feed = inFront();
      return feed?.cards[feed.position];
    },
    positionInFront: () => inFront()?.position,
    subscribe,
    see: (feed, inSight) => {
      const before = seen;
      if (feed !== before?.feed) turnedOutOfSight = undefined;
      seen = { feed, inSight };
      if (inSight) {
        tell(feed, turnedOutOfSight ?? feed.position);
        turnedOutOfSight = undefined;
      } else if (before?.feed === feed && before.inSight) {
        // The Feed keeps the reader's place on the card that left.
        tell(feed, undefined);
      } else return;
      changed();
    },
    turn,
    askTurn: (position) => {
      turnAsked = position;
      changed();
    },
    askedTurn: () => turnAsked,
    takeTurn: (pager) => {
      const to = turnAsked;
      if (to === undefined) return;
      turnAsked = undefined;
      changed();
      pager?.turnTo(to);
    },
    cardsChanged: (pager) => {
      turnedOutOfSight = undefined;
      changed();
      if (seen === undefined) return;
      const { position, cards } = seen.feed;
      if (position < cards.length) pager?.showPage(position);
    },
    landing: {
      ask: (feedOpener) => {
        landingAsked = { feedOpener };
        changed();
      },
      asked: () => landingAsked,
      landed,
      subscribe,
    },
    land: (feed, pager, clock) => {
      if (landingAsked === undefined) return;
      // The ask waits until the Feed has today's Word of the Day card.
      if (!feed.cards.some((card) => card.kind === 'word' && isTodaysWordOfTheDay(card, clock)))
        return;
      landed();
      const at = feed.landOnWordOfTheDay();
      if (at === undefined) return;
      pager?.showPage(at);
      // A Feed not seen yet is told its own place, where the landing put the reader, once it is.
      if (seen?.feed === feed) turn(at);
    },
  };
}
