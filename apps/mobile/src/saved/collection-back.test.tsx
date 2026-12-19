import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition } from '@slovo/core';
import {
  createFakeBackend,
  createMemoryContentPort,
  seedUserState,
  loadEdition,
} from '@slovo/core/testing';
import { router, Tabs } from 'expo-router';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import CollectionLinkScreen from '../app/c/[linkId]';
import CuratedCollectionScreen from '../app/(home)/curated-collection/[collectionId]';
import SavedLayout, { unstable_settings as savedSettings } from '../app/saved/_layout';
import CollectionScreen from '../app/saved/collections/[collectionId]';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

const { config } = activeEditionFiles;

/** The composition the screens read, opened afresh for each test. */
let composition: Composition;

const { collections: strings } = editionStrings;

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
      words: [word('w_one', 'тихий'), word('w_two', 'лагідний')],
      curatedCollections: [
        {
          id: 'cc_tykhi',
          name: 'Тихі слова',
          description: 'Слова, що звучать тихо.',
          publishedOn: '2026-10-20',
          retired: false,
          entryIds: ['w_one', 'w_two'],
        },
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

/** The app's tabs, with the Saved tab's stack and the recipient sheet, on `url`. */
async function openApp(url: string) {
  const app = await renderApp(
    {
      _layout: () => (
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="c/[linkId]" />
          <Tabs.Screen name="curated-collection/[collectionId]" />
          <Tabs.Screen name="saved" />
          <Tabs.Screen name="saved/collections/index" />
          <Tabs.Screen name="saved/collections/[collectionId]/index" />
        </Tabs>
      ),
      index: () => <Text>Feed</Text>,
      'c/[linkId]': CollectionLinkScreen,
      'curated-collection/[collectionId]': CuratedCollectionScreen,
      'saved/_layout': { default: SavedLayout, unstable_settings: savedSettings },
      'saved/index': () => <Text>Saved</Text>,
      'saved/collections/index': () => <Text>Collections</Text>,
      'saved/collections/[collectionId]/index': CollectionScreen,
    },
    {
      shell: testShell({
        composition: opened(composition),
        remoteSwitches: switchedTo(edition),
      }),
      initialUrl: url,
    },
  );
  await settle();
  return { pathname: () => app.getPathname() };
}

/** Presses the Collection screen's «Назад». */
const pressBack = () =>
  settle(() => fireEvent.press(screen.getByRole('button', { name: 'Назад' })));

describe('«Назад» on a Collection', () => {
  it('opens Collections from the copy «Додати собі» made of a Collection Link', async () => {
    const made = await api.backend.collectionLinks.create({
      edition: edition.id,
      name: 'Осінь',
      entryIds: ['w_one', 'w_two'],
    });
    const app = await openApp(`/c/${made.id}`);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: strings.link.add })));
    const [copy] = composition.collections.list;
    expect(app.pathname()).toBe(`/saved/collections/${copy?.id ?? ''}`);

    await pressBack();

    expect(app.pathname()).toBe('/saved/collections');
    expect(screen.getByText('Collections')).toBeOnTheScreen();
  });

  it('opens the copy of a Curated Collection inside the Saved tab, over Saved, from «У КОЛЕКЦІЯХ»', async () => {
    const app = await openApp('/curated-collection/cc_tykhi');
    await settle(() => fireEvent.press(screen.getByTestId('curated-collection-add')));
    screenSettled();

    await settle(() => fireEvent.press(screen.getByTestId('curated-collection-add')));
    const [copy] = composition.collections.list;
    expect(app.pathname()).toBe(`/saved/collections/${copy?.id ?? '-'}`);
    await pressBack();

    // Saved, the Saved tab's first screen, which the tab bar shows over; not the Curated Collection.
    expect(app.pathname()).toBe('/saved');
    expect(screen.getByText('Saved')).toBeOnTheScreen();
  });

  it('goes back to Collections it was opened from', async () => {
    const created = await composition.collections.create('Осінь', 'w_one');
    if (!created.ok) throw new Error(`The Collection was refused: ${created.reason}`);
    const app = await openApp('/saved/collections');

    await settle(() => {
      router.push(`/saved/collections/${created.collection.id}`);
    });
    expect(screen.getByText('Осінь')).toBeOnTheScreen();
    await pressBack();

    expect(app.pathname()).toBe('/saved/collections');
    expect(screen.getByText('Collections')).toBeOnTheScreen();
  });

  it('goes back to the Collections it was opened from, with no second one, from a Collection deleted elsewhere', async () => {
    const created = await composition.collections.create('Осінь', 'w_one');
    if (!created.ok) throw new Error(`The Collection was refused: ${created.reason}`);
    const app = await openApp('/saved/collections');
    await settle(() => {
      router.push(`/saved/collections/${created.collection.id}`);
    });
    await settle(() => composition.collections.delete(created.collection.id));
    expect(screen.getByTestId('collection-gone')).toBeOnTheScreen();

    await settle(() => fireEvent.press(screen.getByRole('button', { name: editionStrings.back })));

    expect(app.pathname()).toBe('/saved/collections');
    expect(screen.getByText('Collections')).toBeOnTheScreen();
    // The Collections the Collection was opened from, not a second copy over them: Saved is next.
    await settle(() => {
      router.back();
    });
    expect(app.pathname()).toBe('/saved');
  });
});
