import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { RARITIES, type Rarity, type Word } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition, type Edition } from '@slovo/core';
import { createMemoryContentPort, loadEdition, seedUserState } from '@slovo/core/testing';
import { Stack } from 'expo-router';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { AccessibilityInfo } from 'react-native';

import GameScreen from '../app/game';
import VocabularySizeGameRoute from '../app/game/vocabulary-size';
import SettingsScreen from '../app/settings';
import VocabularySizeSettingsRoute from '../app/settings/vocabulary-size';
import { watchBackHandler } from '../device/test-back-handler';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { opened, settingsAt, switchedTo, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';
import { screenSettled } from '../use-open-screen';

jest.mock('../account/account', () => ({ useAccountInEffect: () => undefined }));
jest.mock('../notifications/notifications', () => ({ useNotificationsSummary: () => '' }));

const { vocabularySize: strings, rarityTest } = editionStrings;
const { config } = activeEditionFiles;

/** The UA Edition as it ships, with the switches given set. */
function editionWith(switches: Record<string, 'on' | 'off'> = {}): Edition {
  const { featureSwitches, ...rest } = config as { featureSwitches: Record<string, string> };
  return loadEdition({
    ...rest,
    featureSwitches: { ...featureSwitches, account: 'off', ...switches },
  });
}

const LETTERS = 'абвгдежзиклмнопрст';

const ENDINGS = ['щока', 'ґуля', 'юшок'];

/** 40 Words of each rarity, no two of one root. */
const words: Word[] = RARITIES.flatMap((rarity: Rarity) =>
  Array.from({ length: 40 }, (_, index): Word => {
    const lemma = `${LETTERS[rarity] ?? ''}${LETTERS[index % 18] ?? ''}${ENDINGS[Math.floor(index / 18)] ?? ''}`;
    return {
      kind: 'word',
      id: `w_${lemma}`,
      lemma,
      stress: [1],
      partOfSpeech: 'noun',
      primaryDefinition: `Значення ${lemma}.`,
      extraDefinitions: [],
      examples: [],
      synonyms: [],
      antonyms: [],
      registers: [],
      categoryId: 'nature',
      rarity,
      sources: [{ title: 'Словник' }],
      correctionIds: [],
      outOfGame: false,
      retired: false,
    };
  }),
);
const lemmas = new Set(words.map(({ lemma }) => lemma));

let composition: Composition;
let edition: Edition;
let announce: jest.SpiedFunction<typeof AccessibilityInfo.announceForAccessibility>;
let userState: Awaited<ReturnType<typeof seedUserState>>;

async function openWith(inEffect: Edition) {
  edition = inEffect;
  userState = await seedUserState();
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
      words,
    }),
    edition,
    userState,
    clock: { now: () => new Date('2026-10-27T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
  });
}

/** Lets the Core's reads and writes and the renders after them finish, and «Далі» hear again. */
async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(500);
  });
}

async function renderAt(initialUrl: '/game' | '/settings' | '/game/vocabulary-size') {
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
  const shell = testShell({
    composition: opened(composition),
    remoteSwitches: switchedTo(edition),
    settings: await settingsAt(),
  });
  const app = await renderApp(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'game/index': GameScreen,
      'game/vocabulary-size': VocabularySizeGameRoute,
      'settings/index': SettingsScreen,
      'settings/vocabulary-size': VocabularySizeSettingsRoute,
    },
    { shell, initialUrl },
  );
  await settle();
  return app;
}

