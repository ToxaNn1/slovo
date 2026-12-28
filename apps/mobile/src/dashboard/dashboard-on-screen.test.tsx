import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Correction, Word } from '@slovo/contracts';
import {
  openComposition,
  type Composition,
  type Edition,
  type TrackedUserState,
} from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Linking } from 'react-native';

import HomeScreen from '../app/(home)/index';
import CategoriesScreen from '../app/(home)/categories';
import CategoryScreen from '../app/(home)/category/[categoryId]';
import CorrectionCategoriesScreen from '../app/correction-categories';
import CorrectionCategoryScreen from '../app/correction-category/[categoryId]';
import CorrectionTypeScreen from '../app/correction-type/[type]';
import CuratedCollectionScreen from '../app/(home)/curated-collection/[collectionId]';
import FeedScreen from '../app/feed';
import EntryFromSearchScreen from '../app/search/[entryId]';
import PreviousWordScreen from '../app/(home)/word/[entryId]';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { deviceAppStore } from '../edition/device-app-store';
import { storeAddress } from '../force-update/store-link';
import { openOnce, type Opening } from '../opening';
import { screenSettled } from '../use-open-screen';
import { setSplashPlaying } from '../shell/splash-over';

const { config } = activeEditionFiles;

const clock = { now: () => new Date('2026-10-28T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

// The app in the foreground, where the Feed gets its next card ready.
jest.mock('../foreground/in-foreground', () => ({ useInForeground: () => true }));

// A build with a version, which a test run has none of.
jest.mock('../device/device-facts', () => ({
  deviceFacts: { appVersion: '1.0.0', platform: 'ios', updateChannel: undefined, deviceModel: '' },
}));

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

function correction(
  id: string,
  nonStandardForm: string,
  standardEquivalents: Correction['standardEquivalents'],
): Correction {
  return {
    kind: 'correction',
    id,
    nonStandardForm,
    correctionType: 'surzhyk',
    standardEquivalents,
    explanation: `Пояснення до ${nonStandardForm}.`,
    examplePair: { nonStandard: 'Так кажуть.', standard: 'Так краще.' },
    categoryId: 'everyday',
    sources: [{ title: 'Словник' }],
    literaryUses: [],
    retired: false,
  };
}

let editionInEffect: Edition;
let userState: TrackedUserState;
let composition: Composition;
/** Opens the composition again over the same content and user state, as a reopen does. */
let openOver: () => Promise<Composition>;

/**
 * Opens the composition over three Words. Today's
 * Word of the Day is сумирний, and the reader was on a later card of the Feed.
 */
async function open({
  previousWords = true,
  curatedCollections = true,
  categoryScreens = true,
  correctionCategoryScreens = true,
  correctionTypeGrid = true,
  /** The local days with the XP of an Active Day. */
  activeDays = [] as readonly string[],
} = {}) {
  const shipped = loadEdition(config);
  editionInEffect = {
    ...shipped,
    isFeatureEnabled: (feature) =>
      feature === 'categoryScreens'
        ? categoryScreens
        : feature === 'correctionCategoryScreens'
          ? correctionCategoryScreens
          : feature === 'correctionTypeGrid'
            ? correctionTypeGrid
            : feature === 'previousWords'
              ? previousWords && shipped.isFeatureEnabled(feature)
              : // The UA Edition ships the rail off till a content spec; the test turns it on.
                feature === 'curatedCollections'
                ? curatedCollections
                : // No later question takes the Word of the Day's place in the Feed, and the freezes are
                  // off, as the remote switches keep them (owner, 19.11).
                  feature !== 'laterQuestions' &&
                  feature !== 'streakFreezes' &&
                  shipped.isFeatureEnabled(feature),
  };
  userState = await seedUserState(
    {
      onboardingFinished: '2026-09-01T09:00:00.000Z',
      wordOfTheDay: { entryId: 'w_sumyrnyi', date: '2026-10-28' },
      feedPosition: { entryId: 'w_tykhyi', date: '2026-10-28' },
      wordOfTheDayArchive: { '2026-10-27': 'w_lahidnyi' },
      // The gestures hint was shown on an earlier launch: its finger demo loops for as long as
      // the sheet is open, which settling every timer would never finish. It has its own test.
      gesturesHintShown: true,
      xpLog: Object.fromEntries(
        activeDays.map((date) => [
          `seeded-${date}`,
          { kind: 'xp', date, at: `${date}T05:00:00.000Z`, source: 'game-round', amount: 5 },
        ]),
      ),
    },
    { clock },
  );
  const content = createMemoryContentPort({
    categories: [
      { id: 'emotions-character', displayName: 'Емоції', description: 'Емоції.', tone: 'loud' },
    ],
    words: [
      word('w_sumyrnyi', 'сумирний'),
      word('w_lahidnyi', 'лагідний'),
      word('w_tykhyi', 'тихий'),
    ],
    correctionCategories: [
      { id: 'everyday', displayName: 'Щоденне', description: 'Щоденне.', tone: 'loud' },
    ],
    corrections: [
      correction('c_shoby', 'шоби', ['щоб', 'аби']),
      correction('c_tipa', 'типу', ['ніби']),
    ],
    curatedCollections: [
      {
        id: 'cc_lahidni',
        name: 'Лагідні слова',
        description: 'Слова, що звучать мʼяко.',
        publishedOn: '2026-10-20',
        retired: false,
        entryIds: ['w_lahidnyi', 'w_tykhyi'],
      },
    ],
  });
  openOver = () =>
    openComposition({
      content,
      edition: editionInEffect,
      userState,
      clock,
      random: { next: () => 0 },
    });
  composition = await openOver();
}

beforeEach(() => {
  // The routes read the device's clock: the same morning as the composition's.
  jest.useFakeTimers({ now: clock.now() });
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

const shell = (
  compositionOpening: Opening<Composition> = opened(composition),
  minimums: Parameters<typeof switchedTo>[1] = {},
) =>
  testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(editionInEffect, minimums),
    composition: compositionOpening,
  });

/** The app on the home route, with the Feed route the Dashboard opens. */
async function openApp(over = shell()) {
  await renderApp(
    {
      index: HomeScreen,
      feed: FeedScreen,
      'search/[entryId]': EntryFromSearchScreen,
      'word/[entryId]': PreviousWordScreen,
      'correction-type/[type]': CorrectionTypeScreen,
      'curated-collection/[collectionId]': CuratedCollectionScreen,
      categories: CategoriesScreen,
      'category/[categoryId]': CategoryScreen,
      'correction-categories': CorrectionCategoriesScreen,
      'correction-category/[categoryId]': CorrectionCategoryScreen,
      'saved/collections/[collectionId]': () => null,
    },
    { shell: over },
  );
  await settle();
}

/** Lays the Feed's pager out, which it needs to show its pages. */
async function layOutFeed() {
  await fireEvent(screen.getByTestId('feed'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
  });
  await settle();
}

describe('the home', () => {
  it('shows the Dashboard with the Word of the Day hero unrevealed', async () => {
    await open();
    await openApp();

    expect(screen.getByTestId('dashboard')).toBeTruthy();
    expect(screen.queryByTestId('feed')).toBeNull();
    expect(screen.getByText(editionStrings.dashboard.reveal)).toBeTruthy();
    expect(screen.queryByText('Значення слова сумирний.')).toBeNull();
  });

  it('dates its header by the Feed\u2019s day, as the Feed header does', async () => {
    await open();
    // The device's clock a day on from the composition's: the header follows the Feed.
    jest.setSystemTime(new Date('2026-10-29T09:00:00Z'));
    await openApp();

    expect(screen.getByText('ср, 28 жовтня')).toBeTruthy();
    expect(screen.queryByText('чт, 29 жовтня')).toBeNull();
  });
});

describe('the Word of the Day hero', () => {
  it('«Розкрити» reveals the Word in place and makes it Seen', async () => {
    await open();
    await openApp();

    await settle(() => fireEvent.press(screen.getByText(editionStrings.dashboard.reveal)));

    expect(screen.getByTestId('dashboard')).toBeTruthy();
    expect(screen.getByText('Значення слова сумирний.')).toBeTruthy();
    expect(screen.queryByText(editionStrings.dashboard.reveal)).toBeNull();
    expect(composition.history.list.map(({ entryId }) => entryId)).toContain('w_sumyrnyi');
  });

  it('«Розкрити» tapped while the composition reopens reveals the Word in the one that opens', async () => {
    await open();
    let finish: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let opens = 0;
    const opening = openOnce(
      async () => {
        opens += 1;
        if (opens === 1) return composition;
        // A reopen, as after a sync or a Patch at launch: it reads the Word of the Day unseen, and is still opening.
        const reopened = await openOver();
        await held;
        return reopened;
      },
      {
        onError(error) {
          throw error;
        },
        close: (old) => void old.close(),
      },
    );
    await opening.opened();
    await openApp(shell(opening));
    const reopened = opening.reopen();
    await settle();

    await settle(() => fireEvent.press(screen.getByText(editionStrings.dashboard.reveal)));
    finish();
    await settle(() => reopened);

    expect(screen.getByText('Значення слова сумирний.')).toBeTruthy();
    expect(screen.queryByText(editionStrings.dashboard.reveal)).toBeNull();
  });

  it('«До картки →», once revealed, opens the Feed on the Word of the Day card', async () => {
    await open();
    await openApp();

    expect(screen.queryByText(editionStrings.dashboard.toCard)).toBeNull();
    await settle(() => fireEvent.press(screen.getByText(editionStrings.dashboard.reveal)));
    await settle(() => fireEvent.press(screen.getByText(editionStrings.dashboard.toCard)));
    await layOutFeed();

    await waitFor(() => {
      expect(composition.feed.cards[composition.feed.position]?.entryId).toBe('w_sumyrnyi');
    });
  });
});

describe('the sheet «Повернути серію?»', () => {
  // Three Active Days in a row, then yesterday missed.
  const activeDays = ['2026-10-24', '2026-10-25', '2026-10-26'];

  afterEach(() => {
    setSplashPlaying(false);
  });

  it('opens over the Dashboard and brings the Streak back', async () => {
    await open({ activeDays });
    await openApp();

    await settle(() => fireEvent.press(screen.getByTestId('streak-return-accept')));

    expect(composition.progress.state.streak).toBe(3);
    expect(screen.queryByTestId('streak-return')).toBeNull();
  });

  it('waits for the launch splash to go, and its one showing with it', async () => {
    setSplashPlaying(true);
    await open({ activeDays });
    await openApp();
    expect(screen.queryByTestId('streak-return')).toBeNull();
    expect(composition.streakReturn.offer).toBeDefined();

    await settle(() => {
      setSplashPlaying(false);
    });
    expect(screen.getByTestId('streak-return')).toBeTruthy();
    expect(composition.streakReturn.offer).toBeUndefined();
  });

  it('shows once: closed on the Dashboard, it does not open again over the Feed', async () => {
    await open({ activeDays });
    await openApp();
    await settle(() => fireEvent.press(screen.getByTestId('streak-return-new')));
    await settle(() => fireEvent.press(screen.getByText(editionStrings.dashboard.reveal)));
    await settle(() => fireEvent.press(screen.getByText(editionStrings.dashboard.toCard)));
    await layOutFeed();

    expect(screen.getByTestId('feed')).toBeTruthy();
    expect(screen.queryByTestId('streak-return')).toBeNull();
  });
});

describe('the sheet «Є нова версія!»', () => {
  const texts = editionStrings.forceUpdate;
  /** The app on a build below the soft minimum. */
  const openOld = () => openApp(shell(undefined, { ios: { soft: '1.1.0' } }));

  beforeEach(() => {
    // Never asked on this device.
    deviceAppStore.set('forceUpdate.askedAt', '');
  });

  afterEach(() => {
    setSplashPlaying(false);
    jest.restoreAllMocks();
  });

  it('opens the store and closes', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await open();
    await openOld();

    expect(screen.getByText(texts.sheet.text)).toBeTruthy();
    await settle(() => fireEvent.press(screen.getByTestId('force-update-store')));
    await settle(); // The sheet slides away.

    expect(openURL).toHaveBeenCalledWith(storeAddress('ios'));
    expect(screen.queryByTestId('force-update-sheet')).toBeNull();
  });

  it('closes from «Пізніше» and stays quiet on the next launch', async () => {
    await open();
    await openOld();
    await settle(() => fireEvent.press(screen.getByText(texts.sheet.later)));
    await settle(); // The sheet slides away.
    expect(screen.queryByTestId('force-update-sheet')).toBeNull();

    await screen.unmount();
    await openOld();
    expect(screen.getByTestId('dashboard')).toBeTruthy();
    expect(screen.queryByTestId('force-update-sheet')).toBeNull();
  });

  it('stays away on a build at the minimum', async () => {
    await open();
    await openApp(shell(undefined, { ios: { soft: '1.0.0' } }));

    expect(screen.queryByTestId('force-update-sheet')).toBeNull();
  });

  it('waits for the launch splash to go', async () => {
    setSplashPlaying(true);
    await open();
    await openOld();
    expect(screen.queryByTestId('force-update-sheet')).toBeNull();

    await settle(() => {
      setSplashPlaying(false);
    });
    expect(screen.getByTestId('force-update-sheet')).toBeTruthy();
  });

  it('lets the Streak return go first', async () => {
    await open({ activeDays: ['2026-10-24', '2026-10-25', '2026-10-26'] });
    await openOld();
    expect(screen.getByTestId('streak-return')).toBeTruthy();
    expect(screen.queryByTestId('force-update-sheet')).toBeNull();

    await settle(() => fireEvent.press(screen.getByTestId('streak-return-new')));
    await settle(); // The sheet slides away.
    expect(screen.queryByTestId('streak-return')).toBeNull();
    expect(screen.getByTestId('force-update-sheet')).toBeTruthy();
  });
});

describe('the Mood check-in', () => {
  it('a Mood tile chooses today’s Mood, turns chosen and says its reply in a toast', async () => {
    await open();
    await openApp();

    expect(screen.getByText(editionStrings.dashboard.mood.question)).toBeTruthy();
    expect(screen.getByText(editionStrings.dashboard.mood.note)).toBeTruthy();
    await settle(() => fireEvent.press(screen.getByTestId('dashboard-mood-energetic')));

    expect(composition.mood.today).toMatchObject({ state: 'chosen', mood: { id: 'energetic' } });
    expect(
      screen.getByText('Бадьоро? Тоді слова сьогодні рідкісніші, а Виправлень більше.'),
    ).toBeTruthy();
    expect(
      screen.getByTestId('dashboard-mood-energetic').props['accessibilityState'],
    ).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId('dashboard-mood-joyful').props['accessibilityState']).toMatchObject({
      selected: false,
    });
  });

  it('another tile changes today’s Mood', async () => {
    await open();
    await openApp();

    await settle(() => fireEvent.press(screen.getByTestId('dashboard-mood-energetic')));
    await settle(() => fireEvent.press(screen.getByTestId('dashboard-mood-joyful')));

    expect(composition.mood.today).toMatchObject({ state: 'chosen', mood: { id: 'joyful' } });
    expect(screen.getByText('Радісно? Ловімо слово, яким можна поділитися з другом.')).toBeTruthy();
    expect(
      screen.getByTestId('dashboard-mood-energetic').props['accessibilityState'],
    ).toMatchObject({
      selected: false,
    });
  });

  it('a line under the tiles says what the Mood changed in the Feed, and a second tap unpicks it', async () => {
    await open();
    await openApp();

    await settle(() => fireEvent.press(screen.getByTestId('dashboard-mood-calm')));

    expect(screen.getByText('Слова простіші, порад більше, Виправлень менше.')).toBeTruthy();

    await settle(() => fireEvent.press(screen.getByTestId('dashboard-mood-calm')));

    expect(composition.mood.today).toEqual({ state: 'asking' });
    expect(screen.queryByTestId('dashboard-mood-effect')).toBeNull();
    expect(screen.getByTestId('dashboard-mood-calm').props['accessibilityState']).toMatchObject({
      selected: false,
    });
  });
});

