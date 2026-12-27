import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Correction, Word } from '@slovo/contracts';
import { openComposition, type Composition } from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { renderApp } from '../shell/test-app';
import { router, Slot } from 'expo-router';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { State } from 'react-native-gesture-handler';
import { Text } from 'react-native';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import EntryLayout from '../app/entry/_layout';
import EntryFromLinkScreen from '../app/entry/[entryId]';
import SavedLayout from '../app/saved/_layout';
import CollectionEntryScreen from '../app/saved/collections/[collectionId]/[entryId]';
import FavoriteEntryScreen from '../app/saved/favorites/[entryId]';
import HistoryEntryScreen from '../app/saved/history/[entryId]';
import LearningEntryScreen from '../app/saved/learning/[entryId]';
import WordOfTheDayEntryScreen from '../app/saved/words-of-the-day/[entryId]';
import SearchLayout from '../app/search/_layout';
import EntryFromSearchScreen from '../app/search/[entryId]';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import {
  opened,
  recordedAnalytics,
  switchedTo,
  testShell,
  type RecordedAnalytics,
  analyticsInto,
} from '../shell/test-support';
import { openOnce, type Opening } from '../opening';
import { screenSettled } from '../use-open-screen';
import { NotificationTaps } from './notification-taps';
import { createLinkRelay } from './widget-entry-links';

// The Entry card's corner has its own tests; here they are stand-ins to find on the screen.
jest.mock('./entry-actions', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { entrySwipe, useEntryMarks } =
    jest.requireActual<typeof import('./entry-actions')>('./entry-actions');
  return {
    useEntrySlots: (card: { entryId: string }, askedToShare?: { readonly asked: boolean }) => {
      const marks = useEntryMarks(card.entryId);
      const [sharing] = useState(askedToShare?.asked === true);
      return {
        corner: <View testID={sharing ? 'entry-corner-sharing' : 'entry-corner'} />,
        swipe: entrySwipe(marks),
      };
    },
  };
});

/** The UA Edition as its config file gives it, every Feature Switch as it ships. */
const shippedEdition = loadEdition(activeEditionFiles.config);

/** The Edition in effect: as it ships. */
const editionInEffect = (): typeof shippedEdition => shippedEdition;

/** A Word of the Edition's first Category, with its Word History when `history` is given. */
function word(id: string, lemma: string, history?: string): Word {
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
    ...(history === undefined ? {} : { history }),
  };
}

/** A Correction of the Edition's first Correction Category. */
function correction(id: string, nonStandardForm: string): Correction {
  return {
    kind: 'correction',
    id,
    nonStandardForm,
    correctionType: 'surzhyk',
    standardEquivalents: ['чемний'],
    explanation: `Чому не «${nonStandardForm}».`,
    examplePair: { nonStandard: `Кажуть ${nonStandardForm}.`, standard: 'Кажи чемний.' },
    categoryId: 'everyday',
    sources: [{ title: 'Словник' }],
    literaryUses: [],
    retired: false,
  };
}

/** The Analytics port the composition sends to, afresh for each test. */
let analytics: RecordedAnalytics;
let composition: Composition;

beforeEach(async () => {
  jest.useFakeTimers();
  analytics = recordedAnalytics();
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'emotions-character', displayName: 'Емоції', description: 'Емоції.', tone: 'loud' },
      ],
      correctionCategories: [
        { id: 'everyday', displayName: 'Щоденне', description: 'Як кажуть щодня.', tone: 'loud' },
      ],
      words: [
        {
          ...word('w_sumyrnyi', 'сумирний', 'Колись означало лише «покірний».'),
          synonyms: ['лагідний'],
        },
        word('w_lahidnyi', 'лагідний'),
        { ...word('w_chemnyi', 'чемний'), correctionIds: ['c_vezhlyvyi'] },
      ],
      corrections: [correction('c_vezhlyvyi', 'вежливий')],
    }),
    edition: shippedEdition,
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-28T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: { next: () => 0 },
    analytics: analyticsInto(analytics.port),
  });
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

async function settle() {
  await act(async () => {
    await jest.runAllTimersAsync();
  });
}

