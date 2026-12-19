import { describe, expect, it, vi } from 'vitest';

import type { UserState } from '../user-state/user-state';
import { openComposition, systemRandom, type Clock } from '../index';
import { createMemoryContentPort, seedUserState, type UserStateFacts } from '../testing';
import { correction, fakeClock, testEdition, word } from '../test-support';
import { SEEN_DWELL_MS, type Feed } from './feed';
import type { FeedCard } from './feed-card';
import {
  createReaderPlace,
  type FeedPager,
  type PlacedFeed,
  type ReaderPlace,
} from './reader-place';

const words = Array.from({ length: 10 }, (_, index) =>
  word(`w_${String(index)}`, { correctionIds: ['c_one'] }),
);

/** The pager the place moves, which keeps the page it shows and the turns it took. */
function fakePager(): FeedPager & { page?: number | undefined; turned: number[] } {
  const pager: FeedPager & { page?: number | undefined; turned: number[] } = {
    turned: [],
    turnTo(index) {
      pager.page = index;
      pager.turned.push(index);
    },
    showPage(index) {
      pager.page = index;
    },
  };
  return pager;
}

/**
 * The Feed's screen as the app's shell runs it over the place: each draw
 * tells the place the pager laid out, before the reader sees it, then the
 * pager drawn with the Feed's cards and whether the Feed is in sight. A
 * change of the Feed's cards, of its sight or of the place's asks draws it
 * again. Out of focus it is hidden: the pager left and draws nothing.
 */
function screenOf(place: ReaderPlace, clock: Clock, open: () => Feed) {
  const pager = fakePager();
  let drawn: { feed: Feed; stop: () => void } | undefined;
  let inSight = true;
  function draw() {
    if (drawn === undefined) return;
    const { feed } = drawn;
    place.laidOut({ feed, pager }, clock);
    place.drawn({ feed, cards: feed.cards, pager, inSight });
  }
  function show() {
    const feed = open();
    drawn = { feed, stop: feed.subscribe(draw) };
    draw();
  }
  function hide() {
    if (drawn === undefined) return;
    drawn.stop();
    place.left();
    drawn = undefined;
  }
  let asks = place.drawAsked();
  place.subscribe(() => {
    if (place.drawAsked() === asks) return;
    asks = place.drawAsked();
    draw();
  });
  show();
  return {
    pager,
    /** The Feed comes into sight or leaves it (its tab focused, the app in the foreground), still drawn. */
    sight(to: boolean) {
      inSight = to;
      draw();
    },
    /** The screen draws again with nothing changed, such as for another of its subjects. */
    redraw: draw,
    /** Another tab opens: the Feed leaves sight, then waits hidden. */
    leave() {
      this.sight(false);
      hide();
    },
    /** Back on the Feed's tab. */
    comeBack() {
      inSight = true;
      show();
    },
    /** The composition reopened: the screen draws its new Feed. */
    reopened() {
      drawn?.stop();
      drawn = undefined;
      show();
    },
    /** The reader swipes to the page at `position`. */
    swipe(position: number) {
      pager.page = position;
      place.turn(position);
    },
    /** A Correction opened from a Word asks a turn, and the screen draws it. */
    askTurn(position: number) {
      place.askTurn(position);
    },
    /** The «Слово дня» intent asks the landing, and the screen draws it. */
    askLanding() {
      place.landing.ask('link');
    },
  };
}

/**
 * The app over 10 Words and the user state kept from before, on `clock`, with
 * its Feed's screen on the place; `beforeScreen` runs on the place before the
 * screen is first drawn.
 */