describe('«Попередні слова»', () => {
  it('lists yesterday’s Word, and a tap opens its Entry without making it Seen', async () => {
    await open();
    await openApp();

    expect(screen.getByText(editionStrings.dashboard.previousWords.title)).toBeTruthy();
    const row = screen.getByTestId('dashboard-previous-word-2026-10-27');
    expect(within(row).getByText('27.10')).toBeTruthy();
    expect(within(row).getByText('Значення слова лагідний.')).toBeTruthy();
    await settle(() => fireEvent.press(row));

    expect(screen.getByText('Значення слова лагідний.')).toBeTruthy();
    expect(composition.history.list).toEqual([]);
  });

  it('is absent with `previousWords` off', async () => {
    await open({ previousWords: false });
    await openApp();

    expect(screen.getByTestId('dashboard-hero')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-previous-words')).toBeNull();
  });
});

describe('the Correction Types rail', () => {
  it('the title counts the tiles, a tile names its type and opens the type\u2019s screen', async () => {
    await open();
    await openApp();

    const { correctionTypes: words } = editionStrings.dashboard;
    const title = screen.getByTestId('dashboard-correction-types-title');
    expect(within(title).getByText(words.title)).toBeTruthy();
    expect(within(title).getByText('1')).toBeTruthy();
    expect(
      within(screen.getByTestId('dashboard-correction-type-surzhyk')).getByText(
        words.tiles.surzhyk,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Розібрано/)).toBeNull();
    await settle(() => fireEvent.press(screen.getByTestId('dashboard-correction-type-surzhyk')));

    expect(screen.getByTestId('correction-type')).toBeTruthy();
    expect(screen.getByText(words.tiles.surzhyk)).toBeTruthy();
    expect(screen.getByText('шоби')).toBeTruthy();
    expect(screen.getByText('типу')).toBeTruthy();
  });

  it('its header opens the grid of the rail\u2019s types alone, with no Categories under them (owner 15.11)', async () => {
    await open();
    await openApp();

    const { dashboard } = editionStrings;
    const header = screen.getByRole('button', { name: `${dashboard.correctionTypes.title}, 1` });
    await settle(() => fireEvent.press(header));

    expect(
      screen.getByRole('header', { name: `${dashboard.correctionTypes.title}, 1` }),
    ).toBeTruthy();
    expect(screen.getByTestId('correction-types-surzhyk-name')).toHaveTextContent(
      dashboard.correctionTypes.tiles.surzhyk,
    );
    expect(screen.queryByRole('header', { name: `${dashboard.categories.title}, 1` })).toBeNull();
    expect(screen.queryByTestId('correction-categories-everyday')).toBeNull();
  });

  it('a type\u2019s tile in the grid its header opens opens the type\u2019s screen', async () => {
    await open();
    await openApp();

    const { correctionTypes: words } = editionStrings.dashboard;
    await settle(() => fireEvent.press(screen.getByRole('button', { name: `${words.title}, 1` })));
    screenSettled();
    await settle(() => fireEvent.press(screen.getByTestId('correction-types-surzhyk')));

    expect(screen.getByTestId('correction-type')).toBeTruthy();
    expect(screen.getByText('шоби')).toBeTruthy();
  });

  it('with `correctionTypeGrid` off its header opens k2 alone, titled «Виправлення»', async () => {
    await open({ correctionTypeGrid: false });
    await openApp();

    const { correctionTypes: words, correctionCategories } = editionStrings.dashboard;
    await settle(() => fireEvent.press(screen.getByRole('button', { name: `${words.title}, 1` })));

    expect(screen.queryByTestId('correction-types')).toBeNull();
    expect(screen.getByRole('header', { name: `${correctionCategories.title}, 1` })).toBeTruthy();
    expect(screen.getByTestId('correction-categories-everyday-name')).toHaveTextContent('Щоденне');
  });

  it('its header is a plain title with `correctionCategoryScreens` off', async () => {
    await open({ correctionCategoryScreens: false });
    await openApp();

    const title = screen.getByTestId('dashboard-correction-types-title');
    expect(within(title).getByText(editionStrings.dashboard.correctionTypes.title)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Виправлення/ })).toBeNull();
  });

  it('«Відповідь» shows the standard form and the explanation, and counts it «розібрано»', async () => {
    await open();
    await openApp();

    await settle(() => fireEvent.press(screen.getByTestId('dashboard-correction-type-surzhyk')));
    expect(screen.queryByText('щоб')).toBeNull();
    expect(screen.getByTestId('correction-type-hero-progress')).toHaveTextContent(
      'Розібрано 0 з 2',
    );
    await settle(() => fireEvent.press(screen.getByTestId('correction-type-reveal-c_shoby')));

    expect(screen.getByTestId('correction-type-hero-progress')).toHaveTextContent(
      'Розібрано 1 з 2',
    );

    expect(screen.getByText('щоб')).toBeTruthy();
    expect(screen.getByText(/аби/)).toBeTruthy();
    expect(screen.getByText('Пояснення до шоби.')).toBeTruthy();
    expect(screen.queryByTestId('correction-type-reveal-c_shoby')).toBeNull();
    expect(screen.getByTestId('correction-type-reveal-c_tipa')).toBeTruthy();
    expect(composition.correctionTypes.tiles).toEqual([
      { type: 'surzhyk', total: 2, workedThrough: 1 },
    ]);
  });
});

