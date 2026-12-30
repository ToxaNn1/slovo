import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, type Composition, type Edition } from '@slovo/core';
import {
  createFakeBackend,
  createMemoryContentPort,
  loadEdition,
  seedUserState,
} from '@slovo/core/testing';
import { renderApp } from '../shell/test-app';
import { router } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import * as homeLayout from '../app/(home)/_layout';
import FeedScreen from '../app/feed';
import OwnWordRoute from '../app/own-word/[ownWordId]';
import * as savedLayout from '../app/saved/_layout';
import { activeEditionFiles } from '../edition/edition';
import { EditionTabs } from '../shell/edition-tabs';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

jest.mock('../foreground/in-foreground', () => ({ useInForeground: () => true }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { edition: { wordOfTheDayFontFamily: 'Unbounded' } } } },
}));

const word = (index: number): Word => ({
  kind: 'word',
  id: `w_${String(index)}`,
  lemma: 'сумирний',
  stress: [1],
  partOfSpeech: 'adjective',
  primaryDefinition: 'Тихий і лагідний.',
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'everyday',
  rarity: 3,
  sources: [{ title: 'Словник' }],
  correctionIds: [],
  outOfGame: false,
  retired: false,
});

const shipped: Edition = loadEdition(activeEditionFiles.config);
const quiet = ['laterQuestions', 'weeklyRecap', 'communityWord', 'communityCounters'];
const edition: Edition = {
  ...shipped,
  isFeatureEnabled: (feature) =>
    feature === 'ownWords' || (!quiet.includes(feature) && shipped.isFeatureEnabled(feature)),
};

const clock = { now: () => new Date('2026-10-27T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

let composition: Composition;

beforeEach(async () => {
  jest.useFakeTimers();
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'everyday', displayName: 'Щодня', description: 'Щодня.', tone: 'loud' }],
      words: Array.from({ length: 20 }, (_, index) => word(index)),
    }),
    edition,
    userState: await seedUserState(
      { onboardingFinished: '2026-09-01T09:00:00Z', gesturesHintShown: true },
      { clock },
    ),
    clock,
    random: { next: () => 0 },
    backend: createFakeBackend().backend,
  });
  await composition.ownWords.setPlace('feed', true);
  await composition.ownWords.add({ text: 'Тест', meaning: 'Перевірка.', partOfSpeech: 'noun' });
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

/** Runs an action and two seconds after it: the Feed has a motion without end, so not all the timers. */
async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.advanceTimersByTimeAsync(2000);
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

/** A swipe to the right from the left edge of the Own Word's screen, let go at `translationX`. */
async function swipeFromEdge(translationX: number) {
  await settle(() => {
    fireGestureHandler(getByGestureTestId('own-word-edge-swipe'), [
      { state: State.BEGAN, translationX: 0, velocityX: 0 },
      { state: State.ACTIVE, translationX: 12, velocityX: 100 },
      { state: State.ACTIVE, translationX, velocityX: 100 },
      { state: State.END, translationX, velocityX: 100 },
    ]);
  });
}

/** The app's tabs on the Feed, turned to the reader's own word, tapped open. */
async function openedFromFeed() {
  const app = await renderApp(
    {
      _layout: () => <EditionTabs screenOptions={{ headerShown: false }} />,
      '(home)/_layout': homeLayout,
      '(home)/index': () => <Text>Dashboard</Text>,
      feed: FeedScreen,
      'saved/_layout': savedLayout,
      'saved/index': () => <Text>Saved list</Text>,
      'own-word/[ownWordId]': OwnWordRoute,
    },
    {
      shell: testShell({ remoteSwitches: switchedTo(edition), composition: opened(composition) }),
      settings: { reduceMotion: false },
    },
  );
  await settle(() => {
    router.navigate('/feed');
  });
  await fireEvent(screen.getByTestId('feed'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } },
  });
  await settle();
  for (let turns = 0; turns < 15 && screen.queryByTestId('feed-own-word') === null; turns += 1)
    await swipeUp();
  await settle(() => fireEvent.press(screen.getByTestId('feed-own-word')));
  expect(screen.getByTestId('own-word-screen')).toBeOnTheScreen();
  return { pathname: () => app.getPathname() };
}

/** The reader is on the Feed again, on the card of their own word, which VoiceOver reads there alone. */
function expectTheSameCard(app: { pathname: () => string }) {
  expect(app.pathname()).toBe('/feed');
  expect(screen.getByTestId('feed-own-word')).toBeVisible();
}

describe('the way back from an Own Word opened in the Feed (owner 28.12)', () => {
  it('leads by the button to the same card of the Feed, not to Saved', async () => {
    const app = await openedFromFeed();
    expect(screen.getByTestId('own-word-back')).toHaveTextContent('Стрічка');

    await settle(() => fireEvent.press(screen.getByTestId('own-word-back')));

    expectTheSameCard(app);
    // The first of the file draws the tabs and the Feed cold, over 5 s on CI.
  }, 20_000);

  it('leads by a swipe from the left edge to the same card, a short one stays', async () => {
    const app = await openedFromFeed();

    await swipeFromEdge(30);
    expect(app.pathname()).toMatch(/^\/own-word\//);

    await swipeFromEdge(160);
    expectTheSameCard(app);
  }, 20_000);
});