async function openApp(
  clock: Clock,
  kept: UserStateFacts = {},
  beforeScreen?: (place: ReaderPlace) => void,
) {
  const userState: UserState = await seedUserState({
    onboardingFinished: '2026-10-01T09:00:00Z',
    ...kept,
  });
  const content = createMemoryContentPort({ words, corrections: [correction('c_one')] });
  const open = () =>
    openComposition({ content, edition: testEdition(), userState, clock, random: systemRandom });
  const app = { composition: await open() };
  /** The Feed calls the place made, which a reopen waits for, as the app's writes are kept first. */
  const calls: Promise<unknown>[] = [];
  const place = createReaderPlace({
    kept: (_, change) => {
      const kept = change.catch(() => undefined);
      calls.push(kept);
      return kept;
    },
  });
  beforeScreen?.(place);
  const screen = screenOf(place, clock, () => app.composition.feed);
  await vi.waitFor(() => {
    expect(app.composition.feed.cards.length).toBeGreaterThan(1);
  });
  return {
    app,
    place,
    screen,
    pager: screen.pager,
    feed: () => app.composition.feed,
    /** A reopen, as after a sync or a Patch: a new composition over the same user state. */
    reopen: async () => {
      await Promise.all(calls);
      await app.composition.close();
      app.composition = await open();
      screen.reopened();
    },
  };
}

/** The local date `YYYY-MM-DD` whose Word of the Day `card` is, if it is one. */
function wordOfTheDayOn(card: FeedCard | undefined): string | undefined {
  if (card?.kind !== 'word' || card.wordOfTheDay === undefined) return undefined;
  const { year, month, day } = card.wordOfTheDay;
  return [year, month, day].map((part) => String(part).padStart(2, '0')).join('-');
}

const entryIds = (cards: readonly FeedCard[]) => cards.map((card) => card.entryId);