describe('the Categories rail', () => {
  it('reads «Категорії» with their number, a tile with a Category’s name and no count', async () => {
    await open();
    await openApp();

    const title = screen.getByTestId('dashboard-categories-title');
    expect(within(title).getByText('Категорії')).toBeTruthy();
    expect(within(title).getByText('1')).toBeTruthy();
    expect(screen.getByLabelText('Категорії, 1')).toBeTruthy();
    const tile = screen.getByTestId('dashboard-category-emotions-character');
    expect(within(tile).getByText('Емоції')).toBeTruthy();
    expect(within(tile).queryByText('1')).toBeNull();
  });

  it('is absent with `categoryScreens` off, the other blocks as today', async () => {
    await open({ categoryScreens: false });
    await openApp();

    expect(screen.queryByTestId('dashboard-categories')).toBeNull();
    expect(screen.queryByText('Категорії')).toBeNull();
    expect(screen.getByTestId('dashboard-curated-collections-title')).toBeTruthy();
  });

  it('its header opens k1, the grid of every Category, and a tile there opens the Category', async () => {
    await open();
    await openApp();

    await settle(() => fireEvent.press(screen.getByTestId('dashboard-categories-title')));

    expect(screen.getByRole('header', { name: 'Категорії, 1' })).toBeTruthy();
    expect(screen.getByTestId('categories-emotions-character-name')).toHaveTextContent('Емоції');

    // The Stack's transition end settles the opener in the app.
    screenSettled();
    await settle(() => fireEvent.press(screen.getByTestId('categories-emotions-character')));

    expect(screen.getByTestId('category')).toHaveTextContent(/Емоції/);
    expect(screen.getByText('Емоції.')).toBeTruthy();
  });

  it('a tile on the rail opens its Category’s screen', async () => {
    await open();
    await openApp();

    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-category-emotions-character')),
    );

    expect(screen.getByTestId('category')).toHaveTextContent(/Емоції/);
  });
});

