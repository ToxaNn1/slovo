import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition } from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { renderApp as renderInApp } from '../shell/test-app';
import { act, screen } from 'expo-router/testing-library';
import { sendLink } from '../shell/test-render';
import { Text } from 'react-native';

import CollectionScreen from '../app/saved/collections/[collectionId]';
import EntryLayout from '../app/entry/_layout';
import EntryFromLinkScreen from '../app/entry/[entryId]';
import { activeEditionFiles, edition, editionStrings } from '../edition/edition';
import { createOutsideLinks } from '../entries/entry-link';
import { createSpotlightIndex, type SpotlightItem } from './spotlight-index';
import { screenSettled } from '../use-open-screen';
import { opened, switchedTo, testShell } from '../shell/test-support';

const { config } = activeEditionFiles;

/** The UA Edition as its config file gives it, every Feature Switch as it ships. */
const shippedEdition = loadEdition(config);

const clock = { now: () => new Date('2026-10-28T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

/** The user state the settings and the composition keep, opened afresh for each test. */
let userState: Awaited<ReturnType<typeof seedUserState>>;

/** The composition the screens read, opened afresh for each test. */
let composition: Composition;

/** A Word of the Edition's first Category. */
function word(id: string, lemma: string): Word {
  return {
    kind: 'word',
    id,
    lemma,
    stress: [0],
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

beforeEach(async () => {
  jest.useFakeTimers();
  userState = await seedUserState({}, { clock });
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'emotions-character', displayName: 'Емоції', description: 'Емоції.', tone: 'loud' },
      ],
      words: [word('w_sumyrnyi', 'сумирний')],
    }),
    edition: shippedEdition,
    userState,
    clock,
    random: systemRandom,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  screenSettled();
});

/** Runs what a link starts, and lets the navigators and the composition finish it. */
async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.runAllTimersAsync();
  });
}

/**
 * The app on the Feed, with its Entry and Collection routes and the outside
 * links of `+native-intent`. `tap` opens a Spotlight result as the Swift
 * module does: the link of its route, the Edition's scheme + the route.
 */
async function renderApp() {
  // The settings and the screens open over this test's user state and composition.
  const shell = testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(shippedEdition),
    composition: opened(composition),
  });
  const app = await renderInApp(
    {
      index: () => <Text>Feed</Text>,
      'entry/_layout': EntryLayout,
      'entry/[entryId]': EntryFromLinkScreen,
      'saved/collections/[collectionId]/index': CollectionScreen,
    },
    {
      shell,
      nativeIntent: {
        redirectSystemPath: createOutsideLinks({
          domain: 'slovo.example',
          editionId: edition.id,
          widgetLinkKey: () => Promise.resolve(undefined),
          appIntents: { on: () => Promise.resolve(true), landOnWordOfTheDay: () => undefined },
          // With no Widget Snapshot no link is the widget's.
          widgetEntries: { replaceOpenEntry: () => Promise.resolve(true), open: () => undefined },
        }),
      },
    },
  );
  await settle();
  return {
    pathname: () => app.getPathname(),
    tap: (route: string) =>
      settle(() => {
        sendLink(`slovo-uk://${route}`);
      }),
  };
}

/** The Spotlight Snapshot the shell hands the iPhone search now. */
const snapshot = () =>
  composition.spotlight.snapshot({
    notificationBody: editionStrings.notificationBody,
    spotlight: editionStrings.spotlight,
  });

describe('a tap on a Spotlight result', () => {
  it('on an Entry opens its Entry screen as a plain link: not Seen, in no History', async () => {
    await composition.favorites.add('w_sumyrnyi');
    const [result] = (await snapshot()).entries;
    const app = await renderApp();

    await app.tap(result?.route ?? '');

    expect(app.pathname()).toBe('/entry/w_sumyrnyi');
    expect(screen.getByText('Значення слова сумирний.')).toBeTruthy();
    expect(composition.history.list).toEqual([]);
  });

  it('on an Entry, by the route the index gives it with the active Edition, opens its Entry screen as a plain link', async () => {
    await composition.favorites.add('w_sumyrnyi');
    const indexed: SpotlightItem[] = [];
    await createSpotlightIndex(
      {
        replaceIndex: (items) => {
          indexed.push(...items);
          return Promise.resolve();
        },
      },
      edition.id,
    ).replace(await snapshot());
    const [item] = indexed;
    expect(item?.route).toBe('entry/w_sumyrnyi?edition=uk');
    const app = await renderApp();

    await app.tap(item?.route ?? '');

    expect(app.pathname()).toBe('/entry/w_sumyrnyi');
    expect(screen.getByText('Значення слова сумирний.')).toBeTruthy();
    expect(composition.history.list).toEqual([]);
  });

  it('on a Collection opens that Collection', async () => {
    await composition.collections.create('Тихі слова', 'w_sumyrnyi');
    const [result] = (await snapshot()).collections;
    const app = await renderApp();

    await app.tap(result?.route ?? '');

    expect(app.pathname()).toBe(`/saved/collections/${result?.id ?? ''}`);
    expect(screen.getByText('Тихі слова')).toBeTruthy();
  });

  it('on an Entry the Language Pack no longer has opens the app’s start', async () => {
    const app = await renderApp();

    // An index written before a pack update that took the Entry out.
    await app.tap('entry/w_vyluchenyi');

    expect(app.pathname()).toBe('/');
    expect(screen.getByText('Feed')).toBeTruthy();
  });
});
