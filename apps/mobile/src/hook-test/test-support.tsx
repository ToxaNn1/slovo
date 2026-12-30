import { type Category } from '@slovo/contracts';
import {
  openComposition,
  type Clock,
  type Composition,
  type DueQuizPicksPort,
  type Schedule,
  type UserStateFacts,
} from '@slovo/core';
import { createMemoryContentPort, seedUserState } from '@slovo/core/testing';
import { UndoToastProvider } from '@slovo/ui';
import { act } from '@testing-library/react-native';

import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { renderHookInApp } from '../shell/test-app';
import { opened, testShell } from '../shell/test-support';

// Helpers of the app's hook tests. No screen or module of the app imports them.

/** The two Categories of the test Language Pack, each with Words. */
export const nature: Category = {
  id: 'nature-weather',
  displayName: 'Природа і погода',
  description: 'Природа і погода.',
  tone: 'loud',
};
export const crafts: Category = {
  id: 'household-crafts',
  displayName: 'Побут і ремесла',
  description: 'Побут і ремесла.',
  tone: 'loud',
};

/** The Words of the test Language Pack: `w_one` in nature, the rest in crafts. */
export const wordIds = ['w_one', 'w_two', 'w_three'] as const;

/** Each Word with a meaning of its own, so the Due Quiz can ask it. */
const content = createMemoryContentPort({
  categories: [nature, crafts],
  words: wordIds.map((id, index) => ({
    kind: 'word' as const,
    id,
    lemma: id.slice(2),
    stress: [],
    partOfSpeech: 'adverb' as const,
    primaryDefinition: `The meaning of ${id.slice(2)}.`,
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: index === 0 ? nature.id : crafts.id,
    rarity: 3,
    sources: [{ title: 'Test source' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
  })),
});

/**
 * Renders `hook` in a test Shell over a composition of the test Language Pack
 * and the user state `facts` give, under the Edition and an undo toast. Gives
 * back the composition, so a test reads what the hook changed, and `reopen`,
 * which opens the composition again over the same user state and closes the
 * one before, as a sync does: the Shell's opening gives the new
 * one from then on, while what is drawn keeps the one it was drawn with.
 * `startReopen` holds such a reopen in flight: the new composition has read
 * the user state, the Shell's opening still gives the old one, and its
 * `latest` waits until the test calls `finish`.
 * With `schedule`, as in the app, the composition runs what waits on it; with
 * `dueQuizPicks`, each one opens over the same picks of the Due Quiz.
 */
export async function renderOverComposition<T>(
  hook: () => T,
  facts: UserStateFacts = {},
  { schedule, dueQuizPicks }: { schedule?: Schedule; dueQuizPicks?: DueQuizPicksPort } = {},
) {
  const clock: Clock = {
    now: () => new Date('2026-10-13T09:00:00Z'),
    timeZone: () => 'Europe/Kyiv',
  };
  const userState = await seedUserState(facts, { clock });
  const open = (): Promise<Composition> =>
    openComposition({
      content,
      edition,
      userState,
      clock,
      random: { next: () => 0.25 },
      ...(schedule === undefined ? {} : { schedule }),
      ...(dueQuizPicks === undefined ? {} : { dueQuizPicks }),
    });
  const composition = await open();
  let current = opened(composition);
  /** The reopen in flight, which `latest` waits for. */
  let reopening: Promise<unknown> = Promise.resolve();
  const shell = testShell({
    composition: {
      get state() {
        return current.state;
      },
      opened: () => current.opened(),
      latest: () => reopening.then(() => current.opened()),
      reopen: () => Promise.resolve(),
      subscribe: () => () => undefined,
    },
  });
  const rendered = await renderHookInApp(hook, { shell, Screen: UndoToastProvider });
  const startReopen = async (): Promise<{ finish: () => Promise<Composition> }> => {
    const after = await open();
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const done = finished.then(async () => {
      const before = await current.opened();
      current = opened(after);
      await before.close();
      return after;
    });
    reopening = done;
    return {
      finish: () => {
        finish();
        return done;
      },
    };
  };
  return {
    composition,
    hook: rendered,
    /** Renders `again` over the same composition, as a screen opened once more. */
    renderAgain: <U,>(again: () => U) =>
      renderHookInApp(again, { shell, Screen: UndoToastProvider }),
    startReopen,
    reopen: async (): Promise<Composition> => (await startReopen()).finish(),
  };
}

/** Runs `change` and lets the writes it fires and the renders after them finish. */
export async function settled(change: () => unknown): Promise<void> {
  await act(async () => {
    await change();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
