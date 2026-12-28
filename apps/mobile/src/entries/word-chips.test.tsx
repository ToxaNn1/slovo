import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import {
  createWordChipsOpened,
  openComposition,
  type Composition,
  type TrackedUserState,
} from '@slovo/core';
import { createMemoryContentPort, loadEdition, seedUserState } from '@slovo/core/testing';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import CategoryOfCardRoute from '../app/card/category/[categoryId]';
import CategoryFeedRoute from '../app/category-feed/[categoryId]';
import EntryFromLinkScreen from '../app/entry/[entryId]';
import HomeScreen from '../app/feed';
import { activeEditionFiles } from '../edition/edition';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

// The app in the foreground, where the Feed gets its next card ready.
jest.mock('../foreground/in-foreground', () => ({ useInForeground: () => true }));

const START = new Date('2026-10-28T09:00:00Z');
const clock = { now: () => new Date(), timeZone: () => 'Europe/Kyiv' };

function word(id: string, lemma: string, more: Partial<Word> = {}): Word {
  return {
    kind: 'word',
    id,
    lemma,
    stress: [],
    partOfSpeech: 'noun',
    gender: 'feminine',
    primaryDefinition: `Значення слова ${lemma}.`,
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: 'arts-culture',
    rarity: 3,
    sources: [{ title: 'Словник' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
    ...more,
  };
}

/** The Word of the tests, each kind of Word Chip on its card. */
const bas = word('w_bas', 'бас', {
  gender: 'masculine',
  registers: ['dialectal', 'archaic'],
  region: 'Полісся',
  history: 'Вийшло з ужитку.',
  subcategoryId: 'music',
  synonyms: ['ліра', 'гуділо'],
});

let composition: Composition;
let userState: TrackedUserState;
let shell: ReturnType<typeof testShell>;

async function open(switches: { wordChips?: boolean } = {}) {
  const shipped = loadEdition(activeEditionFiles.config);
  const on: Partial<Record<string, boolean>> = {
    categoryFeed: true,
    categoryScreens: true,
    subcategories: true,
    ownWords: true,
    knowledge: true,
    wordChips: true,
    laterQuestions: false,
    selfCheck: false,
    ...switches,
  };
  const edition: typeof shipped = {
    ...shipped,
    isFeatureEnabled: (feature) => on[feature] ?? shipped.isFeatureEnabled(feature),
  };
  userState = await seedUserState(
    {
      onboardingFinished: '2026-09-01T09:00:00.000Z',
      gesturesHintShown: true,
      wordOfTheDay: { entryId: 'w_den', date: '2026-10-28' },
    },
    { clock },
  );
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'arts-culture', displayName: 'Мистецтво', description: 'Краса.', tone: 'loud' },
        { id: 'nature', displayName: 'Природа', description: 'Ліс.', tone: 'loud' },
      ],
      words: [
        word('w_lira', 'ліра'),
        bas,
        word('w_okhra', 'вохра', { registers: ['archaic'] }),
        word('w_buben', 'бубен', { gender: 'masculine', region: 'Полісся' }),
        word('w_skhyma', 'схима', { retired: true }),
        word('w_duda', 'дуда', { registers: ['dialectal'], region: 'Гуцульщина' }),
        word('w_den', 'день', { gender: 'masculine', categoryId: 'nature' }),
      ],
    }),
    edition,
    userState,
    clock,
    random: { next: () => 0 },
  });
  shell = testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(edition),
    composition: opened(composition),
  });
}

