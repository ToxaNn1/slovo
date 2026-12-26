import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fill, pluralCount, type Idiom, type Word } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition } from '@slovo/core';
import {
  createFakeBackend,
  createMemoryContentPort,
  seedUserState,
  loadEdition,
} from '@slovo/core/testing';
import { Tabs } from 'expo-router';
import { renderApp } from '../shell/test-app';
import { layOutSheets } from '../shell/test-render';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import * as Clipboard from 'expo-clipboard';
import { Share, Text } from 'react-native';

import CollectionScreen from '../app/saved/collections/[collectionId]';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

const { config } = activeEditionFiles;
const { collections: strings } = editionStrings;
const menuLabel = fill(strings.screen.moreLabel, { name: 'Осінь' });
const count = pluralCount(edition.locale);

/** The composition the screen reads, opened afresh for each test. */
let composition: Composition;
/** The backend the composition asks for Collection Links. */
let api: ReturnType<typeof createFakeBackend>;
/** Whether «Скопіювати посилання» is on in effect, as a remote switch leaves it. */
let linkCopyOn: boolean;

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(() => Promise.resolve(true)),
}));

/** A Word with its Lemma and nothing else the screen reads. */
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

const idiom: Idiom = {
  kind: 'idiom',
  id: 'i_idle',
  expression: 'бити байдики',
  idiomType: 'idiom',
  primaryDefinition: 'Ледарювати.',
  extraDefinitions: [],
  examples: [],
  sources: [{ title: 'Словник' }],
  outOfGame: false,
  retired: false,
};

beforeEach(async () => {
  jest.useFakeTimers();
  linkCopyOn = true;
  api = createFakeBackend();
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
      words: [word('w_one', 'тихий'), word('w_two', 'лагідний')],
      idioms: [idiom],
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
    // The sheets slide by the clock: a second is longer than any of them.
    await jest.advanceTimersByTimeAsync(1_000);
  });
}

/** A Collection named «Осінь» holding `entryIds`, the first added first. */
async function collectionOf(entryIds: readonly string[]): Promise<string> {
  const created = await composition.collections.create('Осінь');
  if (!created.ok) throw new Error(`The Collection was refused: ${created.reason}`);
  for (const entryId of entryIds) await composition.collections.add(created.collection.id, entryId);
  return created.collection.id;
}

/** The Saved tab's Collection screen of `collectionId`, with link copying as a test leaves it. */
async function renderCollection(collectionId: string, query = '') {
  const editionInEffect: typeof edition = {
    ...edition,
    isFeatureEnabled: (feature) =>
      feature === 'collectionLinkCopy' ? linkCopyOn : edition.isFeatureEnabled(feature),
  };
  const app = await renderApp(
    {
      _layout: () => (
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="saved/collections/index" />
          <Tabs.Screen name="saved/collections/[collectionId]/index" />
          <Tabs.Screen name="saved/collections/[collectionId]/[entryId]" />
        </Tabs>
      ),
      index: () => <Text>Feed</Text>,
      'saved/collections/index': () => <Text>Collections</Text>,
      'saved/collections/[collectionId]/index': CollectionScreen,
      'saved/collections/[collectionId]/[entryId]': () => <Text>Entry</Text>,
    },
    {
      shell: testShell({
        composition: opened(composition),
        remoteSwitches: switchedTo(editionInEffect),
      }),
      initialUrl: `/saved/collections/${collectionId}${query}`,
    },
  );
  await settle();
  return { pathname: () => app.getPathname() };
}

const wordCount = (amount: number) => count(strings.screen.wordCount, amount);

