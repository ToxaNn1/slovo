import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import {
  openComposition,
  type Composition,
  type TrackedUserState,
  type Edition,
} from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { renderApp as renderInApp } from '../shell/test-app';
import { act, fireEvent, screen } from 'expo-router/testing-library';

import HomeScreen from '../app/feed';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { activeEditionFiles } from '../edition/edition';
import { feedMusicPlayer } from '../sounds/interface-sounds';
import { screenSettled } from '../use-open-screen';

const config = activeEditionFiles.config as { featureSwitches: Record<string, string> };

/** The UA Edition in effect. */
let editionInEffect: Edition;

/** The user state the settings and the composition keep, opened afresh for each test. */
let userState: TrackedUserState;

/** The composition the screens read, opened afresh for each test. */
let composition: Composition;

const clock = { now: () => new Date('2026-10-28T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

// The app in the foreground, where the Feed gets its next card ready.
const mockForeground = { active: true, listeners: new Set<() => void>() };
jest.mock('../foreground/in-foreground', () => {
  const { useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  return {
    useInForeground: () =>
      useSyncExternalStore(
        (listener) => {
          mockForeground.listeners.add(listener);
          return () => mockForeground.listeners.delete(listener);
        },
        () => mockForeground.active,
      ),
  };
});
jest.mock('../sounds/interface-sounds', () => ({
  ...jest.requireActual<object>('../sounds/interface-sounds'),
  feedMusicPlayer: {
    hold: (piece: number) => {
      mockHeardMusic.push(piece);
      return () => mockHeardMusic.splice(mockHeardMusic.indexOf(piece), 1);
    },
    duck: () => undefined,
    onStopped: jest.fn(),
  },
}));
/** The Feed Music asked for now. */
const mockHeardMusic: number[] = [];

/** What the Feed asked to be told when the system stops the music. */
const tellStopped = jest.mocked(feedMusicPlayer.onStopped).mock.calls[0]?.[0];

/** The notch and the home indicator of an iPhone with Face ID. */
const insets = { top: 47, left: 0, right: 0, bottom: 34 };

/** A Word of the Edition's first Category, with the Stress on its second letter. */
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

/** Opens the composition over two Words. */
async function open() {
  editionInEffect = loadEdition({
    ...config,
    featureSwitches: { ...config.featureSwitches, feedMusic: 'on' },
  });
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
      words: [word('w_sumyrnyi', 'сумирний'), word('w_lahidnyi', 'лагідний')],
    }),
    edition: editionInEffect,
    userState: userState,
    clock,
    // The first Word in each draw, so each opening shows the same Word of the Day.
    random: { next: () => 0 },
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockForeground.active = true;
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.runAllTimersAsync();
  });
}

/** The Shell the app draws under: the settings and the composition over the test's user state. */
const shell = () =>
  testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(editionInEffect),
    composition: opened(composition),
  });

/** The app on the Feed with the Feed Music chosen. */
async function renderFeed(feedMusic: string) {
  await open();
  await renderInApp({ index: HomeScreen }, { shell: shell(), settings: { feedMusic }, insets });
  await settle();
}

describe('the Feed Music in the Feed', () => {
  it('plays the piece the reader picked, and its button silences it and lets it play again', async () => {
    await renderFeed('tysha');
    expect(mockHeardMusic).toEqual([301]);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Вимкнути музику' })));
    expect(mockHeardMusic).toEqual([]);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Увімкнути музику' })));
    expect(mockHeardMusic).toEqual([301]);
  });

  it('shows the music as silenced once the system stopped it, and a tap plays it again', async () => {
    await renderFeed('tysha');
    await settle(() => {
      tellStopped?.();
    });
    expect(mockHeardMusic).toEqual([]);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Увімкнути музику' })));
    expect(mockHeardMusic).toEqual([301]);
  });

  it('stops as the app leaves the foreground', async () => {
    await renderFeed('tysha');
    expect(mockHeardMusic).toEqual([301]);
    await settle(() => {
      mockForeground.active = false;
      for (const tell of mockForeground.listeners) tell();
    });

    expect(mockHeardMusic).toEqual([]);
  });

  it.each(['none', 'a-newer-piece'])('plays nothing and has no button for «%s»', async (chosen) => {
    await renderFeed(chosen);

    expect(mockHeardMusic).toEqual([]);
    expect(screen.queryByTestId('feed-music-button')).toBeNull();
  });
});