describe('the landing on the Word of the Day', () => {
  it('lands on its card when the reader is on another card of the day', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    // The reader was on w_5 today, after today's Word of the Day, w_3.
    const { feed, pager, place, screen } = await openApp(clock, {
      wordOfTheDay: { entryId: 'w_3', date: '2026-10-26' },
      feedPosition: { entryId: 'w_5', date: '2026-10-26' },
    });
    expect(feed().startPosition).toBe(1);

    screen.askLanding();

    await vi.waitFor(() => {
      expect(pager.page).toBe(0);
    });
    expect(feed().cards[0]?.entryId).toBe('w_3');
    expect(wordOfTheDayOn(feed().cards[0])).toBe('2026-10-26');
    // The Feed is told the reader is on it, so it is Seen like any card on screen.
    await vi.waitFor(() => {
      expect(feed().position).toBe(0);
    });
    expect(place.landing.asked()).toBeUndefined();
    expect(place.cardInFront()).toBe(feed().cards[0]);
  });

  it('opens the Feed on its card when asked while the Feed waits hidden, such as from the Dashboard', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, pager, place, screen } = await openApp(clock, {
      wordOfTheDay: { entryId: 'w_3', date: '2026-10-26' },
      feedPosition: { entryId: 'w_5', date: '2026-10-26' },
    });
    expect(pager.page).toBe(1);
    screen.leave();

    place.landing.ask('dashboard');
    screen.comeBack();

    // At once, as the screen draws: the reader never sees the card they left.
    expect(pager.page).toBe(0);
    expect(wordOfTheDayOn(feed().cards[0])).toBe('2026-10-26');
    expect(place.landing.asked()).toBeUndefined();
    expect(place.cardInFront()).toBe(feed().cards[0]);
    await vi.waitFor(() => {
      expect(feed().position).toBe(0);
    });
  });

  it("opens a Feed the place hasn't seen yet on its card, such as on a cold start", async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    // The «Слово дня» App Intent launched the app: the ask is there before the Feed's screen.
    const { feed, pager, place } = await openApp(
      clock,
      {
        wordOfTheDay: { entryId: 'w_3', date: '2026-10-26' },
        feedPosition: { entryId: 'w_5', date: '2026-10-26' },
      },
      (asking) => {
        asking.landing.ask('dashboard');
      },
    );

    expect(pager.page).toBe(0);
    expect(wordOfTheDayOn(feed().cards[0])).toBe('2026-10-26');
    expect(place.landing.asked()).toBeUndefined();
    expect(place.cardInFront()).toBe(feed().cards[0]);
    expect(feed().position).toBe(0);
  });

  it("on a cold start on a new day lands on today's Word of the Day, not yesterday's", async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, pager, place, screen } = await openApp(clock, {
      wordOfTheDay: { entryId: 'w_3', date: '2026-10-25' },
      feedPosition: { entryId: 'w_5', date: '2026-10-25' },
    });

    screen.askLanding();

    await vi.waitFor(() => {
      expect(pager.page).toBe(0);
    });
    expect(wordOfTheDayOn(feed().cards[0])).toBe('2026-10-26');
    expect(place.landing.asked()).toBeUndefined();
  });

  it('back from the background on a new day waits for the day’s Word of the Day and lands on it', async () => {
    const time = fakeClock('2026-10-25T20:00:00Z');
    const { app, feed, pager, place, screen } = await openApp(time.clock);
    screen.swipe(1);

    screen.sight(false);
    time.set('2026-10-26T06:00:00Z');
    screen.askLanding();
    // The Feed still holds yesterday's Word of the Day: the ask waits.
    expect(place.landing.asked()).toBeDefined();
    await app.composition.resume();
    screen.sight(true);

    await vi.waitFor(() => {
      expect(wordOfTheDayOn(feed().cards[pager.page ?? -1])).toBe('2026-10-26');
    });
    expect(place.landing.asked()).toBeUndefined();
  });

  it("shows its card right before the reader's card, and the next swipe goes on from there", async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, pager, screen } = await openApp(clock);
    // The reader swipes on to the 5th card.
    for (let position = 1; position <= 4; position++) {
      screen.swipe(position);
      await vi.waitFor(() => {
        expect(feed().cards.length).toBeGreaterThan(position + 1);
      });
    }
    const read = entryIds(feed().cards.slice(0, 5));

    screen.askLanding();

    await vi.waitFor(() => {
      expect(pager.page).toBe(4);
      expect(wordOfTheDayOn(feed().cards[4])).toBe('2026-10-26');
    });
    expect(feed().cards[5]?.entryId).toBe(read[4]);
    expect(feed().position).toBe(4);

    // The swipe after it: the reader's card, and the landing's card is gone.
    screen.swipe(5);
    await vi.waitFor(() => {
      expect(feed().cards.filter((card) => wordOfTheDayOn(card))).toHaveLength(1);
    });
    expect(pager.page).toBe(4);
    expect(feed().cards[4]?.entryId).toBe(read[4]);
    expect(entryIds(feed().cards.slice(0, 5))).toEqual(read);
  });

  it('lands each time it is asked', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { pager, screen } = await openApp(clock);
    screen.askLanding();
    expect(pager.page).toBe(0);

    screen.swipe(1);
    screen.askLanding();

    await vi.waitFor(() => {
      expect(pager.page).toBe(0);
    });
  });

  it('keeps the reader on the card they read on to when they switch tabs and come back', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, pager, screen } = await openApp(clock);
    screen.askLanding();
    expect(pager.page).toBe(0);
    screen.swipe(2);

    screen.leave();
    screen.comeBack();

    expect(pager.page).toBe(2);
    await vi.waitFor(() => {
      expect(feed().position).toBe(2);
    });
  });

  it('keeps the reader on the card they read on to when the composition reopens (ADR 0013)', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, pager, screen, reopen } = await openApp(clock);
    screen.askLanding();
    expect(pager.page).toBe(0);
    screen.swipe(2);
    await vi.waitFor(() => {
      expect(feed().position).toBe(2);
    });
    const readOn = feed().cards[2]?.entryId;

    await reopen();

    // The new Feed opens on the reader's card, wherever its cards put it, not on the landing.
    expect(readOn).toBeDefined();
    expect(feed().cards[pager.page ?? -1]?.entryId).toBe(readOn);
    expect(pager.page).not.toBe(0);
  });
});

