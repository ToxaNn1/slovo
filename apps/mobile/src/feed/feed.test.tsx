import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Correction, Word } from '@slovo/contracts';
import { createReaderPlace, openComposition, type Composition, type FeedCard } from '@slovo/core';
import {
  createMemoryContentPort,
  seedUserState,
  loadEdition,
  SEEN_DWELL_MS,
} from '@slovo/core/testing';
import type { VerticalPagerHandle } from '@slovo/ui';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Activity, createContext, type ReactNode } from 'react';

import { keep } from '../keep';
import { useFeed } from './feed';
import { useGoalReachedLemmas } from './goal-reached';
import { activeEditionFiles } from '../edition/edition';

const { config } = activeEditionFiles;

/** The composition the Feed reads, opened afresh for each test. */
let mockComposition: Composition;

jest.mock('../composition', () => ({ useComposition: () => mockComposition }));
/**
 * The Feed's tab as a test moves it: focused, or out of focus and then
 * hidden in an Activity a frame later, as the tabs' screen layout does.
 */
let mockTab = { focused: true, hidden: false };
const mockTabListeners = new Set<() => void>();
function mockUseTab() {
  return jest.requireActual<typeof import('react')>('react').useSyncExternalStore(
    (listener: () => void) => {
      mockTabListeners.add(listener);
      return () => {
        mockTabListeners.delete(listener);
      };
    },
    () => mockTab,
  );
}
/**
 * The tab's focus as the navigation gives it: from above the screen, so the
 * render that brings the screen out of hiding gives it its focus back too.
 */
const mockTabFocus = createContext(true);
// The app is in the foreground.
jest.mock('expo-router', () => ({
  useIsFocused: () => jest.requireActual<typeof import('react')>('react').use(mockTabFocus),
}));

/** The Feed's tab as the tabs' screen layout keeps it: out of focus, it waits in a hidden Activity. */
function TabScreen({ children }: { children: ReactNode }) {
  const { focused, hidden } = mockUseTab();
  return (
    <mockTabFocus.Provider value={focused}>
      <Activity mode={hidden ? 'hidden' : 'visible'}>{children}</Activity>
    </mockTabFocus.Provider>
  );
}

/** Moves the Feed's tab as the tabs' screen layout does. */
async function switchTab(to: typeof mockTab) {
  mockTab = to;
  await act(() => {
    for (const listener of mockTabListeners) listener();
  });
}

/** Opens another tab, and comes back to the Feed's. */
async function switchTabAndBack() {
  await switchTab({ focused: false, hidden: false });
  await switchTab({ focused: false, hidden: true });
  await switchTab({ focused: true, hidden: false });
}
jest.mock('../foreground/in-foreground', () => ({ useInForeground: () => true }));
/** The media prefetch the Feed asks for, by the Words it names. */
const mockPrefetchAhead = jest.fn((_shell: unknown, _wordIds: readonly string[], _voice: string) =>
  Promise.resolve(),
);
jest.mock('../shell-value', () => ({ useShell: () => ({}) }));
jest.mock('../media/shell-media', () => ({
  prefetchAhead: (shell: unknown, wordIds: readonly string[], voice: string) =>
    mockPrefetchAhead(shell, wordIds, voice),
}));

/** A Word «слово{n}» that links the Correction `c_one`. */
const word = (index: number): Word => ({
  kind: 'word',
  id: `w_test${String(index)}`,
  lemma: `слово${String(index)}`,
  stress: [2],
  partOfSpeech: 'noun',
  primaryDefinition: `The meaning of test${String(index)}.`,
  extraDefinitions: [],
  examples: [{ text: `Речення: слово${String(index)}.` }],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'nature',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: ['c_one'],
  outOfGame: false,
  retired: false,
});

const correction: Correction = {
  kind: 'correction',
  id: 'c_one',
  nonStandardForm: 'bad one',
  correctionType: 'calque',
  standardEquivalents: ['good one'],
  explanation: 'Why one reads better.',
  examplePair: { nonStandard: 'They said bad one.', standard: 'They said good one.' },
  categoryId: 'everyday',
  sources: [{ title: 'Test source' }],
  literaryUses: [],
  retired: false,
};

