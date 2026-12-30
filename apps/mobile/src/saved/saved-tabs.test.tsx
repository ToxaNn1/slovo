import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition, type FeatureSwitch } from '@slovo/core';
import {
  createFakeBackend,
  createMemoryContentPort,
  seedUserState,
  loadEdition,
} from '@slovo/core/testing';
import { router, Tabs } from 'expo-router';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Platform, Text } from 'react-native';

import SavedLayout from '../app/saved/_layout';
import SavedScreen from '../app/saved/index';
import SavedOwnWordScreen from '../app/saved/own-words/[ownWordId]';
import { activeEditionFiles } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

const { config } = activeEditionFiles;

/** The composition the screens read, opened afresh for each test. */
let composition: Composition;

/** A Word with its Lemma and nothing else the screens read. */
const word = (id: string, lemma: string): Word => ({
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
  categoryId: 'nature',
  rarity: 3,
  sources: [{ title: 'Словник' }],
  correctionIds: [],
  outOfGame: false,
  retired: false,
});

const api = createFakeBackend();

beforeEach(async () => {
  jest.useFakeTimers();
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
      words: [
        word('w_one', 'тихий'),
        word('w_two', 'лагідний'),
        word('w_three', 'рясний'),
        word('w_four', 'стрімкий'),
        word('w_five', 'погідний'),
      ],
    }),
    edition: loadEdition(config),
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-29T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
    backend: api.backend,
  });
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

/** Runs an action, and lets the navigators and the composition finish it. */
async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.runAllTimersAsync();
  });
}

/** The app's tabs with the Saved tab's stack, on `url`, with the Feature Switches `off` off and `on` on in effect. */
async function openApp(
  url: string,
  off: readonly FeatureSwitch[] = [],
  on: readonly FeatureSwitch[] = [],
) {
  const inEffect: typeof edition = {
    ...edition,
    isFeatureEnabled: (feature) =>
      on.includes(feature) || (!off.includes(feature) && edition.isFeatureEnabled(feature)),
  };
  const app = await renderApp(
    {
      _layout: () => (
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="search/index" />
          <Tabs.Screen name="saved" />
        </Tabs>
      ),
      index: () => <Text>Feed</Text>,
      'search/index': () => <Text>Search</Text>,
      'saved/_layout': SavedLayout,
      'saved/index': SavedScreen,
      'saved/own-words/[ownWordId]': SavedOwnWordScreen,
    },
    {
      shell: testShell({
        composition: opened(composition),
        remoteSwitches: switchedTo(inEffect),
      }),
      initialUrl: url,
    },
  );
  await settle();
  return { pathname: () => app.getPathname() };
}