describe('a turn asked', () => {
  it('turns the pager once, and a tab switch never takes the reader back to it', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, pager, screen } = await openApp(clock);
    const opened = await feed().openLinkedCorrection(0, 'c_one');
    expect(opened).toBe(1);

    screen.askTurn(1);

    expect(pager.turned).toEqual([1]);
    screen.redraw();
    expect(pager.turned).toEqual([1]);
    screen.swipe(2);
    screen.leave();
    screen.comeBack();
    expect(pager.turned).toEqual([1]);
    expect(pager.page).toBe(2);
  });

  it('waits while the Feed is hidden and is taken once it is drawn again', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { pager, screen } = await openApp(clock);
    screen.leave();

    screen.askTurn(1);
    expect(pager.turned).toEqual([]);
    screen.comeBack();

    expect(pager.turned).toEqual([1]);
    screen.redraw();
    expect(pager.turned).toEqual([1]);
  });
});

describe('the cards changed', () => {
  it('keep the pager on the reader’s card when a hide drops a card before it', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { app, feed, pager, screen } = await openApp(clock);
    // A card other than the Word of the Day's, whose place its stand-in takes.
    screen.swipe(1);
    screen.swipe(2);
    screen.swipe(3);
    await vi.waitFor(() => {
      expect(feed().position).toBe(3);
      expect(feed().cards.length).toBeGreaterThan(4);
    });
    const [, , hidden, reader] = entryIds(feed().cards);

    await app.composition.hiddenEntries.hide(hidden ?? '');

    expect(feed().cards[2]?.entryId).toBe(reader);
    expect(pager.page).toBe(2);
    expect(feed().position).toBe(2);
  });

  it('while the Feed is out of sight, move the pager with the reader’s card at once', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { app, feed, pager, place, screen } = await openApp(clock);
    // A card other than the Word of the Day's, whose place its stand-in takes.
    screen.swipe(1);
    screen.swipe(2);
    screen.swipe(3);
    await vi.waitFor(() => {
      expect(feed().position).toBe(3);
      expect(feed().cards.length).toBeGreaterThan(4);
    });
    const [, , hidden, reader] = entryIds(feed().cards);
    screen.sight(false);

    await app.composition.hiddenEntries.hide(hidden ?? '');

    expect(pager.page).toBe(2);
    expect(place.cardInFront()).toBeUndefined();
    screen.sight(true);
    expect(place.cardInFront()?.entryId).toBe(reader);
  });
});

describe('a page turned out of sight', () => {
  it('is kept for the Feed’s return, but not for a reopened Feed', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, place, screen, reopen } = await openApp(clock);
    screen.sight(false);
    screen.swipe(2);
    screen.sight(true);
    await vi.waitFor(() => {
      expect(feed().position).toBe(2);
    });
    expect(place.cardInFront()).toBe(feed().cards[2]);

    screen.sight(false);
    screen.swipe(0);
    await reopen();
    expect(feed().startPosition).not.toBe(0);
    screen.sight(true);

    // The new Feed opens on the reader's card, not on the page turned in the Feed before it.
    expect(feed().position).toBe(feed().startPosition);
    expect(place.cardInFront()).toBe(feed().cards[feed().startPosition]);
  });
});

describe('the card in front of the reader', () => {
  it('is the card the Feed opens on, with no swipe, and none while the Feed is out of sight', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, place, screen } = await openApp(clock);
    const { startPosition } = feed();
    expect(place.cardInFront()).toBe(feed().cards[startPosition]);
    expect(place.positionInFront()).toBe(startPosition);

    screen.leave();
    expect(place.cardInFront()).toBeUndefined();
    expect(place.positionInFront()).toBeUndefined();
    screen.comeBack();

    expect(place.cardInFront()).toBe(feed().cards[startPosition]);
  });

  it('tells its subscribers of each turn', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { place, screen } = await openApp(clock);
    let told = 0;
    place.subscribe(() => (told += 1));

    screen.swipe(1);

    expect(told).toBe(1);
  });
});