/** The Entry screen of `entryId`, as a link opens it over the composition, or as `url` opens it. */
async function renderEntry(
  entryId: string,
  url = `/entry/${entryId}`,
  opening: Opening<Composition> = opened(composition),
) {
  const shell = testShell({
    composition: opening,
    remoteSwitches: switchedTo(editionInEffect()),
  });
  const widgetLinks = createLinkRelay();
  const app = await renderApp(
    {
      _layout: () => (
        <>
          <NotificationTaps onTap={() => () => undefined} onWidgetLink={widgetLinks.listen} />
          <Slot />
        </>
      ),
      feed: () => <Text>The Feed's cards</Text>,
      'entry/_layout': EntryLayout,
      'entry/[entryId]': EntryFromLinkScreen,
      'search/_layout': SearchLayout,
      'search/[entryId]': EntryFromSearchScreen,
      'saved/_layout': SavedLayout,
      'saved/history/[entryId]': HistoryEntryScreen,
      'saved/favorites/[entryId]': FavoriteEntryScreen,
      'saved/learning/[entryId]': LearningEntryScreen,
      'saved/words-of-the-day/[entryId]': WordOfTheDayEntryScreen,
      'saved/collections/[collectionId]/[entryId]': CollectionEntryScreen,
    },
    { shell, initialUrl: url },
  );
  await settle();
  return {
    pathname: () => app.getPathname(),
    /** Opens a link of the widget while the app runs. */
    openFromWidget: async (link: string) => {
      await act(() => {
        widgetLinks.open(link);
      });
      await settle();
    },
  };
}

/** The back tile of the Entry screen on top of the stack. */
function backOnTop() {
  const top = screen.getAllByTestId('entry-screen-back').at(-1);
  if (top === undefined) throw new Error('No Entry screen is open');
  return top;
}

/** The Word History events the port got. */
const historyOpened = () => analytics.events.filter(({ event }) => event === 'wordHistoryOpened');

/** Draws `testID` at this height, `y` from the top of what holds it. */
async function layout(testID: string, height: number, y = 0) {
  await fireEvent(screen.getByTestId(testID), 'layout', {
    nativeEvent: { layout: { x: 0, y, width: 358, height } },
  });
}

/** Draws «Суть» so it fits its room, with the Word History in it: the reader sees it. */
async function showHistory() {
  await layout('word-tab-panel', 400);
  await layout('word-tab-content', 300);
  await layout('word-history', 60, 100);
  await settle();
}

describe('the Entry screen and the Word History', () => {
  it('tells Analytics the Word History opened once, with the Entry, when the reader sees it (owner, 20.11)', async () => {
    await renderEntry('w_sumyrnyi');
    // Drawn on «Суть», the tab the card opens on, but not seen until it is laid out in its room.
    expect(screen.getByTestId('word-history')).toBeOnTheScreen();
    expect(historyOpened()).toEqual([]);

    await showHistory();

    expect(historyOpened()).toEqual([
      {
        event: 'wordHistoryOpened',
        properties: { entryKind: 'word', rarity: 3, categoryId: 'emotions-character' },
      },
    ]);
  });

  it('tells Analytics once per Entry, however often the reader sees it again', async () => {
    await renderEntry('w_sumyrnyi');
    await showHistory();
    // Another tab, then «Суть» again, seen again.
    await fireEvent.press(screen.getByTestId('word-tab-source'));
    await settle();
    await fireEvent.press(screen.getByTestId('word-tab-essence'));
    await settle();
    await showHistory();

    expect(historyOpened()).toHaveLength(1);
  });

  it('tells Analytics nothing of a Word without a Word History', async () => {
    await renderEntry('w_lahidnyi');

    expect(screen.getByTestId('word-card')).toBeOnTheScreen();
    expect(screen.queryByTestId('word-history')).not.toBeOnTheScreen();
    expect(historyOpened()).toEqual([]);
  });
});

/** The scroll views that hold `element`, from the nearest out. */
function scrollsAround(element: ReturnType<typeof screen.getByTestId>) {
  const found: string[] = [];
  for (let at = element.parent; at !== null; at = at.parent)
    if (at.type === 'RCTScrollView') found.push(String(at.props['testID']));
  return found;
}

describe('a tab too long for the Entry screen', () => {
  it('is clamped under «Детальніше», which opens it whole in a scroll inside the card, and nothing around the card scrolls', async () => {
    // The long Word History is on «Суть», the tab the card opens on.
    await renderEntry('w_sumyrnyi');
    await settle();
    await fireEvent(screen.getByTestId('word-tab-panel'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 10 } },
    });
    for (let size = 0; size < 4 && screen.queryByTestId('word-tab-more') === null; size++) {
      await fireEvent(screen.getByTestId('word-tab-content'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 900 } },
      });
      await settle();
    }

    expect(
      within(screen.getByTestId('entry-frame')).getByTestId('word-tab-more'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('word-tab-more'));
    await settle();

    expect(screen.queryByTestId('word-tab-more')).not.toBeOnTheScreen();
    expect(
      within(screen.getByTestId('word-tab-scroll')).getByTestId('word-history'),
    ).toBeOnTheScreen();
    expect(scrollsAround(screen.getByTestId('word-tab-panel'))).toEqual([]);
  });
});