/** Presses the control and lets the screen it opens draw. */
async function press(testID: string) {
  screenSettled();
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

/** The words of the list shown, by their test ID. */
const listed = () =>
  within(screen.getByTestId('vocabulary-size-list'))
    .getAllByTestId(/^vocabulary-size-list-word-[\d.]+$/)
    .map((chip) => ({
      id: String(chip.props['testID']),
      text: String(chip.props['accessibilityLabel']),
    }));

/** Goes through the 4 lists, tapping the words `knows` says yes to. */
async function take(knows: (text: string) => boolean) {
  for (let list = 0; list < 4; list += 1) {
    for (const { id, text } of listed()) {
      if (knows(text)) await fireEvent.press(screen.getByTestId(id));
    }
    await press('vocabulary-size-list-next');
  }
}

/** What VoiceOver was told since the app opened. */
const announced = () => announce.mock.calls.map(([text]) => text);

beforeEach(async () => {
  jest.useFakeTimers();
  await openWith(editionWith());
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('the Vocabulary Size Test in the app', () => {
  it('opens from its card on the hub and leaves the number of its result there', async () => {
    await renderAt('/game');
    expect(
      within(screen.getByTestId('vocabulary-size-card')).getByText(strings.card.start),
    ).toBeTruthy();

    await press('vocabulary-size-card');
    expect(screen.getByText('Список 1/4')).toBeOnTheScreen();
    expect(screen.getByLabelText('Список 1 з 4')).toBeOnTheScreen();
    expect(listed()).toHaveLength(16);
    await take((text) => lemmas.has(text));

    // All 200 Words of the pack, known to the last.
    expect(screen.getByTestId('vocabulary-size-result-estimate')).toHaveTextContent('200');
    expect(announced()).toEqual([
      'Список 2 з 4',
      'Список 3 з 4',
      'Список 4 з 4',
      'Ти знаєш близько 200 із 200 слів SLOVO',
    ]);
    await press('vocabulary-size-result-done');

    const card = within(screen.getByTestId('vocabulary-size-card'));
    expect(card.getByText(strings.card.again)).toBeTruthy();
    expect(card.queryByText(strings.card.line)).toBeNull();
  });

  it('sets the top of the Rarity Range to the rarest Words known', async () => {
    await renderAt('/game');
    await press('vocabulary-size-card');
    await take((text) => words.some(({ lemma, rarity }) => lemma === text && rarity <= 3));

    expect(composition.rarityRange.state).toEqual({ from: 1, to: 3 });
  });

  it('keeps nothing when the reader leaves halfway', async () => {
    await composition.rarityRange.set({ from: 1, to: 4 });
    await renderAt('/game');
    await press('vocabulary-size-card');
    await press('vocabulary-size-list-next');
    await press('vocabulary-size-list-close');

    expect(composition.rarityRange.state).toEqual({ from: 1, to: 4 });
    expect(await composition.vocabularySize.last()).toBeUndefined();
    expect(screen.getByTestId('vocabulary-size-card')).toBeOnTheScreen();
  });

  it('leaves on Android’s Back as its ✕ does: back on the hub, nothing kept', async () => {
    const back = watchBackHandler();
    await composition.rarityRange.set({ from: 1, to: 4 });
    const app = await renderAt('/game');
    await press('vocabulary-size-card');
    await press('vocabulary-size-list-next');

    await act(() => {
      expect(back.press()).toBe(true);
    });
    await settle();

    expect(app.getPathname()).toBe('/game');
    expect(screen.getByTestId('vocabulary-size-card')).toBeOnTheScreen();
    expect(composition.rarityRange.state).toEqual({ from: 1, to: 4 });
    expect(await composition.vocabularySize.last()).toBeUndefined();
  });

  it('offers to try again, and sets nothing, when nothing can be told from the taps', async () => {
    await composition.rarityRange.set({ from: 2, to: 4 });
    await renderAt('/game');
    await press('vocabulary-size-card');
    await take(() => true);

    expect(screen.queryByTestId('vocabulary-size-result')).toBeNull();
    expect(screen.getByText(strings.unclear.title)).toBeOnTheScreen();
    expect(announced().at(-1)).toContain(strings.unclear.title);
    expect(composition.rarityRange.state).toEqual({ from: 2, to: 4 });

    await press('vocabulary-size-unclear-again');
    expect(screen.getByText('Список 1/4')).toBeOnTheScreen();
    await take((text) => lemmas.has(text));
    expect(screen.getByTestId('vocabulary-size-result-estimate')).toHaveTextContent('200');
  });

  it('keeps the last list and says so when the result can’t be kept', async () => {
    const write = jest.spyOn(userState, 'write');
    await renderAt('/game');
    await press('vocabulary-size-card');
    write.mockRejectedValueOnce(new Error('The disk is full.'));
    await take((text) => lemmas.has(text));

    expect(screen.getByText('Список 4/4')).toBeOnTheScreen();
    expect(screen.getByText(strings.saveFailed)).toBeOnTheScreen();

    await press('vocabulary-size-list-next');
    expect(screen.getByTestId('vocabulary-size-result-estimate')).toHaveTextContent('200');
  });

  it('keeps the result through a fast second tap on the last «Далі»', async () => {
    await renderAt('/game');
    await press('vocabulary-size-card');
    for (let list = 1; list < 4; list += 1) {
      for (const { id, text } of listed())
        if (lemmas.has(text)) await fireEvent.press(screen.getByTestId(id));
      await press('vocabulary-size-list-next');
    }
    await fireEvent.press(screen.getByTestId('vocabulary-size-list-next'));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(120);
    });

    await fireEvent.press(screen.getByTestId('vocabulary-size-result-done'));
    expect(screen.getByTestId('vocabulary-size-result')).toBeOnTheScreen();
    await settle();
    await press('vocabulary-size-result-done');
    expect(screen.queryByTestId('vocabulary-size-result')).toBeNull();
  });

  it('takes one tap on the last «Далі», and shows a spinner there only once the wait is long', async () => {
    await renderAt('/game');
    await press('vocabulary-size-card');
    for (let list = 1; list < 4; list += 1) {
      for (const { id, text } of listed())
        if (lemmas.has(text)) await fireEvent.press(screen.getByTestId(id));
      await press('vocabulary-size-list-next');
    }
    let release: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const kept = userState.write.bind(userState);
    const write = jest.spyOn(userState, 'write').mockImplementationOnce(async (change) => {
      await slow;
      await kept(change);
    });
    const spinner = () => screen.queryByTestId('vocabulary-size-list-next-spinner');

    await fireEvent.press(screen.getByTestId('vocabulary-size-list-next'));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByTestId('vocabulary-size-list-next')).toBeBusy();
    expect(spinner()).toBeNull();
    await settle();
    expect(spinner()).not.toBeNull();
    await fireEvent.press(screen.getByTestId('vocabulary-size-list-next'));
    expect(write).toHaveBeenCalledTimes(1);

    release();
    await settle();
    expect(screen.getByTestId('vocabulary-size-result')).toBeOnTheScreen();
  });

  it('skips no list on a double tap on «Далі»', async () => {
    await renderAt('/game');
    await press('vocabulary-size-card');
    await fireEvent.press(screen.getByTestId('vocabulary-size-list-next'));
    await fireEvent.press(screen.getByTestId('vocabulary-size-list-next'));
    await settle();

    expect(screen.getByText('Список 2/4')).toBeOnTheScreen();
  });

  it('opens the hub instead from a link while it is off', async () => {
    await openWith(editionWith({ vocabularySize: 'off' }));
    const app = await renderAt('/game/vocabulary-size');

    expect(app.getPathname()).toBe('/game');
  });

  it('takes the place of the Rarity Test in Settings', async () => {
    await renderAt('/settings');

    expect(screen.queryByText(rarityTest.retake)).toBeNull();
    await press('settings-row-vocabulary-size');
    expect(screen.getByText('Список 1/4')).toBeOnTheScreen();
  });

  it('leaves the hub, and the Rarity Test back in Settings, while it is off', async () => {
    await openWith(editionWith({ vocabularySize: 'off' }));
    await renderAt('/game');
    expect(screen.queryByTestId('vocabulary-size-card')).toBeNull();
    await screen.unmount();

    await renderAt('/settings');
    expect(screen.queryByTestId('settings-row-vocabulary-size')).toBeNull();
    expect(screen.getByText(rarityTest.retake)).toBeOnTheScreen();
  });
});