describe('the Saved tab', () => {
  it('shows the list of the tab tapped in place', async () => {
    const app = await openApp('/saved');

    await settle(() => fireEvent.press(screen.getByTestId('saved-history')));

    expect(app.pathname()).toBe('/saved');
    expect(screen.getByTestId('saved-history')).toBeSelected();
    expect(screen.getByTestId('history-empty')).toBeOnTheScreen();
    expect(screen.queryByTestId('favorites')).not.toBeOnTheScreen();
  });

  it('keeps the row of tabs, and where it was scrolled to, when a tab is tapped', async () => {
    await openApp('/saved');
    const row = screen.getByTestId('saved-row');

    await settle(() => fireEvent.press(screen.getByTestId('saved-collections')));

    expect(screen.getByTestId('collections-empty')).toBeOnTheScreen();
    // The same row, never drawn afresh at its start.
    expect(screen.getByTestId('saved-row')).toBe(row);
  });

  it('has «Грати» over Favorites and History once they hold enough to play', async () => {
    const played = ['w_one', 'w_two', 'w_three', 'w_four', 'w_five'];
    for (const id of played.slice(0, 4)) await composition.favorites.toggle(id);
    await openApp('/saved?list=favorites');
    expect(screen.queryByTestId('list-play-button')).toBeNull();

    await settle(() => composition.favorites.toggle('w_five'));
    expect(screen.getByTestId('list-play-button')).toBeOnTheScreen();

    await settle(() => fireEvent.press(screen.getByTestId('saved-history')));
    expect(screen.queryByTestId('list-play-button')).toBeNull();

    await settle(async () => {
      for (const id of played) await composition.openedFromNotification(id);
    });
    expect(screen.getByTestId('list-play-button')).toBeOnTheScreen();
  });

  it('has «Грати» of the tab shown alone, before the Game Modes of either list are read', async () => {
    jest.spyOn(composition.game, 'listModes').mockReturnValue(new Promise(() => undefined));
    for (const id of ['w_one', 'w_two', 'w_three', 'w_four', 'w_five'])
      await composition.favorites.toggle(id);
    await openApp('/saved?list=favorites');
    expect(screen.getByTestId('list-play-button')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('saved-history'));
    expect(screen.getByTestId('history-empty')).toBeOnTheScreen();
    expect(screen.queryByTestId('list-play-button')).toBeNull();

    await fireEvent.press(screen.getByTestId('saved-favorites'));
    expect(screen.getByTestId('list-play-button')).toBeOnTheScreen();
  });

  it('opens on the list its `list` parameter names', async () => {
    await openApp('/saved?list=collections');

    expect(screen.getByTestId('saved-collections')).toBeSelected();
    expect(screen.getByTestId('collections-empty')).toBeOnTheScreen();
  });

  it('shows the list a link names after a tab was tapped', async () => {
    await openApp('/saved');
    await settle(() => fireEvent.press(screen.getByTestId('saved-history')));

    await settle(() => {
      router.setParams({ list: 'collections' });
    });

    expect(screen.getByTestId('saved-collections')).toBeSelected();
    expect(screen.getByTestId('collections-empty')).toBeOnTheScreen();
  });

  it('opens Search from its search field', async () => {
    const app = await openApp('/saved');

    await settle(() => fireEvent.press(screen.getByTestId('saved-search')));

    expect(app.pathname()).toBe('/search');
  });

  it('has no search field while Search is off', async () => {
    await openApp('/saved', ['search']);

    expect(screen.getByTestId('saved')).toBeTruthy();
    expect(screen.queryByTestId('saved-search')).toBeNull();
  });

  it('keeps a word the reader writes in «Мої слова», opens it, and brings it back from a delete', async () => {
    const app = await openApp('/saved?list=own-words');
    expect(screen.getByTestId('own-words-empty')).toBeOnTheScreen();

    await settle(() => fireEvent.press(screen.getByTestId('own-words-add')));
    await settle(() => fireEvent.changeText(screen.getByTestId('own-word-text'), 'накастлик'));
    await settle(() => fireEvent.changeText(screen.getByTestId('own-word-meaning'), 'Тумбочка.'));
    await settle(() => fireEvent.press(screen.getByTestId('own-word-save')));
    const [word] = composition.ownWords.list;
    expect(word).toMatchObject({ text: 'накастлик', meaning: 'Тумбочка.' });

    const id = word?.ownWordId ?? '';
    await settle(() => fireEvent.press(screen.getByTestId(`own-word-row-${id}`)));
    expect(app.pathname()).toBe(`/saved/own-words/${id}`);
    await settle(() => fireEvent.press(screen.getByTestId('own-word-corner-more')));
    await settle(() => fireEvent.press(screen.getByTestId('own-word-delete')));
    // The menu slides away first, then what it chose happens.
    await settle();
    expect(composition.ownWords.list).toEqual([]);
    await settle(() => fireEvent.press(screen.getByTestId('own-word-undo')));
    expect(composition.ownWords.get(id)).toMatchObject({ text: 'накастлик' });
  });

  it('changes an Own Word from «⋯» and files it in a Collection with the bookmark', async () => {
    await composition.ownWords.add({
      text: 'накастлик',
      meaning: 'Тумбочка.',
      partOfSpeech: 'noun',
    });
    const created = await composition.collections.create('Бабусині');
    const id = composition.ownWords.list[0]?.ownWordId ?? '';
    await openApp(`/saved/own-words/${id}`);

    await settle(() => fireEvent.press(screen.getByTestId('own-word-corner-more')));
    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Змінити' })));
    await settle();
    expect(screen.getByTestId('own-word-meaning')).toHaveDisplayValue('Тумбочка.');
    await settle(() => fireEvent.changeText(screen.getByTestId('own-word-meaning'), 'Шафка.'));
    await settle(() => fireEvent.press(screen.getByTestId('own-word-save')));
    expect(screen.getByTestId('own-word-definition')).toHaveTextContent('Шафка.');

    await settle(() => fireEvent.press(screen.getByTestId('own-word-to-collection')));
    await settle(() => fireEvent.press(screen.getByText('Бабусині')));
    const collectionId = created.ok ? created.collection.id : '';
    expect(composition.collections.has(collectionId, id)).toBe(true);
  });

  it('offers no «Віджет» under «Де показувати» on Android, which has no widget', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await openApp('/saved?list=own-words', [], ['gamePairs']);
      await settle(() =>
        composition.ownWords.add({ text: 'накастлик', meaning: 'Тумбочка.', partOfSpeech: 'noun' }),
      );
      await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Де показувати' })));

      expect(screen.getByRole('switch', { name: 'Сповіщення' })).toBeOnTheScreen();
      expect(screen.queryByRole('switch', { name: 'Віджет' })).toBeNull();
    } finally {
      platform.restore();
    }
  });

  it('lets the reader choose under «Де показувати» where Own Words are shown, each place off at first', async () => {
    await openApp('/saved?list=own-words', [], ['gamePairs']);
    expect(screen.queryByTestId('own-words-places')).toBeNull();
    await settle(() =>
      composition.ownWords.add({ text: 'накастлик', meaning: 'Тумбочка.', partOfSpeech: 'noun' }),
    );

    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Де показувати' })));
    const place = (name: string) => screen.getByRole('switch', { name });
    for (const name of ['Стрічка', 'Ігри', 'Віджет', 'Сповіщення'])
      expect(place(name)).not.toBeChecked();
    const nowhere = 'Твої слова поки ніде не зʼявляться.';
    expect(screen.getByText(nowhere)).toBeOnTheScreen();
    const pictured = () => screen.queryAllByText('Накастлик', { includeHiddenElements: true });
    expect(pictured()).toEqual([]);

    await settle(() => fireEvent.press(place('Сповіщення')));
    expect(place('Сповіщення')).toBeChecked();
    expect(place('Стрічка')).not.toBeChecked();
    expect(screen.queryByText(nowhere)).toBeNull();
    expect(pictured()).not.toEqual([]);
    expect(composition.ownWords.shownIn('notifications')).toHaveLength(1);
    expect(composition.ownWords.shownIn('feed')).toEqual([]);

    await settle(() => fireEvent.press(place('Сповіщення')));
    expect(place('Сповіщення')).not.toBeChecked();
    expect(composition.ownWords.shownIn('notifications')).toEqual([]);
  });

  it('offers no «Ігри» under «Де показувати» while «Пари», the one Game that asks Own Words, is off', async () => {
    await openApp('/saved?list=own-words', ['gamePairs']);
    await settle(() =>
      composition.ownWords.add({ text: 'накастлик', meaning: 'Тумбочка.', partOfSpeech: 'noun' }),
    );

    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Де показувати' })));

    expect(screen.getAllByRole('switch').map((place) => String(place.props['testID']))).toEqual([
      'own-words-place-feed',
      'own-words-place-widget',
      'own-words-place-notifications',
    ]);
  });

  it('puts «Мої слова» first in Collections, with no menu, and opens the tab from it each time', async () => {
    await openApp('/saved?list=collections');
    expect(screen.getByTestId('collections-empty')).toBeOnTheScreen();

    await settle(() =>
      composition.ownWords.add({ text: 'накастлик', meaning: 'Тумбочка.', partOfSpeech: 'noun' }),
    );
    expect(screen.queryByTestId('collections-empty')).toBeNull();
    expect(screen.getByTestId('collections-add')).toBeOnTheScreen();
    const card = () => screen.getByRole('button', { name: 'Мої слова, 1 слово: накастлик' });
    await settle(() => fireEvent(card(), 'longPress'));
    expect(screen.queryByTestId('collections-menu-rename')).toBeNull();
    expect(card()).toHaveProp('accessibilityActions', []);

    for (let time = 0; time < 2; time += 1) {
      await settle(() => fireEvent.press(card()));
      expect(screen.getByTestId('saved-own-words')).toBeSelected();
      expect(screen.getByTestId('own-words')).toBeOnTheScreen();
      await settle(() => fireEvent.press(screen.getByTestId('saved-collections')));
    }
  });

  it('keeps the ticked Favorites ticked until «До колекції» has slid away', async () => {
    await openApp('/saved?list=favorites');
    await settle(() => composition.favorites.add('w_one'));
    // «Готово» stands under the covers, so the reader has a Collection.
    await settle(() => composition.collections.create('Мої'));
    await settle(() => fireEvent.press(screen.getByTestId('favorites-tools-select')));
    await settle(() => fireEvent.press(screen.getByTestId('entry-row-w_one-open')));
    await settle(() => fireEvent.press(screen.getByTestId('favorites-to-collection')));
    expect(screen.getByTestId('collection-sheet')).toBeOnTheScreen();

    await act(() => fireEvent.press(screen.getByTestId('collection-done')));
    expect(screen.getByTestId('collection-sheet')).toBeOnTheScreen();
    expect(screen.getByTestId('favorites-selection')).toBeOnTheScreen();

    await settle();
    expect(screen.queryByTestId('collection-sheet')).toBeNull();
    expect(screen.queryByTestId('favorites-selection')).toBeNull();
  });

  it('says a word the reader has not is gone', async () => {
    await openApp('/saved/own-words/own-none');
    expect(screen.getByTestId('own-word-gone')).toBeOnTheScreen();
  });

  it('has no «Мої слова» while Own Words are off', async () => {
    await openApp('/saved', ['ownWords']);
    expect(screen.queryByTestId('saved-own-words')).toBeNull();
  });
});