describe('the Entry screen of a kind other than a Word (owner 15.11)', () => {
  it('sets a Correction in the red panel as a Word: its struck form and the kind under it, its tabs on the ground with no card frame', async () => {
    await renderEntry('c_vezhlyvyi');

    const panel = screen.getByTestId('entry-panel');
    expect(within(panel).getByTestId('correction-non-standard')).toBeOnTheScreen();
    expect(within(panel).getByTestId('entry-panel-kind')).toHaveTextContent('Виправлення');
    expect(screen.queryByTestId('correction-card')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('correction-kicker')).not.toBeOnTheScreen();
    expect(
      within(screen.getByTestId('entry-body')).getByTestId('correction-tab-panel'),
    ).toBeOnTheScreen();
  });

  it('keeps a Correction’s corner at the panel’s top right', async () => {
    await renderEntry('c_vezhlyvyi');

    expect(within(screen.getByTestId('entry-panel')).getByTestId('entry-corner')).toBeOnTheScreen();
  });
});

describe('the Entry screen and the side swipes', () => {
  it('marks the Word Known on a swipe right, with its stamp', async () => {
    await renderEntry('w_sumyrnyi');

    await act(async () => {
      fireGestureHandler(getByGestureTestId('entry-card-side-swipe'), [
        { state: State.BEGAN, translationX: 0 },
        { state: State.ACTIVE, translationX: 8 },
        { state: State.ACTIVE, translationX: 200 },
        { state: State.END, translationX: 200 },
      ]);
      await Promise.resolve();
    });
    await settle();

    expect(composition.knowledge.state.shown.get('w_sumyrnyi')).toBe('known');
    expect(screen.getByTestId('swipe-stamp')).toBeOnTheScreen();
    expect(screen.getByTestId('undo-toast')).toBeOnTheScreen();
  });

  it('keeps the Word’s corner at the panel’s top right', async () => {
    await renderEntry('w_sumyrnyi');

    expect(within(screen.getByTestId('entry-panel')).getByTestId('entry-corner')).toBeOnTheScreen();
  });
});

describe('an Entry opened from Saved and the side swipes (owner 15.11)', () => {
  const savedStacks = [
    '/saved/history',
    '/saved/favorites',
    '/saved/learning',
    '/saved/words-of-the-day',
    '/saved/collections/none',
  ];

  it.each(savedStacks)('has no side swipes at %s, its corner kept', async (route) => {
    await renderEntry('w_sumyrnyi', `${route}/w_sumyrnyi`);

    expect(screen.getByTestId('word-card')).toBeOnTheScreen();
    expect(screen.queryByTestId('swipe-card')).not.toBeOnTheScreen();
    expect(within(screen.getByTestId('entry-panel')).getByTestId('entry-corner')).toBeOnTheScreen();
  });

  it('keeps the side swipes of an Entry a link opens', async () => {
    await renderEntry('w_sumyrnyi');

    expect(screen.getByTestId('swipe-card')).toBeOnTheScreen();
  });
});

/** The tabs on the Entry screen, by their names, with whether each is selected. */
function tabsOnScreen() {
  const selected = screen.queryAllByRole('tab', { selected: true });
  return screen.queryAllByRole('tab').map((tab) => ({
    name: String(tab.props['accessibilityLabel']),
    selected: selected.includes(tab),
  }));
}

