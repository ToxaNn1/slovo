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

/** The pager as the shell drew it: with the cards of `feed` it was drawn with, and whether the Feed is in sight. */
export interface PagerDrawn {
  readonly feed: PlacedFeed;
  /** The Feed's cards the pager was drawn with. */
  readonly cards: readonly FeedCard[];
  readonly pager: FeedPager | null;
  /** Whether the Feed is in sight: its tab focused, the app in the foreground and nothing over it. */
  readonly inSight: boolean;
}

/**
 * The Reader's Place: which page the shell's pager shows and why. It holds
 * the Feed the reader reads and whether it is in sight, a page the pager
 * turned to out of sight, a turn asked and a landing asked, each taken once,
 * and moves the pager when the Feed's cards change. The Feed keeps the place
 * itself (`Feed.position`) and is told through `Feed.show`: the card on
 * screen while the Feed is in sight, none while it is out of sight. A page
 * turned out of sight is told once the same Feed is back in sight; a Feed a
 * reopen gave (ADR 0013) opens on its own place.
 *
 * The shell tells it what its renderer knows, one call per phase of each
 * draw and in any number: the pager laid out (`laidOut`, before the screen
 * is painted), the pager drawn (`drawn`, after), the pager gone out of the
 * screen (`left`), and the pages the reader turns to. The place keeps the
 * order and tells each change once; the shell draws the pager again when
 * `drawAsked` changes.
 */
export interface ReaderPlace {
  /** The card in front of the reader: the Feed's card on screen while the Feed is in sight, else none. */
  readonly cardInFront: () => FeedCard | undefined;
  /** The position of the card in front of the reader, while the Feed is in sight. */
  readonly positionInFront: () => number | undefined;
  /** Calls `listener` after each change of the card in front of the reader, the turn asked or the landing asked. Returns the call that stops it. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Tells that the pager turned to the page at `position`. */
  readonly turn: (position: number) => void;
  /** Asks the pager to turn to the page at `position` once it is drawn, such as a Correction opened from a Word. */
  readonly askTurn: (position: number) => void;
  /** Changes with each ask the pager has to be drawn again for: a turn or a landing asked. */
  readonly drawAsked: () => number;
  /** The landing on today's Word of the Day, which the outside links ask for. */
  readonly landing: WordOfTheDayLanding;
  /**
   * Tells that `pager` is laid out with the cards of `feed`, before the
   * reader sees it: a landing asked lands, once, when the Feed has today's
   * Word of the Day card by `clock`. The Feed puts the card right before the
   * reader's card (`Feed.landOnWordOfTheDay`), the pager shows it at once
   * and the reader is on it, so a Feed that comes into sight for the landing
   * opens on that card, never on the card the reader left. `feed` may be one
   * the place hasn't seen yet, such as on a cold start.
   */
  readonly laidOut: (drawn: Pick<PagerDrawn, 'feed' | 'pager'>, clock: Clock) => void;
  /**
   * Tells that the pager is drawn: the Feed the reader reads and whether it
   * is in sight, then a turn asked, which the pager takes once, then cards
   * other than the ones it was drawn with before: the reader's card moved
   * with them, also out of sight, and the pager shows it while the Feed has
   * a card there (past its last card, the pager keeps the page it clamps
   * to). A page turned out of sight before was of the cards before. The same
   * Feed, sight and cards drawn again tell nothing, such as a return from a
   * hidden screen that kept its pager.
   */
  readonly drawn: (drawn: PagerDrawn) => void;
  /** Tells that the pager left the screen, such as while the Feed's tab waits hidden: the Feed is out of sight. */
  readonly left: () => void;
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
  /** How many turns and landings were asked: the shell draws the pager again for each. */
  let asks = 0;
  /** The cards the pager was drawn with last. */
  let cardsDrawn: readonly FeedCard[] | undefined;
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
  function see(feed: PlacedFeed, inSight: boolean) {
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
  }
  function takeTurn(pager: FeedPager | null) {
    const to = turnAsked;
    if (to === undefined) return;
    turnAsked = undefined;
    changed();
    pager?.turnTo(to);
  }
  function cardsChanged(pager: FeedPager | null) {
    turnedOutOfSight = undefined;
    changed();
    if (seen === undefined) return;
    const { position, cards } = seen.feed;
    if (position < cards.length) pager?.showPage(position);
  }
  return {
    cardInFront: () => {
      const feed = inFront();
      return feed?.cards[feed.position];
    },
    positionInFront: () => inFront()?.position,
    subscribe,
    turn,
    askTurn: (position) => {
      turnAsked = position;
      asks += 1;
      changed();
    },
    drawAsked: () => asks,
    landing: {
      ask: (feedOpener) => {
        landingAsked = { feedOpener };
        asks += 1;
        changed();
      },
      asked: () => landingAsked,
      landed,
      subscribe,
    },
    laidOut: ({ feed, pager }, clock) => {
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
    drawn: ({ feed, cards, pager, inSight }) => {
      if (seen?.feed !== feed || seen.inSight !== inSight) {
        // A Feed a reopen replaced leaves sight first; it is closed by then, so it keeps nothing.
        if (seen !== undefined && seen.feed !== feed) see(seen.feed, false);
        see(feed, inSight);
      }
      takeTurn(pager);
      if (cards === cardsDrawn) return;
      cardsDrawn = cards;
      cardsChanged(pager);
    },
    left: () => {
      if (seen !== undefined) see(seen.feed, false);
    },
  };
}
