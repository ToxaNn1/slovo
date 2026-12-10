import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition, type Edition } from '@slovo/core';
import {
  createFakeBackend,
  createMemoryContentPort,
  type FakeBackend,
  seedUserState,
  loadEdition,
} from '@slovo/core/testing';
import { systemSchedule } from '@slovo/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Share } from 'react-native';

import CollectionsScreen from '../app/saved/collections/index';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';

const { config } = activeEditionFiles;

/** The composition the screen reads, opened afresh for each test. */
let composition: Composition;

/** Whether a test turned `collectionLinks` off, as a remote switch does. */
let collectionLinksOff: boolean;

/** Whether a test turned the offline plate off, as a remote switch does. */

/** The backend of Collection Links, online unless a test takes it off. */
let api: FakeBackend;

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: () => undefined, push: () => undefined }),
}));

const strings = editionStrings.collections.link;

/** A Word with its Lemma and nothing else the screen reads. */
const word = (id: string, lemma: string): Word => ({
  kind: 'word',
  id,
  lemma,
  stress: [1],
  partOfSpeech: 'noun',
  primaryDefinition: `The meaning of ${lemma}.`,
  extraDefinitions: [],
  examples: [{ text: `Речення: ${lemma}.` }],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'nature',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  retired: false,
});

let share: jest.SpiedFunction<typeof Share.share>;

/** The device's time, which moves a minute on with each Entry a test adds. */
let now: number;

beforeEach(async () => {
  jest.useFakeTimers();
  share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  api = createFakeBackend({ domain: 'slovo.example' });
  collectionLinksOff = false;
  const loaded = loadEdition(config);
  /** The Edition as the app runs it, `collectionLinks` on unless a test turns it off. */
  const inEffect: Edition = {
    ...loaded,
    isFeatureEnabled: (feature) =>
      !(feature === 'collectionLinks' && collectionLinksOff) && loaded.isFeatureEnabled(feature),
  };
  now = Date.parse('2026-10-28T09:00:00Z');
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
      words: [word('w_kvasha', 'кваша'), word('w_buzok', 'бузок')],
    }),
    edition: inEffect,
    userState: await seedUserState(),
    clock: { now: () => new Date(now), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
    schedule: systemSchedule,
    backend: api.backend,
  });
});

afterEach(() => {
  share.mockRestore();
  jest.useRealTimers();
});

/** Makes a Collection with the Entries, added a minute apart in order, and answers its id. */
async function collection(name: string, entryIds: readonly string[] = []) {
  const created = await composition.collections.create(name);
  if (!created.ok) throw new Error(`"${name}" was refused: ${created.reason}`);
  const { id } = created.collection;
  for (const entryId of entryIds) {
    now += 60_000;
    await composition.collections.add(id, entryId);
  }
  return id;
}

/** Lets the requests, the waits between tries, the sheet's slide and the renders after them finish. */
async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60_000);
  });
}

async function openMenuOf(collectionId: string) {
  const cards: Edition = {
    ...edition,
    isFeatureEnabled: (feature) =>
      !(feature === 'collectionLinks' && collectionLinksOff) && edition.isFeatureEnabled(feature),
  };
  await renderApp(<CollectionsScreen />, {
    shell: testShell({ composition: opened(composition), remoteSwitches: switchedTo(cards) }),
  });
  await settle();
  await fireEvent(screen.getByTestId(`collection-card-${collectionId}`), 'longPress');
  await settle();
}

async function shareFromMenu() {
  await fireEvent.press(screen.getByTestId('collections-menu-share'));
  await settle();
}

/** The toast's message, waited for while the tries go on, since it leaves 4 s after it shows. */
async function toast() {
  await fireEvent.press(screen.getByTestId('collections-menu-share'));
  return screen.findByTestId('undo-toast-message', {}, { timeout: 10_000 });
}

