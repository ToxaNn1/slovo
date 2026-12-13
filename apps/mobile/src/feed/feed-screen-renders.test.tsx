import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import {
  openComposition,
  type Clock,
  type Composition,
  type Edition,
  type TrackedUserState,
} from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Activity, useSyncExternalStore } from 'react';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import HomeScreen from '../app/feed';
import { activeEditionFiles } from '../edition/edition';
import { type Shell } from '../shell-value';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

// The app in the foreground, where the Feed is in sight.
jest.mock('../foreground/in-foreground', () => ({ useInForeground: () => true }));

/** How many times the Feed screen rendered: it reads the Feed once a render. */
let mockScreenRenders = 0;
jest.mock('./feed', () => {
  const actual: typeof import('./feed') = jest.requireActual('./feed');
  return {
    ...actual,
    useFeed: (...args: Parameters<typeof actual.useFeed>) => {
      mockScreenRenders += 1;
      return actual.useFeed(...args);
    },
  };
});

/** How many downloads of the media ahead the Feed asked for. */
let mockPrefetches = 0;
jest.mock('../media/shell-media', () => {
  const actual: typeof import('../media/shell-media') = jest.requireActual('../media/shell-media');
  return {
    ...actual,
    prefetchAhead: (...args: Parameters<typeof actual.prefetchAhead>) => {
      mockPrefetches += 1;
      return actual.prefetchAhead(...args);
    },
  };
});

/** Whether the Feed is out of focus, waiting in a hidden Activity as the tabs keep it. */
let hiddenNow = false;
const hiddenListeners = new Set<() => void>();
function setHidden(hidden: boolean) {
  hiddenNow = hidden;
  for (const listener of hiddenListeners) listener();
}
function subscribeHidden(listener: () => void) {
  hiddenListeners.add(listener);
  return () => {
    hiddenListeners.delete(listener);
  };
}

/** The Feed screen in an Activity the test hides and shows, as the tabs do. */
function HideableFeed() {
  const hidden = useSyncExternalStore(subscribeHidden, () => hiddenNow);
  return (
    <Activity mode={hidden ? 'hidden' : 'visible'}>
      <HomeScreen />
    </Activity>
  );
}

const clock: Clock = { now: () => new Date(Date.now()), timeZone: () => 'Europe/Kyiv' };

function word(id: string, lemma: string): Word {
  return {
    kind: 'word',
    id,
    lemma,
    stress: [1],
    partOfSpeech: 'adjective',
    primaryDefinition: `Значення слова ${lemma}.`,
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: 'emotions-character',
    rarity: 3,
    sources: [{ title: 'Словник' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
  };
}

let userState: TrackedUserState;
let composition: Composition;
let editionInEffect: Edition;
let shell: Shell;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-11-03T09:00:00Z') });
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

/** Lets the screen and the Core settle, a second on the clock. */
async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.advanceTimersByTimeAsync(1000);
  });
}

/** One swipe up on the Feed, which turns it to the next page. */
async function swipeUp() {
  await settle(() => {
    fireGestureHandler(getByGestureTestId('feed-swipe'), [
      { state: State.BEGAN, translationY: 0, velocityY: 0 },
      { state: State.ACTIVE, translationY: -12, velocityY: -1000 },
      { state: State.ACTIVE, translationY: -12, velocityY: -1000 },
      { state: State.ACTIVE, translationY: -400, velocityY: -1000 },
      { state: State.END, translationY: -400, velocityY: -1000 },
    ]);
  });
}

/** The app on the Feed over five Words, past the onboarding and its gestures hint. */
async function openApp({ layOut = true }: { layOut?: boolean } = {}) {
  editionInEffect = loadEdition(activeEditionFiles.config);
  userState = await seedUserState(
    { onboardingFinished: '2026-09-01T09:00:00.000Z', gesturesHintShown: true },
    { clock },
  );
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'emotions-character', displayName: 'Емоції', description: 'Емоції.', tone: 'loud' },
      ],
      words: [
        word('w_sumyrnyi', 'сумирний'),
        word('w_lahidnyi', 'лагідний'),
        word('w_veselyi', 'веселий'),
        word('w_khmurnyi', 'хмурний'),
        word('w_zhvavyi', 'жвавий'),
      ],
    }),
    edition: editionInEffect,
    userState,
    clock,
    random: { next: () => 0 },
  });
  shell = testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(editionInEffect),
    composition: opened(composition),
  });
  await renderApp({ index: HideableFeed }, { shell });
  await settle();
  if (!layOut) return;
  // The pager lays its pages out at its measured height.
  await fireEvent(screen.getByTestId('feed'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
  });
  await settle();
}

describe('the Feed opened afresh', () => {
  it('draws its first card before the pager is laid out, so no frame shows an empty screen', async () => {
    await openApp({ layOut: false });

    expect(screen.getByTestId(`feed-card-${String(composition.feed.position)}`)).toBeTruthy();
  });
});

describe('the Feed screen on a swipe (perf pass, 19.11)', () => {
  it('renders once when the swipe brings the Feed a new card, and not at all otherwise', async () => {
    await openApp();

    const swipes: { position: number; newCard: boolean; renders: number }[] = [];
    for (let swipe = 0; swipe < 4; swipe += 1) {
      const before = mockScreenRenders;
      const cardsBefore = composition.feed.cards;
      await swipeUp();
      swipes.push({
        position: composition.feed.position,
        newCard: composition.feed.cards !== cardsBefore,
        renders: mockScreenRenders - before,
      });
    }

    // The first swipe turns to the card the Feed already had ready after the
    // Word of the Day; each one after it gets the next card ready.
    expect(swipes).toEqual([
      { position: 1, newCard: false, renders: 0 },
      { position: 2, newCard: true, renders: 1 },
      { position: 3, newCard: true, renders: 1 },
      { position: 4, newCard: true, renders: 1 },
    ]);
  });
});

describe('the Feed back in sight (app pass 06.12)', () => {
  it('downloads no media again and wakes no listener of the place when its cards did not change', async () => {
    await openApp();
    await swipeUp();
    await settle(() => {
      setHidden(true);
    });
    const prefetchesBefore = mockPrefetches;
    let placeChanges = 0;
    const stop = shell.readerPlace.subscribe(() => {
      placeChanges += 1;
    });

    await settle(() => {
      setHidden(false);
    });
    stop();

    expect(mockPrefetches - prefetchesBefore).toBe(0);
    // Only the place's own «in sight again», which keeps the reader's card.
    expect(placeChanges).toBe(1);
    expect(composition.feed.position).toBe(1);
  });

  it('downloads the media of new Words ahead it turns to after', async () => {
    await openApp();
    await settle(() => {
      setHidden(true);
    });
    await settle(() => {
      setHidden(false);
    });
    const prefetchesBefore = mockPrefetches;

    // The first swipe keeps the same Word ahead; the second brings a new one.
    await swipeUp();
    await swipeUp();

    expect(mockPrefetches - prefetchesBefore).toBeGreaterThan(0);
  });
});