describe('a Collection in the board style', () => {
  it('reads its name and «N слів» over its Entries as rows, each with its meaning', async () => {
    const id = await collectionOf(['w_one', 'i_idle']);
    await renderCollection(id);

    expect(screen.getByRole('header', { name: 'Осінь' })).toBeOnTheScreen();
    expect(screen.getByTestId('collection-count')).toHaveTextContent(wordCount(2));
    expect(screen.getByTestId('collection-row-w_one-open')).toHaveTextContent(/тихий/);
    expect(screen.getByTestId('collection-row-i_idle-open')).toHaveTextContent(/Ледарювати\./);
    expect(screen.queryByTestId('collection-hero-kicker')).not.toBeOnTheScreen();
  });

  it('opens an Entry from its row', async () => {
    const id = await collectionOf(['w_one']);
    const app = await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByTestId('collection-row-w_one-open')));

    expect(app.pathname()).toBe(`/saved/collections/${id}/w_one`);
  });

  it('takes an Entry out of the Collection on a swipe, with an undo that puts it back', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() =>
      fireEvent(screen.getByTestId('collection-row-w_one-open'), 'accessibilityAction', {
        nativeEvent: { actionName: 'remove' },
      }),
    );
    await settle();

    expect(composition.collections.entries(id)).toHaveLength(0);
    expect(screen.getByText(strings.toasts.removed)).toBeOnTheScreen();

    await settle(() => fireEvent.press(screen.getByRole('button', { name: strings.toasts.undo })));

    expect(composition.collections.entries(id)).toHaveLength(1);
  });

  it('shares the link from the foot of a Collection with Entries', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    expect(screen.getByRole('button', { name: strings.link.share })).toBeOnTheScreen();
  });

  it('opens the share sheet from the foot at once, with no link made', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByTestId('collection-share')));

    const sheet = screen.getByTestId('collection-share-sheet');
    expect(within(sheet).getByText(strings.shareSheet.snapshot)).toBeOnTheScreen();
    expect(api.calls).not.toContain('collectionLinks.create');
  });

  it('makes no link when the share sheet is cancelled', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByTestId('collection-share')));
    await settle(() =>
      fireEvent.press(screen.getByRole('button', { name: strings.shareSheet.cancel })),
    );

    // The sheet keeps what it showed until it has slid away.
    await settle();
    expect(screen.queryByText(strings.shareSheet.snapshot)).not.toBeOnTheScreen();
    expect(api.calls).not.toContain('collectionLinks.create');
  });

  it('keeps «Скопіювати посилання» busy while the link is asked for, and both actions take no tap', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);
    await settle(() => fireEvent.press(screen.getByTestId('collection-share')));
    const release = api.hold();

    await settle(() => fireEvent.press(screen.getByTestId('collection-share-sheet-copy')));

    expect(screen.getByTestId('collection-share-sheet-copy')).toBeBusy();
    expect(screen.getByTestId('collection-share-sheet-copy')).toBeDisabled();
    expect(screen.getByTestId('collection-share-sheet-share')).toBeDisabled();
    await settle(() => fireEvent.press(screen.getByTestId('collection-share-sheet-share')));

    await settle(release);

    expect(api.calls.filter((call) => call === 'collectionLinks.create')).toHaveLength(1);
    expect(screen.getByText(strings.toasts.copied)).toBeOnTheScreen();
  });

  it('makes one link on «Скопіювати посилання», copies it and closes the sheet', async () => {
    jest.mocked(Clipboard.setStringAsync).mockClear();
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByTestId('collection-share')));
    await settle(() =>
      fireEvent.press(screen.getByRole('button', { name: strings.shareSheet.copy })),
    );

    expect(api.calls.filter((call) => call === 'collectionLinks.create')).toHaveLength(1);
    expect(Clipboard.setStringAsync).toHaveBeenCalledTimes(1);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/.+\/uk\/c\/[A-Za-z0-9]+$/),
    );
    // The sheet keeps what it showed until it has slid away.
    await settle();
    expect(screen.queryByText(strings.shareSheet.snapshot)).not.toBeOnTheScreen();
    expect(screen.getByText(strings.toasts.copied)).toBeOnTheScreen();
  });

  it('copies nothing when the sheet is cancelled while the link is on its way', async () => {
    jest.mocked(Clipboard.setStringAsync).mockClear();
    const id = await collectionOf(['w_one']);
    await renderCollection(id);
    await settle(() => fireEvent.press(screen.getByTestId('collection-share')));
    const release = api.hold();

    await settle(() => fireEvent.press(screen.getByTestId('collection-share-sheet-copy')));
    await settle(() =>
      fireEvent.press(screen.getByRole('button', { name: strings.shareSheet.cancel })),
    );
    await settle(release);

    expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
    expect(screen.queryByText(strings.toasts.copied)).not.toBeOnTheScreen();
  });

  it('says why when the link is not made, and closes the sheet', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);
    api.failNext('too-many-requests');

    await settle(() => fireEvent.press(screen.getByTestId('collection-share')));
    await fireEvent.press(screen.getByTestId('collection-share-sheet-copy'));
    const message = await screen.findByTestId('undo-toast-message', {}, { timeout: 10_000 });

    expect(message).toHaveTextContent(strings.link.failed);
    // The sheet keeps what it showed until it has slid away.
    await settle();
    expect(screen.queryByText(strings.shareSheet.snapshot)).not.toBeOnTheScreen();
  });

  it('makes one link on «Поділитися» and opens the system Share once the sheet has slid away', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: strings.link.share })));
    await settle(() =>
      fireEvent.press(screen.getByRole('button', { name: strings.shareSheet.share })),
    );
    // The share sheet slides away first, then the system Share opens.
    await settle();

    expect(api.calls.filter((call) => call === 'collectionLinks.create')).toHaveLength(1);
    expect(share).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith({
      message: expect.stringContaining('Колекція «Осінь» у SLOVO: https://'),
    });
    share.mockRestore();
  });

  it('keeps the system Share alone on the share sheet while copying is off', async () => {
    linkCopyOn = false;
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: strings.link.share })));

    expect(screen.queryByRole('button', { name: strings.shareSheet.copy })).toBeNull();
    expect(screen.getByRole('button', { name: strings.shareSheet.share })).toBeOnTheScreen();
  });

  it('lists an Own Word, takes it out and back, and offers no link for it alone', async () => {
    const added = await composition.ownWords.add({
      text: 'накастлик',
      meaning: 'Тумбочка.',
      partOfSpeech: 'noun',
    });
    if (!added.ok) throw new Error(added.reason);
    const id = added.word.ownWordId;
    const collectionId = await collectionOf([id]);
    await renderCollection(collectionId);

    expect(screen.getByText('Тумбочка.')).toBeOnTheScreen();
    expect(screen.queryByTestId('collection-share')).toBeNull();
    await settle(() => fireEvent.press(screen.getByRole('button', { name: menuLabel })));
    expect(screen.getByTestId('collection-menu-rename')).toBeOnTheScreen();
    expect(screen.queryByTestId('collection-menu-share')).toBeNull();
    await settle(() =>
      fireEvent.press(screen.getByRole('button', { name: strings.screen.menu.cancel })),
    );

    await settle(() =>
      fireEvent(screen.getByTestId(`collection-row-${id}-open`), 'accessibilityAction', {
        nativeEvent: { actionName: 'remove' },
      }),
    );
    await settle();
    expect(composition.collections.items(collectionId)).toEqual([]);
    await settle(() => fireEvent.press(screen.getByRole('button', { name: strings.toasts.undo })));
    expect(composition.collections.items(collectionId)).toHaveLength(1);
  });

  it('says in the share sheet that Own Words stay out of the link, only when it holds one', async () => {
    const { notShared } = editionStrings.ownWords;
    const collectionId = await collectionOf(['w_one']);
    await renderCollection(collectionId);
    await settle(() => fireEvent.press(screen.getByTestId('collection-share')));
    expect(screen.queryByText(notShared)).toBeNull();

    await settle(async () => {
      const added = await composition.ownWords.add({
        text: 'накастлик',
        meaning: 'Тумбочка.',
        partOfSpeech: 'noun',
      });
      if (added.ok) await composition.collections.add(collectionId, added.word.ownWordId);
    });
    expect(screen.getByText(notShared)).toBeOnTheScreen();
  });

  it('opens the Collection menu under its name with share, rename and delete', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: menuLabel })));

    expect(within(screen.getByTestId('collection-menu')).getByText('Осінь')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: strings.screen.menu.rename })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: strings.link.share })).toHaveLength(2);
    expect(screen.getByRole('button', { name: strings.screen.menu.delete })).toBeOnTheScreen();
  });

  it('renames the Collection in the name sheet and says so once the sheet has slid away', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: menuLabel })));
    await layOutSheets();
    await settle(() => fireEvent.press(screen.getByTestId('collection-menu-rename')));
    // The menu slides away first, then what it chose opens.
    await settle();
    await layOutSheets();
    await settle(() => fireEvent.changeText(screen.getByDisplayValue('Осінь'), 'Зима'));
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: strings.nameSheet.save }));
      await jest.advanceTimersByTimeAsync(50);
    });
    // The sheet and its keyboard are still leaving: the toast waits.
    expect(screen.queryByText(strings.toasts.renamed)).not.toBeOnTheScreen();
    await settle();

    expect(screen.getByRole('header', { name: 'Зима' })).toBeOnTheScreen();
    expect(screen.getByText(strings.toasts.renamed)).toBeOnTheScreen();
  });

  it('says nothing when the name is kept as it is', async () => {
    const id = await collectionOf(['w_one']);
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: menuLabel })));
    await settle(() => fireEvent.press(screen.getByTestId('collection-menu-rename')));
    await settle();
    await settle(() => fireEvent.changeText(screen.getByDisplayValue('Осінь'), ' Осінь '));
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: strings.nameSheet.save }));
      await jest.advanceTimersByTimeAsync(50);
    });
    await settle();

    expect(screen.queryByDisplayValue(' Осінь ')).not.toBeOnTheScreen();
    expect(screen.queryByText(strings.toasts.renamed)).not.toBeOnTheScreen();
  });

  it('keeps the name sheet open with why a name is refused', async () => {
    const id = await collectionOf(['w_one']);
    await composition.collections.create('Зима');
    await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: menuLabel })));
    await settle(() => fireEvent.press(screen.getByTestId('collection-menu-rename')));
    await settle();
    await settle(() => fireEvent.changeText(screen.getByDisplayValue('Осінь'), 'зима'));
    await settle(() =>
      fireEvent.press(screen.getByRole('button', { name: strings.nameSheet.save })),
    );

    expect(screen.getByText(strings.sheet.refusal.duplicate)).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Осінь' })).toBeOnTheScreen();
  });

  it('deletes the Collection from its menu and goes back to Collections', async () => {
    const id = await collectionOf(['w_one']);
    const app = await renderCollection(id);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: menuLabel })));
    await settle(() => fireEvent.press(screen.getByTestId('collection-menu-delete')));
    // The menu slides away first, then what it chose opens.
    await settle();
    await settle(() =>
      fireEvent.press(screen.getByRole('button', { name: strings.screen.confirmDelete.confirm })),
    );

    expect(composition.collections.list).toHaveLength(0);
    expect(app.pathname()).toBe('/saved/collections');
  });

  it('says a Collection the reader has not is gone, with no «0 слів», and «Назад» opens Collections', async () => {
    const app = await renderCollection('c_unknown');

    expect(app.pathname()).toBe('/saved/collections/c_unknown');
    const gone = screen.getByTestId('collection-gone');
    expect(gone).toHaveTextContent(new RegExp(strings.entries.gone.title));
    expect(gone).toHaveTextContent(new RegExp(strings.entries.gone.message));
    expect(screen.queryByTestId('collection-count')).not.toBeOnTheScreen();

    await settle(() => fireEvent.press(screen.getByRole('button', { name: editionStrings.back })));

    expect(app.pathname()).toBe('/saved/collections');
    expect(screen.getByText('Collections')).toBeOnTheScreen();
  });

  it('says the Collection is gone once it is deleted elsewhere', async () => {
    const id = await collectionOf(['w_one']);
    const app = await renderCollection(id);

    await settle(() => composition.collections.delete(id));

    expect(app.pathname()).toBe(`/saved/collections/${id}`);
    expect(screen.getByTestId('collection-gone')).toBeOnTheScreen();
    expect(screen.queryByText('тихий')).not.toBeOnTheScreen();
  });

  it('draws the board, with no gone state, for the Collection just made before it is loaded', async () => {
    const id = 'c_on_its_way';
    await renderCollection(id, '?created=1');

    expect(screen.queryByTestId('collection-gone')).not.toBeOnTheScreen();
    expect(screen.getByTestId('collection')).toBeOnTheScreen();
  });

  it('says the Collection just made is gone once it is deleted elsewhere', async () => {
    const id = await collectionOf([]);
    await renderCollection(id, '?created=1');

    await settle(() => composition.collections.delete(id));

    expect(screen.getByTestId('collection-gone')).toBeOnTheScreen();
  });

  it('says an empty Collection is empty, with no share at the foot', async () => {
    const id = await collectionOf([]);
    await renderCollection(id);

    expect(screen.getByTestId('collection-count')).toHaveTextContent(wordCount(0));
    expect(screen.getByTestId('collection-empty')).toHaveTextContent(
      new RegExp(strings.entries.empty.title),
    );
    expect(screen.queryByTestId('collection-share')).not.toBeOnTheScreen();
  });

  it('says the Collection just made is made', async () => {
    const id = await collectionOf([]);
    await renderCollection(id, '?created=1');

    expect(
      screen.getByLabelText(fill(strings.toasts.created, { name: 'Осінь' })),
    ).toBeOnTheScreen();
  });
});