describe('«Поділитися посиланням» in the menu a long press on a Collection’s card opens', () => {
  it('opens the share sheet with the new link, whose «Поділитися» shares «Колекція «Осінь» у SLOVO: …»', async () => {
    const autumn = await collection('Осінь', ['w_kvasha', 'w_buzok']);
    await openMenuOf(autumn);

    expect(screen.getByRole('button', { name: strings.share })).toBeEnabled();
    await shareFromMenu();

    expect(api.collectionLinks.made).toEqual([
      { edition: 'uk', name: 'Осінь', entryIds: ['w_buzok', 'w_kvasha'] },
    ]);
    expect(screen.getByTestId('collections-share-sheet-link')).toHaveTextContent(
      'slovo.example/uk/c/link000001',
    );
    await fireEvent.press(
      screen.getByRole('button', { name: editionStrings.collections.shareSheet.share }),
    );
    // The share sheet slides away first, then the system Share opens.
    await settle();
    await settle();

    expect(share).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith({
      message: 'Колекція «Осінь» у SLOVO: https://slovo.example/uk/c/link000001',
    });
    expect(screen.queryByTestId('undo-toast')).not.toBeOnTheScreen();
  });

  it('asks for one link while the first is on its way, however often the menu shares', async () => {
    const autumn = await collection('Осінь', ['w_kvasha']);
    const release = api.hold();
    await openMenuOf(autumn);
    await shareFromMenu();
    await fireEvent(screen.getByTestId(`collection-card-${autumn}`), 'longPress');
    await settle();
    await shareFromMenu();

    release();
    await settle();

    expect(api.calls.filter((call) => call === 'collectionLinks.create')).toHaveLength(1);
    expect(screen.getByTestId('collections-share-sheet-link')).toHaveTextContent(
      'slovo.example/uk/c/link000001',
    );
  });

  it('asks for the link of another Collection while the first is on its way', async () => {
    const autumn = await collection('Осінь', ['w_kvasha']);
    const winter = await collection('Зима', ['w_kvasha']);
    const release = api.hold();
    await openMenuOf(autumn);
    await shareFromMenu();
    await fireEvent(screen.getByTestId(`collection-card-${winter}`), 'longPress');
    await settle();
    await shareFromMenu();

    release();
    await settle();

    expect(api.calls.filter((call) => call === 'collectionLinks.create')).toHaveLength(2);
  });

  it('is disabled on an empty Collection and shares nothing', async () => {
    const empty = await collection('Порожня');
    await openMenuOf(empty);

    const row = screen.getByRole('button', { name: strings.share });
    expect(row).toBeDisabled();
    await shareFromMenu();

    expect(api.calls).toHaveLength(0);
    expect(share).not.toHaveBeenCalled();
  });

  it('says «Немає зʼєднання. Спробуй пізніше.» on the offline plate offline and shares nothing', async () => {
    const autumn = await collection('Осінь', ['w_kvasha']);
    api.online = false;
    await openMenuOf(autumn);

    await fireEvent.press(screen.getByTestId('collections-menu-share'));
    const plate = await screen.findByTestId('offline-plate', {}, { timeout: 10_000 });

    expect(plate).toHaveTextContent('Немає зʼєднання. Спробуй пізніше.');
    expect(screen.queryByTestId('undo-toast')).not.toBeOnTheScreen();
    expect(api.collectionLinks.made).toEqual([]);
    expect(share).not.toHaveBeenCalled();
  });

  it('says it failed when the backend makes no link', async () => {
    const autumn = await collection('Осінь', ['w_kvasha']);
    api.failNext('too-many-requests');
    await openMenuOf(autumn);

    expect(await toast()).toHaveTextContent(strings.failed);
    expect(share).not.toHaveBeenCalled();
  });

  it('is not offered while Collection Links are switched off', async () => {
    const autumn = await collection('Осінь', ['w_kvasha']);
    collectionLinksOff = true;
    await openMenuOf(autumn);

    expect(screen.queryByRole('button', { name: strings.share })).not.toBeOnTheScreen();
    expect(screen.getByTestId('collections-menu-rename')).toBeOnTheScreen();
  });
});