describe('the tabs of an Entry card on the Entry screen', () => {
  it('shows a Word with its tabs, «Суть» selected with the Definition', async () => {
    await renderEntry('w_sumyrnyi');

    expect(tabsOnScreen()[0]).toEqual({ name: 'Суть', selected: true });
    // No etymology, so no «Історія».
    expect(tabsOnScreen().map(({ name }) => name)).toEqual(['Суть', 'Звʼязки', 'Джерело']);
    expect(screen.getByTestId('word-definition')).toBeOnTheScreen();
  });

  it("ends a Word's tabs with «Джерело», which names its sources", async () => {
    await renderEntry('w_sumyrnyi');

    expect(tabsOnScreen().at(-1)).toEqual({ name: 'Джерело', selected: false });

    await fireEvent.press(screen.getByTestId('word-tab-source'));

    expect(screen.getByTestId('word-source-0')).toBeOnTheScreen();
  });

  it('shows a Correction with «Як краще», «Чому», «Приклади» and «Джерело», «Як краще» selected', async () => {
    await renderEntry('c_vezhlyvyi');

    expect(tabsOnScreen()).toEqual([
      { name: 'Як краще', selected: true },
      { name: 'Чому', selected: false },
      { name: 'Приклади', selected: false },
      { name: 'Джерело', selected: false },
    ]);
    expect(screen.getByTestId('correction-tab-panel')).toBeOnTheScreen();
  });

  it('stands the tab bar at the foot of the screen (owner 08.11)', async () => {
    await renderEntry('w_sumyrnyi');

    // Under the tab bar only the home indicator's room, none here; the swipe's 40-point
    // stamp room runs past the screen's foot, so the bar stands as with no swipe (#2257).
    expect(screen.getByTestId('word-card')).toHaveStyle({ paddingBottom: 0 });
    expect(screen.getByTestId('entry-frame')).toHaveStyle({ flex: 1, paddingBottom: 0 });
    expect(screen.getByTestId('entry-frame')).toHaveStyle({ marginBottom: -40 });
  });
});

describe('an Entry opened from History', () => {
  it('shows the error with a retry when its read fails, and the retry reads it again', async () => {
    jest.spyOn(composition, 'entryCard').mockRejectedValueOnce(new Error('The pack is busy'));

    await renderEntry('w_sumyrnyi', '/saved/history/w_sumyrnyi');

    const error = screen.getByTestId('entry-error');
    expect(within(error).getByText(editionStrings.loadFailed.title)).toBeOnTheScreen();
    expect(screen.getByTestId('entry-back')).toHaveTextContent(editionStrings.history.title);
    expect(screen.queryByTestId('word-card')).not.toBeOnTheScreen();

    await act(async () => {
      await fireEvent.press(within(error).getByText(editionStrings.loadFailed.retry));
      await jest.runAllTimersAsync();
    });

    expect(screen.queryByTestId('entry-error')).not.toBeOnTheScreen();
    expect(screen.getByTestId('word-card')).toHaveTextContent(/сумирний/);
  });
});