describe('the Feed out of sight', () => {
  it('tells a Feed drawn first out of sight nothing, and the Feed a reopen replaced only that it left', () => {
    const place = placeAlone();
    const first = placedFeed([]);
    draw(place, first.feed, false);
    draw(place, first.feed, true);
    const reopened = placedFeed([]);

    draw(place, reopened.feed, false);

    expect(first.shown).toEqual([0, undefined]);
    expect(reopened.shown).toEqual([]);
  });

  it('is told the card on screen left, so a card read long enough is Seen, and the subscribers are told once', async () => {
    const time = fakeClock('2026-10-26T09:00:00Z');
    const { app, feed, place, screen } = await openApp(time.clock);
    const read = feed().cards[feed().startPosition]?.entryId;
    let told = 0;
    place.subscribe(() => (told += 1));
    time.advance(SEEN_DWELL_MS);

    screen.sight(false);

    expect(told).toBe(1);
    await vi.waitFor(() => {
      expect(app.composition.history.list.map(({ entryId }) => entryId)).toContain(read);
    });
  });
});

/** A Feed the place is told of, over `cards`, which keeps the positions it is told. */
function placedFeed(cards: readonly FeedCard[], landsAt?: number) {
  const shown: (number | undefined)[] = [];
  const state = { cards };
  const feed: PlacedFeed = {
    get cards() {
      return state.cards;
    },
    position: 0,
    show: (position) => {
      shown.push(position);
      return Promise.resolve();
    },
    landOnWordOfTheDay: () => landsAt,
  };
  return { feed, shown, state };
}

/** Tells `place` the pager is drawn with `feed`'s cards as they are now. */
function draw(
  place: ReaderPlace,
  feed: PlacedFeed,
  inSight: boolean,
  pager: FeedPager | null = null,
) {
  place.drawn({ feed, cards: feed.cards, pager, inSight });
}

/** A pager that keeps every page it is asked to show or turn to. */
function recordingPager() {
  const asked: string[] = [];
  const pager: FeedPager = {
    turnTo: (position) => asked.push(`turn ${String(position)}`),
    showPage: (position) => asked.push(`show ${String(position)}`),
  };
  return { pager, asked };
}

const placeAlone = () => createReaderPlace({ kept: (_, change) => change });

/** Today's Word of the Day card of a Feed opened on 2026-10-26, on `clock`. */
async function todaysCard(clock: Clock): Promise<FeedCard> {
  const { feed } = await openApp(clock);
  const card = feed().cards[0];
  if (wordOfTheDayOn(card) !== '2026-10-26' || card === undefined) throw new Error('no card');
  return card;
}

describe('the Reader’s Place before any Feed is drawn', () => {
  it('has no card in front of the reader, keeps no turn and tells no subscriber', () => {
    const place = placeAlone();
    let told = 0;
    place.subscribe(() => (told += 1));

    place.turn(1);
    place.left();

    expect(place.cardInFront()).toBeUndefined();
    expect(place.positionInFront()).toBeUndefined();
    expect(place.drawAsked()).toBe(0);
    expect(told).toBe(0);
  });
});

describe('a turn asked, told', () => {
  it('is taken once by the pager drawn next, telling the subscribers of the ask and of the turn', () => {
    const place = placeAlone();
    const { feed } = placedFeed([]);
    draw(place, feed, true);
    let told = 0;
    place.subscribe(() => (told += 1));
    const { pager, asked } = recordingPager();

    place.askTurn(3);
    expect(place.drawAsked()).toBe(1);
    expect(told).toBe(1);

    draw(place, feed, true, pager);
    draw(place, feed, true, pager);
    expect(asked).toEqual(['turn 3']);
    expect(told).toBe(2);
  });

  it('is dropped with no pager drawn yet', () => {
    const place = placeAlone();
    const { feed } = placedFeed([]);
    const { pager, asked } = recordingPager();
    place.askTurn(3);

    draw(place, feed, true);
    draw(place, feed, true, pager);

    expect(asked).toEqual([]);
  });
});