describe('the Curated Collections rail', () => {
  it('reads «SLOVO пропонує» with the count of collections, a tile with its name, and a tap opens it', async () => {
    await open();
    await openApp();

    const title = screen.getByTestId('dashboard-curated-collections-title');
    expect(within(title).getByText('SLOVO пропонує')).toBeTruthy();
    expect(within(title).getByText('1')).toBeTruthy();
    const tile = screen.getByTestId('dashboard-curated-collection-cc_lahidni');
    expect(within(tile).getByText('Лагідні слова')).toBeTruthy();

    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );

    expect(composition.curatedCollections.rail.map(({ state }) => state)).toEqual(['opened']);
  });

  it('shows a tile\u2019s count of Entries and «Нова» till a tap opens it', async () => {
    await open();
    await openApp();

    const tile = screen.getByTestId('dashboard-curated-collection-cc_lahidni');
    expect(within(tile).getByText('2 слова')).toBeTruthy();
    expect(screen.getByTestId('dashboard-curated-collection-cc_lahidni-mark')).toHaveTextContent(
      'Нова',
    );

    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );

    expect(screen.queryByTestId('dashboard-curated-collection-cc_lahidni-mark')).toBeNull();
  });

  it('a card opens the collection\u2019s screen: its name, description, «Знаю X з N» and Entries', async () => {
    await open();
    await openApp();

    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );

    expect(screen.getByTestId('curated-collection')).toBeTruthy();
    expect(screen.getByText('ДОБІРКА · 2 слова')).toBeTruthy();
    expect(screen.getByText('Лагідні слова')).toBeTruthy();
    expect(screen.getByText('Слова, що звучать мʼяко.')).toBeTruthy();
    expect(screen.getByText('Знаю 0 з 2')).toBeTruthy();
    expect(screen.getByTestId('curated-collection-entry-w_lahidnyi')).toBeTruthy();
    expect(screen.getByTestId('curated-collection-entry-w_tykhyi')).toBeTruthy();
    expect(
      screen.getByRole('togglebutton', { name: 'ДОДАТИ СОБІ' }).props['accessibilityState'],
    ).toMatchObject({ checked: false });
  });

  it('a Known mark counts at once and shows on its row', async () => {
    await open();
    await openApp();
    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );

    await settle(() => composition.knowledge.tap('w_tykhyi', 'known'));

    expect(screen.getByText('Знаю 1 з 2')).toBeTruthy();
    const { knownStamp: known } = editionStrings.dashboard.category;
    expect(
      within(screen.getByTestId('curated-collection-entry-w_tykhyi')).getByText(known),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('curated-collection-entry-w_lahidnyi')).queryByText(known),
    ).toBeNull();
  });

  it('shows the error with a retry when its read fails, and the retry reads it again', async () => {
    await open();
    await openApp();
    jest
      .spyOn(composition.curatedCollections, 'screen')
      .mockRejectedValueOnce(new Error('The pack is busy'));
    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );

    const error = screen.getByTestId('curated-collection-error');
    expect(within(error).getByText(editionStrings.loadFailed.title)).toBeTruthy();

    await settle(() => fireEvent.press(within(error).getByText(editionStrings.loadFailed.retry)));
    expect(screen.queryByTestId('curated-collection-error')).toBeNull();
    expect(screen.getByTestId('curated-collection-entry-w_tykhyi')).toBeTruthy();
  });

  it('a tap on a row opens its Entry without making it Seen', async () => {
    await open();
    await openApp();
    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );

    await settle(() => fireEvent.press(screen.getByTestId('curated-collection-entry-w_tykhyi')));

    expect(screen.getByText('Значення слова тихий.')).toBeTruthy();
    expect(composition.history.list).toEqual([]);
  });

  it('«ДОДАТИ СОБІ» copies it into the Collections and turns to «У КОЛЕКЦІЯХ» with the tick', async () => {
    await open();
    await openApp();
    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );

    await settle(() => fireEvent.press(screen.getByRole('togglebutton', { name: 'ДОДАТИ СОБІ' })));

    expect(screen.queryByText('ДОДАТИ СОБІ')).toBeNull();
    expect(screen.getByRole('button', { name: 'У КОЛЕКЦІЯХ' })).toBeTruthy();
    expect(screen.queryByRole('togglebutton')).toBeNull();
    expect(screen.getByTestId('curated-collection-add-icon')).toBeTruthy();
    expect(composition.curatedCollections.rail.map((card) => card.added)).toEqual([true]);
    expect(screen.getByText('Добірка «Лагідні слова» тепер у твоїх Колекціях.')).toBeTruthy();
    expect(screen.getByTestId('curated-collection-add').props['accessibilityHint']).toBe(
      'Торкнися, щоб відкрити копію в Колекціях.',
    );
  });

  it('«У КОЛЕКЦІЯХ» opens the copy in the Collections and makes no second one', async () => {
    await open();
    await openApp();
    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );
    await settle(() => fireEvent.press(screen.getByTestId('curated-collection-add')));

    // The opening of the collection's screen has settled.
    screenSettled();
    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'У КОЛЕКЦІЯХ' })));

    const [copy, ...more] = composition.collections.list;
    expect(more).toEqual([]);
    expect(screen).toHavePathname(`/saved/collections/${copy?.id ?? '-'}`);
  });

  it('shows the added mark on the card once copied', async () => {
    await open();
    await openApp();
    await settle(() =>
      fireEvent.press(screen.getByTestId('dashboard-curated-collection-cc_lahidni')),
    );

    await settle(() => fireEvent.press(screen.getByTestId('curated-collection-add')));
    await settle(() => fireEvent.press(screen.getByTestId('curated-collection-back')));

    expect(screen.getByTestId('dashboard-curated-collection-cc_lahidni-mark')).toHaveTextContent(
      editionStrings.dashboard.curatedCollection.added,
    );
  });

  it('is absent with `curatedCollections` off', async () => {
    await open({ curatedCollections: false });
    await openApp();

    expect(screen.getByTestId('dashboard-hero')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-curated-collections')).toBeNull();
  });
});