describe('the Entry screen of each stack', () => {
  const stacks: readonly (readonly [string, string])[] = [
    ['/entry', editionStrings.tabs.home],
    ['/search', editionStrings.search.title],
    ['/saved/history', editionStrings.history.title],
    ['/saved/favorites', editionStrings.favorites.title],
    ['/saved/learning', editionStrings.learning.title],
    ['/saved/words-of-the-day', editionStrings.wordOfTheDayArchive.title],
    ['/saved/collections/none', editionStrings.collections.title],
  ];

  it.each(stacks)(
    'at %s names its Back, opens a linked Correction on the same stack and goes back to the Word',
    async (route, back) => {
      const app = await renderEntry('w_chemnyi', `${route}/w_chemnyi`);
      expect(backOnTop()).toHaveProp('accessibilityLabel', back);

      await act(async () => {
        await fireEvent.press(screen.getByTestId('word-often-said-c_vezhlyvyi'));
        await jest.runAllTimersAsync();
      });

      expect(app.pathname()).toBe(`${route}/c_vezhlyvyi`);
      // The Word's lemma with its stress mark.
      expect(backOnTop()).toHaveProp('accessibilityLabel', 'че\u0301мний');

      await act(async () => {
        await fireEvent.press(backOnTop());
        await jest.runAllTimersAsync();
      });

      expect(app.pathname()).toBe(`${route}/w_chemnyi`);
      expect(backOnTop()).toHaveProp('accessibilityLabel', back);
    },
  );

  it('goes nowhere while the tabs keep it in hiding without its id, and draws the Entry it gets (26.12)', async () => {
    const app = await renderEntry('w_chemnyi');
    await act(async () => {
      router.push('/entry/c_vezhlyvyi');
      await jest.runAllTimersAsync();
    });
    await act(async () => {
      router.setParams({ entryId: undefined });
      await jest.runAllTimersAsync();
    });
    expect(app.pathname()).not.toBe('/entry/w_chemnyi');

    await act(async () => {
      router.setParams({ entryId: 'c_vezhlyvyi' });
      await jest.runAllTimersAsync();
    });
    expect(app.pathname()).toBe('/entry/c_vezhlyvyi');
  });

  it('opened by a link at launch, with nothing under it, goes to the Feed on «Стрічка» (QA 10.12)', async () => {
    const app = await renderEntry('w_chemnyi');
    expect(backOnTop()).toHaveProp('accessibilityLabel', editionStrings.tabs.home);

    await act(async () => {
      await fireEvent.press(backOnTop());
      await jest.runAllTimersAsync();
    });

    expect(app.pathname()).toBe('/feed');
    expect(screen.getByText("The Feed's cards")).toBeOnTheScreen();
  });

  it('opens the Word of a Synonym over the Word, whose name its way back takes (owner 27.12)', async () => {
    const app = await renderEntry('w_sumyrnyi', '/saved/history/w_sumyrnyi');
    await fireEvent.press(screen.getByTestId('word-tab-links'));

    await act(async () => {
      await fireEvent.press(screen.getByTestId('word-synonyms-лагідний'));
      await jest.runAllTimersAsync();
    });

    expect(app.pathname()).toBe('/saved/history/w_lahidnyi');
    expect(backOnTop()).toHaveProp('accessibilityLabel', 'су\u0301мирний');
  });

  it('opens a linked Correction once its card is read, and draws it with no read of its own (27.11 pass)', async () => {
    const app = await renderEntry('w_chemnyi', '/saved/history/w_chemnyi');
    const plain = composition.entryCard.bind(composition);
    const read = jest.spyOn(composition, 'entryCard');
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    read.mockImplementationOnce(async (entryId) => {
      await held;
      return plain(entryId);
    });

    await act(async () => {
      await fireEvent.press(screen.getByTestId('word-often-said-c_vezhlyvyi'));
      await jest.runAllTimersAsync();
    });
    // The card is still being read: the screen waits to open.
    expect(app.pathname()).toBe('/saved/history/w_chemnyi');

    await act(async () => {
      release?.();
      await jest.runAllTimersAsync();
    });

    expect(app.pathname()).toBe('/saved/history/c_vezhlyvyi');
    expect(backOnTop()).toHaveProp('accessibilityLabel', 'че\u0301мний');
    expect(read.mock.calls).toEqual([['c_vezhlyvyi']]);
  });

  it('names the Back of a Collection’s Entry after the Collection', async () => {
    const created = await composition.collections.create('Ввічливі', 'w_chemnyi');
    if (!created.ok) throw new Error(`The Collection was refused: ${created.reason}`);

    await renderEntry('w_chemnyi', `/saved/collections/${created.collection.id}/w_chemnyi`);

    expect(backOnTop()).toHaveProp('accessibilityLabel', 'Ввічливі');
  });
});

describe("the widget's share button", () => {
  const link = '/entry/w_sumyrnyi?from=widget&share=1';

  it('opens the share sheet again for the Entry already open', async () => {
    const app = await renderEntry('w_sumyrnyi', link);
    expect(screen.getByTestId('entry-corner-sharing')).toBeOnTheScreen();

    await app.openFromWidget('/entry/w_sumyrnyi?from=widget');
    expect(screen.queryByTestId('entry-corner-sharing')).toBeNull();

    await app.openFromWidget(link);
    expect(screen.getByTestId('entry-corner-sharing')).toBeOnTheScreen();
  });

  it('keeps the card in view while a composition opened again reads it, so nothing it reads aloud is cut', async () => {
    let opens = 0;
    const opening = openOnce(
      () => {
        opens += 1;
        return Promise.resolve(
          opens === 1
            ? { ...composition }
            : {
                ...composition,
                widget: {
                  ...composition.widget,
                  opened: () => new Promise<never>(() => undefined),
                },
              },
        );
      },
      {
        onError: (error) => {
          throw error;
        },
      },
    );
    await renderEntry('w_sumyrnyi', '/entry/w_sumyrnyi?from=widget', opening);
    expect(screen.getByTestId('entry-corner')).toBeOnTheScreen();

    await act(async () => {
      await opening.reopen();
      await jest.runAllTimersAsync();
    });

    expect(opens).toBe(2);
    expect(screen.getByTestId('entry-corner')).toBeOnTheScreen();
  });

  it('keeps the share sheet open over a composition opened again, as on a return to the foreground', async () => {
    const opening = openOnce(() => Promise.resolve({ ...composition }), {
      onError: (error) => {
        throw error;
      },
    });
    await renderEntry('w_sumyrnyi', link, opening);
    expect(screen.getByTestId('entry-corner-sharing')).toBeOnTheScreen();

    await act(async () => {
      await opening.reopen();
      await jest.runAllTimersAsync();
    });

    expect(screen.getByTestId('entry-corner-sharing')).toBeOnTheScreen();
  });
});