describe('the cards changed, told', () => {
  it('tell the subscribers, and show the reader’s page only while the Feed has a card there', () => {
    const place = placeAlone();
    const { pager, asked } = recordingPager();
    const placed = placedFeed([]);
    draw(place, placed.feed, true, pager);
    let told = 0;
    place.subscribe(() => (told += 1));

    placed.state.cards = [];
    draw(place, placed.feed, true, pager);
    expect(asked).toEqual([]);
    expect(told).toBe(1);

    placed.state.cards = [{ kind: 'end-of-cycle' }];
    draw(place, placed.feed, true);
    placed.state.cards = [{ kind: 'end-of-cycle' }];
    draw(place, placed.feed, true, pager);
    draw(place, placed.feed, true, pager);
    expect(asked).toEqual(['show 0']);
    expect(told).toBe(3);
  });
});

describe('a landing asked, told', () => {
  it('keeps who opens the Feed, a new ask each time, and tells the subscribers of each ask and of its landing', () => {
    const place = placeAlone();
    let told = 0;
    const stop = place.subscribe(() => (told += 1));

    place.landing.landed();
    expect(told).toBe(0);
    place.landing.ask('dashboard');
    const first = place.landing.asked();
    expect(first).toEqual({ feedOpener: 'dashboard' });
    place.landing.ask('dashboard');
    expect(place.landing.asked()).not.toBe(first);
    expect(told).toBe(2);
    place.landing.landed();
    expect(place.landing.asked()).toBeUndefined();
    expect(told).toBe(3);

    stop();
    place.landing.ask('link');
    expect(told).toBe(3);
  });

  it('lands with no pager drawn yet, and moves nothing when the Feed puts the reader nowhere', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const card = await todaysCard(clock);
    const place = placeAlone();
    const { pager, asked } = recordingPager();
    const nowhere = placedFeed([card]);
    draw(place, nowhere.feed, true);
    nowhere.shown.length = 0;

    place.landing.ask('link');
    place.laidOut({ feed: nowhere.feed, pager }, clock);
    expect(place.landing.asked()).toBeUndefined();
    expect(asked).toEqual([]);
    expect(nowhere.shown).toEqual([]);

    const lands = placedFeed([card], 0);
    place.landing.ask('link');
    place.laidOut({ feed: lands.feed, pager: null }, clock);
    expect(place.landing.asked()).toBeUndefined();
  });

  it('tells a Feed not seen yet nothing, nor the Feed in sight', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const card = await todaysCard(clock);
    const place = placeAlone();
    const { pager, asked } = recordingPager();
    const inSight = placedFeed([card, card]);
    draw(place, inSight.feed, true);
    inSight.shown.length = 0;
    const notSeen = placedFeed([card, card], 1);

    place.landing.ask('link');
    place.laidOut({ feed: notSeen.feed, pager }, clock);

    expect(asked).toEqual(['show 1']);
    expect(inSight.shown).toEqual([]);
    expect(notSeen.shown).toEqual([]);
  });
});

describe('a draw', () => {
  it('of the same Feed, sight and cards tells nothing, such as a return from the hidden tab', async () => {
    const { clock } = fakeClock('2026-10-26T09:00:00Z');
    const { feed, pager, place, screen } = await openApp(clock);
    screen.swipe(2);
    await vi.waitFor(() => {
      expect(feed().position).toBe(2);
    });
    let told = 0;
    place.subscribe(() => (told += 1));
    pager.page = undefined;

    screen.redraw();
    screen.redraw();

    expect(told).toBe(0);
    expect(pager.page).toBeUndefined();
  });

  it('is asked again for each turn and landing asked', () => {
    const place = createReaderPlace({ kept: (_, change) => change });
    const before = place.drawAsked();

    place.askTurn(1);
    const turned = place.drawAsked();
    place.landing.ask('link');

    expect(turned).not.toBe(before);
    expect(place.drawAsked()).not.toBe(turned);
  });
});
