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
import type { AppStateStatus } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import HomeScreen from '../app/feed';
import { activeEditionFiles } from '../edition/edition';
import { type Shell } from '../shell-value';
import { listen } from '../shell/lifecycle';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

/** Whether the app is in the foreground, as the screens read it: it follows the fake app state. */
const mockForeground = { active: true, listeners: new Set<() => void>() };

// The app in the foreground, where the Feed gets its next card ready, until the test moves it.
jest.mock('../foreground/in-foreground', () => {
  const { useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  return {
    useInForeground: () =>
      useSyncExternalStore(
        (listener: () => void) => {
          mockForeground.listeners.add(listener);
          return () => mockForeground.listeners.delete(listener);
        },
        () => mockForeground.active,
      ),
  };
});

/** The time the fake timers keep, in the reader's time zone, so moving the timers moves the clock. */
const clock: Clock = { now: () => new Date(Date.now()), timeZone: () => 'Europe/Kyiv' };

/** Two minutes to midnight on Tuesday 3 November in Kyiv. */
const BEFORE_MIDNIGHT = new Date('2026-11-03T21:58:00Z');

const hidden = { includeHiddenElements: true };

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

/** The device's app state, which the test moves. */
function fakeAppState() {
  const listeners = new Set<(state: AppStateStatus) => void>();
  const source = {
    currentState: 'active' as AppStateStatus,
    addEventListener(_type: 'change', listener: (state: AppStateStatus) => void) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
  };
  return {
    source,
    moveTo(state: AppStateStatus) {
      source.currentState = state;
      mockForeground.active = state === 'active';
      for (const listener of mockForeground.listeners) listener();
      for (const listener of listeners) listener(state);
    },
  };
}

let userState: TrackedUserState;
let composition: Composition;
let editionInEffect: Edition;
let stopLifecycle: () => void = () => undefined;

beforeEach(() => {
  jest.useFakeTimers({ now: BEFORE_MIDNIGHT });
});

afterEach(() => {
  mockForeground.active = true;
  stopLifecycle();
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

/** The app on the Feed, with the lifecycle following the device's app state and the clock. */
async function openApp(appState: ReturnType<typeof fakeAppState>['source']) {
  editionInEffect = loadEdition(activeEditionFiles.config);
  // Onboarding finished weeks ago: nothing covers the Feed, and its first week is over.
  // The gestures hint was shown on an earlier launch: its finger demo loops for as long as
  // the sheet is open, which settling every timer would never finish. It has its own test.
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
      ],
    }),
    edition: editionInEffect,
    userState,
    clock,
    random: { next: () => 0 },
  });
  const shell: Shell = testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(editionInEffect),
    composition: opened(composition),
  });
  await renderApp({ index: HomeScreen }, { shell });
  // The lifecycle starts once the app is drawn, as the app's own Lifecycle does in an effect.
  stopLifecycle = listen(shell, {
    clock,
    appState,
    writeWidgetSnapshot: () => undefined,
    takeWidgetWishes: () => Promise.resolve([]),
    spotlight: { replace: () => Promise.resolve() },
  });
  await settle();
  // The pager lays its pages out once it knows its height.
  await fireEvent(screen.getByTestId('feed'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
  });
  await settle();
}

/** The Feed on 3 November: its header and the kicker of its Word of the Day, on its tabbed card. */
function expectTuesday() {
  expect(screen.getByText('вт, 3 листопада', hidden)).toBeTruthy();
  expect(screen.getByText('Слово дня · 03.11', hidden)).toBeTruthy();
}

describe('the Feed on a new local day', () => {
  it('shows the new date in its header and the new Word of the Day next, past midnight with the app open', async () => {
    const appState = fakeAppState();
    await openApp(appState.source);
    expectTuesday();

    // Six minutes on: the app stayed open past midnight.
    await settle(() => jest.advanceTimersByTimeAsync(6 * 60_000));

    expect(screen.getByText('ср, 4 листопада', hidden)).toBeTruthy();
    expect(screen.queryByText('вт, 3 листопада', hidden)).toBeNull();
    // The card on screen stays; the new day's Word of the Day comes after the next swipe.
    await swipeUp();
    expect(screen.getByText('Слово дня · 04.11', hidden)).toBeTruthy();
  });

  it('shows the new date in its header and the new Word of the Day on screen, on a return to the foreground on a new day', async () => {
    const appState = fakeAppState();
    await openApp(appState.source);
    expectTuesday();

    // In the background timers stop: the clock moves past midnight with none firing.
    await settle(() => {
      appState.moveTo('background');
    });
    jest.setSystemTime(new Date('2026-11-04T07:30:00Z'));
    await settle(() => {
      appState.moveTo('active');
    });

    expect(screen.getByText('ср, 4 листопада', hidden)).toBeTruthy();
    expect(screen.queryByText('вт, 3 листопада', hidden)).toBeNull();
    // No swipe: the reader comes back to the new day's Word of the Day, not the day before's.
    const { cards, position } = composition.feed;
    expect(cards[position]).toMatchObject({
      kind: 'word',
      wordOfTheDay: { year: 2026, month: 11, day: 4 },
    });
    expect(screen.getByText('Слово дня · 04.11', hidden)).toBeTruthy();
  });
});