beforeEach(() => {
  jest.useFakeTimers({ now: START });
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

let pathname: () => string;

async function renderAt(initialUrl: string) {
  const app = await renderApp(
    {
      index: () => null,
      feed: HomeScreen,
      'category-feed/[categoryId]': CategoryFeedRoute,
      'entry/[entryId]': EntryFromLinkScreen,
      'search/[entryId]': () => null,
      'card/category/[categoryId]': CategoryOfCardRoute,
    },
    { shell, initialUrl },
  );
  pathname = () => app.getPathname();
  await settle();
}

const layOut = (testID: string) =>
  settle(() =>
    fireEvent(screen.getByTestId(testID), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
    }),
  );

const hidden = { includeHiddenElements: true };

/** Turns the Feed until the card of «бас» is on screen. */
async function swipeToBas() {
  for (let turns = 0; turns < 8; turns += 1) {
    if (screen.queryByRole('header', { name: /^бас/ }) !== null) return;
    await act(async () => {
      fireGestureHandler(getByGestureTestId('feed-swipe'), [
        { state: State.BEGAN, translationY: 0, velocityY: 0 },
        { state: State.ACTIVE, translationY: -12, velocityY: -1000 },
        { state: State.ACTIVE, translationY: -12, velocityY: -1000 },
        { state: State.ACTIVE, translationY: -400, velocityY: -1000 },
        { state: State.END, translationY: -400, velocityY: -1000 },
      ]);
      await jest.advanceTimersByTimeAsync(500);
    });
    await settle();
  }
  throw new Error('No card of «бас» in the Feed');
}

/** The card of «бас» on screen, on each place a Word's card is. */
const places = {
  'the Feed': async () => {
    await renderAt('/feed');
    await layOut('feed');
    await swipeToBas();
    const at = screen
      .getAllByTestId('swipe-frame', hidden)
      .find((frame) => within(frame).queryByRole('header', { name: /^бас/ }) !== null);
    if (at === undefined) throw new Error('No frame around the card');
    return within(at);
  },
  "a Category's Feed": async () => {
    await renderAt('/category-feed/arts-culture?from=w_bas');
    await layOut('category-feed');
    return within(screen.getByTestId('category-feed-card-0'));
  },
  'the Entry screen': async () => {
    await renderAt('/entry/w_bas');
    return within(screen.getByTestId('entry-frame'));
  },
};
type Card = Awaited<ReturnType<(typeof places)['the Feed']>>;

const press = (card: Card, testID: string) =>
  settle(() => fireEvent.press(card.getByTestId(testID)));

/** The Words the Card back lists, in their order. */
const listed = (card: Card) =>
  card
    .queryAllByTestId(/^word-chip-back-word-/)
    .map((row) => String(row.props['testID']).slice('word-chip-back-word-'.length));

const inMix = () => composition.mix.state.hiddenCategories.every(({ id }) => id !== 'arts-culture');

describe.each(Object.entries(places))('a Word Chip in %s', (place, show) => {
  it('turns to the Category, its counts, its Words and its screen', async () => {
    await open();
    await composition.knowledge.set('w_lira', 'known');
    const card = await show();
    await press(card, 'word-category');

    expect(card.getByRole('header', { name: 'Мистецтво' })).toBeTruthy();
    expect(card.getByText('Краса.')).toBeTruthy();
    expect(card.getByText('5 слів, з них 1 ти знаєш')).toBeTruthy();
    expect(card.getByText('Підкатегорія: Музика')).toBeTruthy();
    expect(listed(card)).toEqual(['w_okhra', 'w_buben', 'w_duda']);

    screenSettled();
    await press(card, 'word-chip-back-category');
    expect(screen).toHavePathname('/card/category/arts-culture');
    expect(within(screen.getByTestId('category-hero')).getByText('Мистецтво')).toBeTruthy();
  });

  it('takes the Category out of the Mix from its back', async () => {
    await open();
    const card = await show();
    await press(card, 'word-category');
    expect(card.getByText('У ТЕМАХ')).toBeTruthy();
    expect(inMix()).toBe(true);

    await press(card, 'word-chip-back-mix');

    expect(inMix()).toBe(false);
    // The Feed follows the Mix, so there the card goes with its Category; elsewhere it stays.
    if (place === 'the Feed') return;
    expect(card.getByText('ДОДАТИ')).toBeTruthy();
    await press(card, 'word-chip-back-mix');
    expect(inMix()).toBe(true);
  });

  it('turns to the part of speech with its gender and the Words like it', async () => {
    await open();
    const card = await show();
    await press(card, 'word-part-of-speech');

    expect(card.getByRole('header', { name: 'Іменник' })).toBeTruthy();
    expect(card.getByText('Чоловічий рід.')).toBeTruthy();
    expect(card.getByText('Кажемо: цей бас.')).toBeTruthy();
    expect(listed(card)).toEqual(['w_buben']);
  });

  it('turns to each register label', async () => {
    await open();
    const card = await show();
    await press(card, 'word-register-dialectal');
    expect(card.getByRole('header', { name: 'Діалектне слово' })).toBeTruthy();
    expect(card.getByText('Де кажуть: Полісся.')).toBeTruthy();
    // The Words said there, before those with the label.
    expect(card.getByText('Ще слова звідти')).toBeTruthy();
    expect(listed(card)).toEqual(['w_buben']);

    await press(card, 'word-chip-back-front');
    await press(card, 'word-register-archaic');
    expect(card.getByRole('header', { name: 'Застаріле слово' })).toBeTruthy();
    expect(card.getByText('Вийшло з ужитку.')).toBeTruthy();
    expect(listed(card)).toEqual(['w_okhra']);
    expect(await createWordChipsOpened({ userState }).count()).toBe(2);
  });

  it('turns to the meaning of a Synonym and opens its Word from there', async () => {
    await open();
    const card = await show();
    await press(card, 'word-tab-links');
    await press(card, 'word-synonyms-ліра');

    expect(card.getByRole('header', { name: 'Ліра' })).toBeTruthy();
    expect(card.getByText('Іменник, жіночий рід')).toBeTruthy();
    expect(card.getByText('Значення слова ліра.')).toBeTruthy();
    screenSettled();
    await press(card, 'word-chip-back-open');
    expect(pathname()).toMatch(/\/w_lira$/);
  });

  it('offers a Synonym SLOVO has no Word for as an Own Word', async () => {
    await open();
    const card = await show();
    await press(card, 'word-tab-links');
    await press(card, 'word-synonyms-гуділо');
    expect(card.getByText(/^Цього слова в SLOVO ще немає/)).toBeTruthy();
    expect(screen.queryByTestId('own-word-text')).toBeNull();

    await press(card, 'word-chip-back-own-word');

    expect(screen.getByTestId('own-word-sheet', hidden)).toBeTruthy();
    expect(screen.getByTestId('own-word-text')).toHaveDisplayValue('гуділо');
  });

  it('is a plain label with the switch off, and a Synonym opens its Word at once', async () => {
    await open({ wordChips: false });
    const card = await show();
    for (const label of ['word-part-of-speech', 'word-register-dialectal'])
      await press(card, label);
    expect(card.queryByTestId('card-turn', hidden)).toBeNull();
    expect(card.queryByTestId('word-chip-back', hidden)).toBeNull();

    await press(card, 'word-tab-links');
    expect(card.queryByRole('button', { name: 'гуділо' })).toBeNull();
    screenSettled();
    await press(card, 'word-synonyms-ліра');
    expect(pathname()).toMatch(/\/w_lira$/);
  });
});