/** The pager the Feed turns, which keeps the page it shows and how it got there. */
function fakePager() {
  const pager: VerticalPagerHandle & { page?: number; turned: number[] } = {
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

/** Opens the app's Feed over 10 Words and a Correction they link, past the onboarding. */
async function openFeed() {
  let now = new Date('2026-10-26T09:00:00Z').getTime();
  const clock = { now: () => new Date(now), timeZone: () => 'Europe/Kyiv' };
  const userState = await seedUserState({ onboardingFinished: '2026-10-01T09:00:00Z' });
  const content = createMemoryContentPort({
    categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
    correctionCategories: [
      { id: 'everyday', displayName: 'Щоденне', description: 'Щоденне.', tone: 'loud' },
    ],
    words: Array.from({ length: 10 }, (_, i) => word(i)),
    corrections: [correction],
  });
  // A reopen, as after a sync or a Patch, opens a new composition over the same user state.
  const open = () =>
    openComposition({
      content,
      edition: loadEdition(config),
      userState,
      clock,
      random: { next: () => 0 },
    });
  mockComposition = await open();
  const pager = fakePager();
  const ref = { current: pager };
  const place = createReaderPlace({ kept: keep });
  const feed = await renderHook(
    ({ voice }: { voice: string }) => useFeed(ref, { clock, place, voice }),
    { initialProps: { voice: 'oksana' }, wrapper: TabScreen },
  );
  await waitFor(() => {
    expect(feed.result.current.cards.length).toBeGreaterThan(1);
  });
  return {
    feed,
    pager,
    landing: place.landing,
    place,
    /** Lets the card on screen stay long enough to be Seen. */
    dwell: () => {
      now += SEEN_DWELL_MS;
    },
    reopen: async () => {
      await mockComposition.close();
      mockComposition = await open();
      await feed.rerender({ voice: 'oksana' });
    },
  };
}

/** Whether `card` is the Feed's goal-reached card, «Ціль дня виконано!». */
const isGoalCard = (card: FeedCard | undefined) =>
  card?.kind === 'notice' && card.notice === 'goalReached';

beforeEach(() => {
  mockTab = { focused: true, hidden: false };
});

describe('the Feed on its pager', () => {
  it('turns the pager to a linked Correction it opens, right after the Word', async () => {
    const { feed, pager } = await openFeed();
    const position = feed.result.current.cards.findIndex(
      (card) => card.kind === 'word' && card.model.linkedCorrections.length > 0,
    );
    expect(position).not.toBe(-1);

    await act(() => {
      feed.result.current.openCorrection(position, 'c_one');
    });

    await waitFor(() => {
      expect(pager.turned).toEqual([position + 1]);
    });
    expect(feed.result.current.cards[position + 1]?.entryId).toBe('c_one');
  });

  it('keeps the pager on the reader’s card when a hide drops a card before it', async () => {
    const { feed, pager } = await openFeed();
    // Card 0 is today's Word of the Day, whose hide puts a stand-in in its
    // place; hide an ordinary Word's card before the reader instead.
    await act(() => {
      feed.result.current.onCardChange(3);
    });
    pager.page = 3;
    await waitFor(() => {
      expect(feed.result.current.cards.length).toBeGreaterThan(4);
    });
    const before = feed.result.current.cards;
    const hidden = before[2];
    const reader = before[3]?.entryId;
    expect(hidden?.kind).toBe('word');
    expect(reader).toBeDefined();

    await act(() => mockComposition.hiddenEntries.hide(hidden?.entryId ?? ''));

    expect(feed.result.current.cards[2]?.entryId).toBe(reader);
    expect(pager.page).toBe(2);
    expect(mockComposition.feed.position).toBe(2);
  });

  it('downloads the media of the Words after the card the reader turned to', async () => {
    const { feed } = await openFeed();

    await act(() => {
      feed.result.current.onCardChange(1);
    });

    const ahead = feed.result.current.cards
      .slice(2)
      .flatMap((card) => (card.kind === 'word' ? [card.model.wordId] : []));
    expect(ahead.length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(mockPrefetchAhead.mock.lastCall?.[1]).toEqual(ahead);
    });
  });

  it('downloads the media ahead again in the voice the reader chose', async () => {
    const { feed } = await openFeed();
    await act(() => {
      feed.result.current.onCardChange(1);
    });
    await waitFor(() => {
      expect(mockPrefetchAhead.mock.lastCall?.[2]).toBe('oksana');
    });

    await feed.rerender({ voice: 'taras' });

    await waitFor(() => {
      expect(mockPrefetchAhead.mock.lastCall?.[2]).toBe('taras');
    });
  });
});

// Ticket #2106: the goal-reached card holds its own Mascot, which learns of it from the reader's place.
describe('the card in front of the reader', () => {
  it('is the goal-reached card a hide puts in front of the reader, and again once back from another tab', async () => {
    const { feed, place, dwell } = await openFeed();
    await act(() => mockComposition.xpLog.setDailyGoal(3));
    // The reader reads on until the Word that meets the goal is on screen, with the card after it.
    let goal = -1;
    for (let position = 0; goal === -1 && position < 8; position += 1) {
      await act(() => {
        feed.result.current.onCardChange(position);
      });
      dwell();
      goal = feed.result.current.cards.findIndex(isGoalCard);
    }
    expect(goal).toBeGreaterThan(0);
    expect(mockComposition.feed.position).toBe(goal - 1);
    expect(isGoalCard(place.cardInFront())).toBe(false);
    const told: boolean[] = [];
    place.subscribe(() => told.push(isGoalCard(place.cardInFront())));

    await act(() =>
      mockComposition.hiddenEntries.hide(feed.result.current.cards[goal - 1]?.entryId ?? ''),
    );

    expect(isGoalCard(place.cardInFront())).toBe(true);
    expect(told.at(-1)).toBe(true);
    await switchTabAndBack();
    expect(told).toContain(false);
    expect(isGoalCard(place.cardInFront())).toBe(true);
  });

  it('is today’s Word of the Day card the landing turns the pager to', async () => {
    const { feed, place, pager, landing } = await openFeed();
    await act(() => {
      feed.result.current.onCardChange(2);
    });

    await act(() => {
      landing.ask('dashboard');
    });

    const card = place.cardInFront();
    expect(card?.kind === 'word' && card.wordOfTheDay !== undefined).toBe(true);
    expect(feed.result.current.cards[pager.page ?? -1]).toBe(card);
    expect(landing.asked()).toBeUndefined();
  });

  // Owner 08.12: «Ще про слово →» showed the card the reader left, then jumped.
  it('is today’s Word of the Day card as the Feed comes back in sight for a landing asked on another tab, never the card left first', async () => {
    const { feed, place, pager, landing } = await openFeed();
    await act(() => {
      feed.result.current.onCardChange(1);
    });
    await switchTab({ focused: false, hidden: false });
    await switchTab({ focused: false, hidden: true });
    const shown = jest.spyOn(mockComposition.feed, 'show');

    await act(() => {
      landing.ask('dashboard');
    });
    await switchTab({ focused: true, hidden: false });

    const card = place.cardInFront();
    expect(card?.kind === 'word' && card.wordOfTheDay !== undefined).toBe(true);
    expect(feed.result.current.cards[pager.page ?? -1]).toBe(card);
    expect(landing.asked()).toBeUndefined();
    // The Feed hears of the Word of the Day card alone: the card left never came on screen.
    expect(shown.mock.calls).toEqual([[pager.page]]);
  });
});

// Owner checks 30.11: a goal-reached card already in the Feed names no Word a clear took out of History.
describe('the Words the goal-reached card names', () => {
  it('are the Lemmas History still holds: none once History is cleared', async () => {
    const { feed, dwell } = await openFeed();
    await act(() => mockComposition.xpLog.setDailyGoal(3));
    let goal = -1;
    for (let position = 0; goal === -1 && position < 8; position += 1) {
      await act(() => {
        feed.result.current.onCardChange(position);
      });
      dwell();
      goal = feed.result.current.cards.findIndex(isGoalCard);
    }
    const card = feed.result.current.cards[goal];
    if (card?.kind !== 'notice' || card.notice !== 'goalReached') throw new Error('No goal card.');
    const lemmas = await renderHook(() => useGoalReachedLemmas(card.words));
    expect(card.words).toHaveLength(3);
    expect(lemmas.result.current).toEqual(card.words.map(({ lemma }) => lemma));

    await act(() => mockComposition.history.clear());

    expect(lemmas.result.current).toEqual([]);
  });
});
