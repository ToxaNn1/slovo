import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition } from '@slovo/core';
import { createMemoryContentPort, loadEdition, seedUserState } from '@slovo/core/testing';
import { Slot } from 'expo-router';
// First, so the screens animate on the real Reanimated (see test-app.tsx).
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';

import CollectionScreen from '../app/saved/collections/[collectionId]';
import FavoritesScreen from '../app/saved/favorites';
import ListFlashcardsScreen from '../app/saved/flashcards';
import HistoryScreen from '../app/saved/history';
import SavedLayout from '../app/saved/_layout';
import ListGameScreen from '../app/saved/play';
import { watchBackHandler } from '../device/test-back-handler';
import { activeEditionFiles } from '../edition/edition';
import { opened, testShell } from '../shell/test-support';
import { layOutSheets } from '../shell/test-render';
import { screenSettled } from '../use-open-screen';

const word = (index: number): Word => ({
  kind: 'word',
  id: `w_test${String(index)}`,
  lemma: `слово${String(index)}`,
  stress: [2],
  partOfSpeech: 'noun',
  primaryDefinition: `The meaning of test${String(index)}.`,
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'nature',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  outOfGame: false,
  retired: false,
});

let composition: Composition;
let back: ReturnType<typeof watchBackHandler>;

beforeEach(async () => {
  jest.useFakeTimers();
  back = watchBackHandler();
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
      words: Array.from({ length: 15 }, (_, index) => word(index)),
    }),
    edition: loadEdition(activeEditionFiles.config),
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-29T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  screenSettled();
});

async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.advanceTimersByTimeAsync(1_000);
  });
}

/** Opens Favorites holding the first `count` Words over the real stack of Saved, its reads ended unless `settled` is off. */
async function openFavorites(count: number, settled = true) {
  for (let index = 0; index < count; index += 1) {
    await composition.favorites.toggle(`w_test${String(index)}`);
  }
  return openList('/saved/favorites', settled);
}

/** Opens the screen of a list over the real stack of Saved. */
async function openList(initialUrl: string, settled: boolean) {
  const app = await renderApp(
    {
      _layout: () => <Slot />,
      'saved/_layout': SavedLayout,
      'saved/index': () => null,
      'saved/favorites/index': FavoritesScreen,
      'saved/history/index': HistoryScreen,
      'saved/collections/[collectionId]/index': CollectionScreen,
      'saved/play': ListGameScreen,
      'saved/flashcards': ListFlashcardsScreen,
    },
    { initialUrl, shell: testShell({ composition: opened(composition) }) },
  );
  if (settled) await settle();
  return app;
}

/** The views on screen in their order, each by its type and `testID`, with the texts. */
function drawn(node: ReturnType<typeof screen.toJSON> | string): string {
  if (node === null) return '';
  if (typeof node === 'string') return node;
  const children = node.children.map(drawn).join(',');
  return `${node.type}#${String(node.props['testID'])}[${children}]`;
}

/** Taps «Грати» and a choice of its sheet, and lets the sheet slide away. */
async function play(key: string) {
  await fireEvent.press(screen.getByTestId('list-play-button'));
  await layOutSheets();
  await settle(() => fireEvent.press(screen.getByTestId(`list-play-${key}`)));
  await settle();
}

