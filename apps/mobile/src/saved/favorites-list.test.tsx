import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, type Composition } from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { Slot } from 'expo-router';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen } from 'expo-router/testing-library';

import FavoritesScreen from '../app/saved/favorites';
import { activeEditionFiles } from '../edition/edition';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

const shippedEdition = loadEdition(activeEditionFiles.config);

/** A Word with its Lemma and nothing else Favorites reads. */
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

let composition: Composition;

beforeEach(async () => {
  jest.useFakeTimers();
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
      words: [word('w_one', 'тихий'), word('w_two', 'лагідний')],
    }),
    edition: shippedEdition,
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-29T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: { next: () => 0 },
  });
  await composition.favorites.add('w_one');
  await composition.favorites.add('w_two');
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

/** Runs an action and lets `ms` pass. */
async function pass(ms: number, action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.advanceTimersByTimeAsync(ms);
  });
}

const removeRow = (entryId: string) =>
  fireEvent(screen.getByTestId(`entry-row-${entryId}-open`), 'accessibilityAction', {
    nativeEvent: { actionName: 'remove' },
  });

describe('Favorites', () => {
  // Owner 27.12 (24.1): a row taken out was gone in one frame, and the list jumped.
  it('folds a row taken out for 0.2 s before it leaves, the others staying', async () => {
    await renderApp(
      { _layout: () => <Slot />, 'saved/favorites/index': FavoritesScreen },
      {
        shell: testShell({
          composition: opened(composition),
          remoteSwitches: switchedTo(shippedEdition),
        }),
        initialUrl: '/saved/favorites',
      },
    );
    await pass(1000);

    await pass(0, () => removeRow('w_one'));
    await pass(150);
    expect(screen.getByTestId('entry-row-w_one-open')).toBeOnTheScreen();
    expect(composition.favorites.has('w_one')).toBe(true);
    await pass(50);
    await pass(0);

    expect(composition.favorites.has('w_one')).toBe(false);
    expect(screen.queryByTestId('entry-row-w_one-open')).toBeNull();
    expect(screen.getByTestId('entry-row-w_two-open')).toBeOnTheScreen();
  });
});