describe('«Грати» on a list', () => {
  it('is not there while the list holds fewer than 5 Words', async () => {
    await openFavorites(4);

    expect(screen.getByTestId('favorites')).toBeTruthy();
    expect(screen.queryByTestId('list-play-button')).toBeNull();
  });

  /** Holds every read of the Game Modes until `release` ends it. */
  function holdModes() {
    let release: (modes: readonly string[]) => void = () => undefined;
    const held = new Promise<readonly string[]>((resolve) => {
      release = resolve;
    });
    const listModes = jest.spyOn(composition.game, 'listModes').mockReturnValue(held);
    return { listModes, release };
  }

  it('stands in the first frame, before the Game Modes are read, and moves nothing after', async () => {
    const { listModes, release } = holdModes();
    await openFavorites(5, false);
    expect(screen.getByTestId('list-play-button')).toBeTruthy();
    const before = drawn(screen.toJSON());

    await settle();
    expect(listModes).toHaveBeenCalled();
    expect(drawn(screen.toJSON())).toBe(before);
    await settle(() => {
      release(['guess-word']);
    });
    expect(drawn(screen.toJSON())).toBe(before);
  });

  it.each([
    [5, true],
    [4, false],
  ])(
    'knows in the first frame of History and of a Collection of %i Words',
    async (count, there) => {
      holdModes();
      const created = await composition.collections.create('Осінь');
      if (!created.ok) throw new Error(created.reason);
      for (let index = 0; index < count; index += 1) {
        await composition.openedFromNotification(`w_test${String(index)}`);
        await composition.collections.add(created.collection.id, `w_test${String(index)}`);
      }

      for (const url of ['/saved/history', `/saved/collections/${created.collection.id}`]) {
        const app = await openList(url, false);
        expect(app.getPathname()).toBe(url);
        expect(screen.queryByTestId('list-play-button') !== null).toBe(there);
        await app.unmount();
      }
    },
  );

  it('is in no frame of a list too short', async () => {
    const { release } = holdModes();
    await openFavorites(4, false);
    expect(screen.queryByTestId('list-play-button')).toBeNull();

    await settle(() => {
      release([]);
    });
    expect(screen.queryByTestId('list-play-button')).toBeNull();
  });

  it('opens the sheet whole once the Game Modes are read, when tapped before', async () => {
    const { release } = holdModes();
    await openFavorites(5);
    await fireEvent.press(screen.getByTestId('list-play-button'));
    await settle();
    expect(screen.queryByTestId('list-play')).toBeNull();

    await settle(() => {
      release(['guess-word']);
    });
    await layOutSheets();
    expect(screen.getByTestId('list-play-flashcards')).toBeTruthy();
    expect(screen.getByTestId('list-play-guess-word')).toBeTruthy();
  });

  it('still opens with Flashcards when the Game Modes could not be read', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(composition.game, 'listModes').mockRejectedValue(new Error('No read'));
    await openFavorites(5);
    await fireEvent.press(screen.getByTestId('list-play-button'));
    await layOutSheets();

    expect(screen.getByTestId('list-play-flashcards')).toBeTruthy();
  });

  it('says why when a tap waited for Game Modes that turn out to be none', async () => {
    const { release } = holdModes();
    jest.spyOn(composition.flashcards, 'canStartOf').mockReturnValue(false);
    jest.spyOn(composition.game, 'canStartList').mockReturnValue(true);
    await openFavorites(5);
    await fireEvent.press(screen.getByTestId('list-play-button'));
    expect(screen.queryByText('Потрібно щонайменше 5 слів')).toBeNull();

    await settle(() => {
      release([]);
    });
    expect(screen.queryByTestId('list-play')).toBeNull();
    expect(screen.getByText('Потрібно щонайменше 5 слів')).toBeTruthy();
  });

  it('never offers what the former list could start', async () => {
    const { listModes } = holdModes();
    listModes.mockResolvedValueOnce(['guess-word']);
    await openFavorites(5);
    await settle(() => composition.favorites.toggle('w_test5'));
    await fireEvent.press(screen.getByTestId('list-play-button'));
    await settle();

    expect(listModes).toHaveBeenLastCalledWith(expect.arrayContaining(['w_test5']));
    expect(screen.queryByTestId('list-play')).toBeNull();
  });

  it('goes once a hidden Word leaves fewer than 5 to ask, and comes back with it', async () => {
    await openFavorites(5);
    expect(screen.getByTestId('list-play-button')).toBeTruthy();

    await settle(() => composition.hiddenEntries.hide('w_test0'));
    expect(screen.queryByTestId('list-play-button')).toBeNull();

    await settle(() => composition.hiddenEntries.restore('w_test0'));
    expect(screen.getByTestId('list-play-button')).toBeTruthy();
  });

  it('says why when the choice can start no longer', async () => {
    const app = await openFavorites(5);
    jest.spyOn(composition.flashcards, 'start').mockResolvedValue(undefined);
    await play('flashcards');

    expect(app.getPathname()).toBe('/saved/favorites');
    expect(screen.getByText('Потрібно щонайменше 5 слів')).toBeTruthy();
  });

  it('plays a List Game of the list, and its ✕ leaves it and goes back', async () => {
    const app = await openFavorites(6);
    await play('guess-word');

    expect(app.getPathname()).toBe('/saved/play');
    expect(screen.getByTestId('game-progress')).toBeTruthy();
    expect(composition.game.state.current?.list).toHaveLength(6);

    await fireEvent.press(screen.getByTestId('game-exit'));
    await settle(() => fireEvent.press(screen.getByTestId('game-exit-dialog-destructive')));

    expect(app.getPathname()).toBe('/saved/favorites');
    expect(composition.game.state.current).toBeUndefined();
  });

  // Ticket #2841: Android's Back in a Round asks as its ✕ does.
  it('asks «Вийти з гри?» on Back in a List Game, and goes back only once told to', async () => {
    const app = await openFavorites(6);
    await play('guess-word');

    await settle(() => {
      expect(back.press()).toBe(true);
    });
    expect(screen.getByText('Вийти з гри?')).toBeTruthy();
    expect(app.getPathname()).toBe('/saved/play');
    expect(composition.game.state.current?.list).toHaveLength(6);

    await settle(() => fireEvent.press(screen.getByTestId('game-exit-dialog-destructive')));
    expect(app.getPathname()).toBe('/saved/favorites');
    expect(composition.game.state.current).toBeUndefined();
  });

  it('shows the guide before the first Flashcards on the device alone', async () => {
    await openFavorites(6);
    await play('flashcards');
    expect(screen.queryByTestId('flashcards-front')).toBeNull();
    // The guide pads the status bar's room itself, so it stands outside the screen's safe area.
    expect(
      within(
        screen.getByTestId('flashcards-screen', { includeHiddenElements: true }),
      ).queryByTestId('flashcards-guide', { includeHiddenElements: true }),
    ).toBeNull();

    await settle(() => fireEvent.press(screen.getByTestId('flashcards-guide-skip')));
    expect(screen.queryByTestId('flashcards-guide')).toBeNull();
    expect(screen.getByTestId('flashcards-front')).toBeTruthy();
    expect(composition.gameHub.state.rulesSeen.has('flashcards')).toBe(true);
  });

  it('deals Flashcards of the list, keeps the answer of a card left at once, and leaves the deal', async () => {
    const app = await openFavorites(6);
    await settle(() => composition.gameHub.seeRules('flashcards'));
    await play('flashcards');
    expect(app.getPathname()).toBe('/saved/flashcards');
    const first = composition.flashcards.state?.cards[0]?.id ?? '';

    await settle(() => {
      composition.flashcards.flip();
    });
    await act(async () => {
      await fireEvent(screen.getByTestId('word-lemma'), 'accessibilityAction', {
        nativeEvent: { actionName: 'known' },
      });
    });
    await settle(() => fireEvent.press(screen.getByTestId('game-exit')));

    expect(composition.knowledge.isKnown(first)).toBe(true);
    expect(app.getPathname()).toBe('/saved/favorites');
    expect(composition.flashcards.state).toBeUndefined();
  });

  it('leaves Flashcards on Back as their ✕ does, with no question and the answers kept', async () => {
    const app = await openFavorites(6);
    await settle(() => composition.gameHub.seeRules('flashcards'));
    await play('flashcards');
    const first = composition.flashcards.state?.cards[0]?.id ?? '';
    await settle(async () => {
      composition.flashcards.flip();
      await composition.flashcards.answer('known');
    });

    await settle(() => {
      expect(back.press()).toBe(true);
    });

    expect(app.getPathname()).toBe('/saved/favorites');
    expect(composition.flashcards.state).toBeUndefined();
    expect(composition.knowledge.isKnown(first)).toBe(true);
  });

  it('goes from card to card by «Знаю» alone, with no flip, to the end screen', async () => {
    await openFavorites(5);
    await settle(() => composition.gameHub.seeRules('flashcards'));
    await play('flashcards');
    // The deal takes no tap in its first moment on show.
    await settle();
    const flips = jest.spyOn(composition.flashcards, 'flip');

    for (let card = 1; card <= 5; card += 1) {
      expect(screen.getByText(`Картки · ${String(card)}/5`)).toBeTruthy();
      await act(async () => {
        await fireEvent.press(screen.getByTestId('flashcards-answer-known'));
      });
      // The card still flying off takes no tap, and turns not the one under it.
      expect(screen.queryByText(/The meaning of/)).toBeNull();
      await fireEvent.press(screen.getByTestId('flashcards-front'));
      await settle();
      // The next card is drawn as the step above ends, and comes to rest after it.
      await settle();
    }

    expect(flips).not.toHaveBeenCalled();
    expect(screen.getByTestId('flashcards-known').props['accessibilityLabel']).toBe('Знаю: 5');
    expect(screen.getByTestId('flashcards-unknown').props['accessibilityLabel']).toBe('Не знаю: 0');
    expect(screen.queryByTestId('flashcards-again')).toBeNull();
  });

  it('ends Flashcards on what was known and unknown, and deals the unknown again', async () => {
    const app = await openFavorites(5);
    await settle(() => composition.gameHub.seeRules('flashcards'));
    await play('flashcards');

    for (let card = 0; card < 5; card += 1) {
      await settle(async () => {
        composition.flashcards.flip();
        await composition.flashcards.answer(card === 0 ? 'unknown' : 'known');
      });
    }

    expect(screen.getByTestId('flashcards-known').props['accessibilityLabel']).toBe('Знаю: 4');
    expect(screen.getByText('До списку')).toBeTruthy();
    await settle(() => fireEvent.press(screen.getByTestId('flashcards-again')));
    expect(screen.getByText('Картки · 1/1')).toBeTruthy();
    expect(app.getPathname()).toBe('/saved/flashcards');
  });
});
